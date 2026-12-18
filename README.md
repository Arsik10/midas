# Midas

**Turn your plans into gold.** Midas keeps track of your day, reminds you on time, and keeps after you when you put something off. It is polite by default; a blunter, swearing personality is there if you choose it in Settings. It speaks English and Russian.

Website and downloads: https://arsik10.github.io/midas/

## Two versions

| | Midas | Midas Sweat |
|---|---|---|
| Chat | Understands plans and to-dos by itself ("call mom tomorrow at 6") | A real AI: Claude, ChatGPT or Gemini |
| Needs | Nothing | Your own API key for any of them. Without one it works like Midas |
| Sends your messages | Nowhere | To the AI company you picked, and to the voice company if you connect one |
| In the browser | [/app](https://arsik10.github.io/midas/app/) | [/sweat](https://arsik10.github.io/midas/sweat/) |

The apps ask GitHub now and then whether there is a newer version, and install it when you press Update. Nothing about you is sent.

API keys stay on your device and each goes only to its own company. In the computer apps they are also encrypted with the system's own protection (DPAPI on Windows, the Keychain on a Mac, the keyring on Linux), so a copy of Midas's files is no use on another computer or account. On Linux without a keyring, and in a browser, they are stored unencrypted, as before.

Both run on Windows, Mac, Linux and Android, and in any modern browser. On an iPhone, open the web version in Safari and choose Share, then "Add to Home Screen".

The desktop apps aren't signed with paid certificates, so Windows and macOS ask before opening them the first time.

## Voice

Midas can answer, remind and scold out loud as four characters: Butler, Overlord, Buddy and Bestie. They are our own, and nobody's real voice is copied.

In the desktop apps, Midas has its own voice and its own microphone. Each is a free model that the app downloads once, when you ask, and that then runs on your computer without internet:

- **Voices:** [Supertonic 3](https://huggingface.co/Supertone/supertonic-3), ten voices in Russian and English, 201 MB (OpenRAIL-M license, with use restrictions: see the [models release](https://github.com/Arsik10/midas/releases/tag/models-1)). The speech is made by a neural network.
- **Microphone:** [GigaAM Multilingual](https://huggingface.co/ai-sage/GigaAM-Multilingual), which understands Russian, English and Uzbek, 225 MB (MIT license).

Nothing said or heard this way leaves the computer. Macs with Intel chips can't run them and use the system's voice instead. Elsewhere Midas uses the voices of the phone or browser; in a browser, Midas Sweat may pick an online voice, which gets the text, and speech recognition there may go through the browser's or Android's own service. Midas Sweat can also speak through ElevenLabs or Gemini with your own key; then what it says out loud is sent to that company.

## Where things are

- `src/` is the app. `text.js` has every word of it in both languages, scolding included. `brain.js` is the built-in chat, `direct.js` talks to Claude, `others.js` to ChatGPT, Gemini and ElevenLabs.
- `site/` is the website. `docs/` is the built site that GitHub Pages serves.
- `src/voice.js` picks the voices and adds the effects. `src/own.js` is the desktop app's microphone and live voices on the page's side, and `desktop/engine.js` runs the models.
- `android/` is the Android app, `desktop/` the Windows, Mac and Linux app.

## Building

```
npm ci
node build.mjs
```

That builds the website, both web apps and the files the other apps need.

- **Android:** `build-apk.ps1`, with a JDK 17, the Android command-line build tools and your own signing key. Add `-Edition sweat` for Midas Sweat.
- **Desktop:** run the "Desktop apps" workflow on GitHub, or in `desktop/`: `npm ci`, then `npm run dist` with `EDITION` set to `simple` or `sweat`.

## Older versions

Every version since 2.0 is kept: its apps on the [releases page](https://github.com/Arsik10/midas/releases), its code under a tag such as `v3.2.0`. The first prototype, from before there was a repository, is in `old-versions/1.0`.

An independent project. Not made or endorsed by Anthropic, OpenAI, Google or ElevenLabs.
