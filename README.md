# Midas

A personal assistant that plans your day, reminds you, and tells you off when you slack. It speaks English and Russian and runs on Claude.

**[Website](https://arsik10.github.io/midas/)** | **[Web app](https://arsik10.github.io/midas/app/)** | **[Android APK](https://github.com/Arsik10/midas/releases/latest/download/Midas.apk)**

## What it does

- Chat or talk to it, and it adds tasks, moves events, sets reminders and plans your day around your deadlines.
- Overdue things get you a scolding. Savage (with swearing), sassy or polite, quiet from 23:00 to 08:00.
- Tasks, projects, habits with streaks, a 14-day schedule and a focus timer. All of these work without Claude.
- Five looks: day, night, red and gold, neon, soft green.
- Choose the model: Claude Opus 5.5 (default), Sonnet 5.5, Haiku 5.5 or Fable 5.2.

## Connecting Claude

The web app and the Android app need your own Claude API key from [platform.claude.com](https://platform.claude.com/settings/keys). Paste it in Settings. Usage is billed to your Claude Console account, separately from a Claude subscription. The key is stored only on your device and is sent only to Anthropic. On a shared computer, remove it in Settings when you are done.

If a model declines a request, the API can retry it on another Claude model (server-side fallback). That is on for every model except Haiku.

## Where your data lives

On the device, and nowhere else. Settings, Your data, copies everything so you can paste it into Midas on another device.

## Where things are

| Path | What |
| --- | --- |
| `src/` | The app: one page, its styles, its text in both languages, and the connection to Claude |
| `site/` | The website |
| `android/` | The Android shell: voice, speech and reminders that arrive while the app is closed |
| `docs/` | Built website and web app, served by GitHub Pages |
| `src/listener.py` | Offline wake-word listener, used only by the version that runs inside the Claude desktop app |

## Building

```
npm install
npm run build
```

`build-apk.ps1` builds the Android app with the Android command-line tools, without Gradle. It needs JDK 17, build-tools 35, platform 35 and your own signing key. The comments at the top list the parameters.

## Credits

Uses the [Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript). Fonts: Onest, Russo One and Tektur from Google Fonts. Offline wake words use [Vosk](https://alphacephei.com/vosk/).

An independent project. Not made or endorsed by Anthropic.