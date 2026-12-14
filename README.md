# Midas

**Get your shit together.** Midas keeps track of your day, reminds you on time, and gives you hell when you blow something off. It speaks English and Russian.

Website and downloads: https://arsik10.github.io/midas/

## Two versions

| | Midas | Midas Sweat |
|---|---|---|
| Chat | Understands plans and to-dos by itself ("call mom tomorrow at 6") | A real AI: Claude, ChatGPT or Gemini |
| Needs | Nothing | Your own API key for any of them. Without one it works like Midas |
| Sends your messages | Nowhere | To the AI company you picked, and to the voice company if you connect one |
| In the browser | [/app](https://arsik10.github.io/midas/app/) | [/sweat](https://arsik10.github.io/midas/sweat/) |

The apps ask GitHub now and then whether there is a newer version, and install it when you press Update. Nothing about you is sent.

Both run on Windows, Mac, Linux and Android, and in any modern browser. On an iPhone, open the web version in Safari and choose Share, then "Add to Home Screen".

The desktop apps aren't signed with paid certificates, so Windows and macOS ask before opening them the first time.

## Voice

Midas can answer, remind and scold out loud in four voices: Butler, Overlord, Buddy and Bestie. They are our own characters, made from the voices your system already has plus sound effects (`src/voice.js`), and in the apps they work offline. In a browser, Midas Sweat may pick one of the browser's online voices, which get the text. Midas Sweat can also speak through ElevenLabs or Gemini with your own key; then what it says out loud is sent to that company. For ElevenLabs you choose a voice from your account for each character. Use voices you have the right to use.

Voice input works on Android and in browsers that support it, such as Chrome. Browsers and Android may send your speech to their own speech service.

## Where things are

- `src/` is the app. `text.js` has every word of it in both languages, scolding included. `brain.js` is the built-in chat, `direct.js` talks to Claude, `others.js` to ChatGPT, Gemini and ElevenLabs.
- `site/` is the website. `docs/` is the built site that GitHub Pages serves.
- `voice.js` picks the voices and adds the effects.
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
