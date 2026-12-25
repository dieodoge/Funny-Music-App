# YTM Desktop (repo: Funny-Music-App)

Electron window around the real music.youtube.com, with its own colours, lyrics, 3D CD and spectrum bar. Nothing is scraped or downloaded, and adverts are left alone.

## Where things live
| File | Job |
|---|---|
| `src/main.js` | Window (`setPageHasBar`, `setDrawer`), saved settings (`OPTIONS`), sign-in header, updates, media keys, taskbar buttons |
| `src/shell.html` / `.css` / `.js` | Settings panel, and the bar seen only while YouTube Music is not up (loading, offline, Google's sign-in). New on/off setting: a row in `shell.html`, `SWITCHES` in `shell.js` and `OPTIONS` in `main.js` |
| `src/ytm-preload.js` | Everything added to the page: top bar buttons (`syncBar`), Album button, CD (`syncCase`, `turnCase`), spectrum (`drawViz`), lyrics and karaoke (`syncLyrics`, `tickLyrics`) |
| `src/ytm-style.css` | Look of the page (CRLF line endings) |
| `src/theme.js` | 18 presets (accent, background, text + a hidden `glow`), every shade made from them (`colorVars`), `renew` (a saved preset from before December 2026 becomes its new version) |
| `src/lyrics.js`, `src/discord.js` | LRCLIB lookup, Discord status |

## Build and test
- `npm start`, `npm run build`. Tests drive the real app, signed out and muted: `node test/lyrics.js`, `features.js`, `page-cd.js`..., and `npm test -- --no-media-keys`.
- Probes and pictures go in `test/out` (not in git). Test windows open off the owner's screen by themselves (`TEST_MODE` in `main.js`); anything that must be seen goes on the second monitor (left of the main one), never the main one.
- Newer Electron (security fixes, about every week): same first number = fixes only. `npm install --save-dev electron@<version>`, then `node node_modules/electron/install.js` (npm does not download the browser itself), every suite, the glass on a real screen, `test/update.js` on a build.
- Release: bump the version, PR into `main`, build, then `gh release create` with the exe, `.blockmap` and `latest.yml`. Ask the owner before publishing. Installed copies update themselves.

## What bites
- **Any style change on the page is expensive once a song is loaded:** 11 to 20 ms each, YouTube's own doing. Anything that moves every frame goes inside a **shadow root** (about 0.2 ms each: YouTube's style rules cannot see in), like the CD, or on a canvas, like the spectrum. Both are capped at about 60 a second (`skipFrame`). Whole app, % of one core: 30 to 53 playing, 3 to 15 paused, 1 to 8 with nothing loaded, 4 to 6 playing while minimized (it was 117 playing or paused).
- `app.getAppMetrics()` CPU is a share of the *whole* processor: on 12 threads, 8.3% is one full core. Also read CDP `Performance.getMetrics` and the frame rate.
- The page covers the whole window and YouTube Music's own top bar is the title bar (`-webkit-app-region: drag`); Windows draws minimize / maximize / close over its right end (138px kept free).
- Leaving full screen changes the window's size once more without a `resize` event (`leave-full-screen` in `main.js`).
- After a resize Electron's `getBounds()` is 16px / 8px too small for this window; `getContentBounds()` is right.
- Playwright stops a minimized window from counting as hidden; in a normal launch it does. The checks on a timer (`every`) rest then.
- Asking where something is on the page (`getClientRects`, so also `songClock()`) makes YouTube's page work out its layout: fine twice a second, not in every event or frame.
- A test can hang in `app.close()` after the app has really closed: Playwright's debug connection keeps the bare process alive. The built app, closed normally, is gone in under 0.3 s.
- **Colours:** shades are made in OKLCH / OKLab; in plain RGB they turn grey. Never wash the accent over the background: opposite hues mix to grey. The soft light, hover and chosen items use `--app-glow`; the accent is only for play, progress, the current song, focus and the main button.
- YouTube paints some parts in fixed colours (menus, share box, comments, toasts) and has two sets of names, `--yt-spec-*` and the newer `--yt-sys-color-baseline--*`. After a style change look at those on a **light** preset: that is where text vanishes.
- YouTube's pop-ups (`tp-yt-iron-dropdown`) sit at `left: 0; top: 0` while they measure themselves, and place themselves after. A rule that moves them then throws them off the screen: colour them, never move them.
- Page screenshots never show the real glass (Windows draws the blur). Judge it with a screen capture over a picture of your own. The tint must stay light (`--app-window` with `glass`: 22% dark, 34% light): the owner wants to see the desktop.
- Windows turned the glass flat grey as soon as another window was active: `main.js` sets it again on `blur`. Energy Saver and "Transparency effects" off still make it solid.
- YouTube Music has two player bars (`ytmusic-player-bar`, `ytmusic-miniplayer`) and picks one at random per start. Style and test both.
- The page's `video` can hold two songs back to back: use `songClock()`, not `currentTime`.
- YouTube's page replaces `element.getAnimations()` with one that returns nothing: use `document.getAnimations()`.
- Signed out, tests can sit through two minutes of adverts, or be refused a song ("Something went wrong"): run that suite again. `pick-song` takes a search, for a known song.
- Test profiles are signed out. Never copy the owner's profile, and never type their password.
