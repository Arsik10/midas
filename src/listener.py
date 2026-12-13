import sys, os, json, queue
BASE = os.path.dirname(os.path.abspath(__file__))
MODELS = {"en": ("vosk-model-small-en-us-0.15", "model-en"), "ru": ("vosk-model-small-ru-0.22", "model-ru")}

def out(**k):
    print(json.dumps(k, ensure_ascii=False), flush=True)

def setup():
    import urllib.request, zipfile
    for lang, (name, folder) in MODELS.items():
        dest = os.path.join(BASE, folder)
        if os.path.isdir(dest):
            out(type="setup", lang=lang, pct=100)
            continue
        url = "https://alphacephei.com/vosk/models/" + name + ".zip"
        zp = os.path.join(BASE, name + ".zip")
        last = [-5]
        def hook(n, bs, total):
            if total > 0:
                p = min(100, n * bs * 100 // total)
                if p >= last[0] + 5:
                    last[0] = p
                    out(type="setup", lang=lang, pct=p)
        urllib.request.urlretrieve(url, zp, hook)
        with zipfile.ZipFile(zp) as z:
            z.extractall(BASE)
        os.remove(zp)
        os.rename(os.path.join(BASE, name), dest)
        out(type="setup", lang=lang, pct=100)
    out(type="setup_done")

def listen(lang):
    import sounddevice as sd
    from vosk import Model, KaldiRecognizer, SetLogLevel
    SetLogLevel(-1)
    recs = {}
    for l, (name, folder) in MODELS.items():
        p = os.path.join(BASE, folder)
        if lang in ("auto", l) and os.path.isdir(p):
            r = KaldiRecognizer(Model(p), 16000)
            r.SetWords(True)
            recs[l] = r
    if not recs:
        out(type="error", msg="No speech models found. Run voice setup.")
        return
    q = queue.Queue()
    def cb(data, frames, t, status):
        q.put(bytes(data))
    last = {}
    with sd.RawInputStream(samplerate=16000, blocksize=4000, dtype="int16", channels=1, callback=cb):
        out(type="ready", langs=list(recs))
        while True:
            data = q.get()
            for l, r in recs.items():
                if r.AcceptWaveform(data):
                    res = json.loads(r.Result())
                    text = res.get("text", "").strip()
                    words = res.get("result", [])
                    conf = sum(w.get("conf", 0) for w in words) / len(words) if words else 0
                    last[l] = ""
                    if text:
                        out(type="final", lang=l, text=text, conf=round(conf, 3))
                else:
                    p = json.loads(r.PartialResult()).get("partial", "")
                    if p and p != last.get(l):
                        last[l] = p
                        out(type="partial", lang=l, text=p)

if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    a = sys.argv[1:]
    try:
        if "--setup" in a:
            setup()
        else:
            listen(a[a.index("--lang") + 1] if "--lang" in a else "auto")
    except Exception as e:
        out(type="error", msg=str(e))
        sys.exit(1)
