"""Uses Midas on an emulated phone the way a person would: opens it, adds a reminder in the chat, turns on speech for a
closed app, leaves, and waits for the reminder. Usage: android-check.py <package>"""
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

PACKAGE = sys.argv[1]


def adb(*args, check=True):
    for attempt in range(3):
        try:
            r = subprocess.run(["adb", *args], capture_output=True, text=True, errors="replace", timeout=60)
            if not r.returncode or not check:
                break
        except subprocess.TimeoutExpired:
            r = subprocess.CompletedProcess(args, 1, "", "no answer in a minute")
        time.sleep(4)
    if check and r.returncode:
        raise SystemExit(f"adb {' '.join(args)} failed: {r.stdout} {r.stderr}")
    return r.stdout


def nodes():
    for _ in range(6):
        adb("shell", "uiautomator", "dump", "/sdcard/ui.xml", check=False)
        s = adb("shell", "cat", "/sdcard/ui.xml", check=False)
        try:
            return list(ET.fromstring(s[s.index("<?xml"):]).iter("node"))
        except (ValueError, ET.ParseError):
            time.sleep(2)
    return []


def words(n):
    return " ".join(filter(None, (n.get("text"), n.get("content-desc"), n.get("hint"))))


def find(test, tries=10, scroll=False):
    for _ in range(tries):
        for n in nodes():
            if test(n):
                x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds")))
                if x2 > x1 and y2 > y1:
                    return (x1 + x2) // 2, (y1 + y2) // 2
        if scroll:
            adb("shell", "input", "swipe", "500", "1500", "500", "800", "400")
        time.sleep(1.5)
    return None


def screen():
    return [f"{n.get('class', '').split('.')[-1]}:{words(n)[:80]}" for n in nodes() if words(n)]


def tap(what, **more):
    at = find(what if callable(what) else lambda n: what in words(n), **more)
    if not at:
        print("on screen:", screen())
        raise SystemExit(f"could not find {what}")
    adb("shell", "input", "tap", str(at[0]), str(at[1]))
    time.sleep(1.5)


adb("logcat", "-c")
adb("shell", "am", "start", "-W", "-n", f"{PACKAGE}/app.midas.MainActivity")
assert find(lambda n: "Tasks" in words(n), tries=25), "the app did not draw its page"
print("opened")

tap(lambda n: words(n).strip() == "Settings")
tap("Even when the app is closed", tries=25, scroll=True)
for _ in range(3):
    on = [n.get("checked") for n in nodes() if "Even when the app is closed" in words(n) and n.get("checkable") == "true"]
    if on == ["true"]:
        break
    tap("Even when the app is closed")
print("speaks when closed:", on)
tap(lambda n: words(n).strip() == "Done")

print("back on:", screen()[:12])
tap(lambda n: n.get("class", "").endswith("EditText"))
time.sleep(2)
for word in ("remind%s", "me%s", "in%s", "3%s", "minutes%s", "to%s", "stretch"):  # Slowly: the emulator drops letters.
    adb("shell", "input", "text", word)
    time.sleep(1.5)
time.sleep(4)
print("typed:", [words(n) for n in nodes() if n.get("class", "").endswith("EditText")])
tap(lambda n: words(n).strip() == "Send")
time.sleep(2)
allow = find(lambda n: words(n) == "Allow", tries=4)
if allow:
    print("asked for notifications")
    adb("shell", "input", "tap", str(allow[0]), str(allow[1]))
    time.sleep(1)
if not find(lambda n: "Stretch" in words(n)):
    raise SystemExit(f"the chat did not answer. On screen: {screen()}")
print("chat:", [words(n) for n in nodes() if "Stretch" in words(n)][:2])

adb("shell", "input", "keyevent", "3")
shown = ""
for _ in range(75):
    time.sleep(3)
    s = adb("shell", "dumpsys", "notification", "--noredact")
    if f"pkg={PACKAGE}" in s and "Stretch" in s:
        shown = s
        break
if not shown:
    focus = [l.strip() for l in adb("shell", "dumpsys", "window").splitlines() if "mCurrentFocus" in l]
    alarms = [l.strip() for l in adb("shell", "dumpsys", "alarm").splitlines() if PACKAGE in l][:6]
    raise SystemExit(f"no notification arrived. In front: {focus}. Alarms: {alarms}")
print("notification arrived while closed")
time.sleep(25)
log = adb("logcat", "-d")
speech = [l for l in log.splitlines() if "Synthesis request" in l and "-x-" in l]  # Midas names a voice; the system's own warm-up does not.
print("spoken:", len(speech), *speech, sep="\n  ")
if on == ["true"]:
    assert len(speech) == 1, "the reminder should be said exactly once"
crash = [l for l in log.splitlines() if "FATAL EXCEPTION" in l or f"Process: {PACKAGE}" in l]
assert not crash, "\n".join(crash)
print("no crashes. All good.")
