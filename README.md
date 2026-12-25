# YTM Desktop

An unofficial personal desktop window for YouTube Music on Windows (not affiliated with Google or YouTube). It opens the real
`music.youtube.com` page — you sign in with your own Google account there — and
puts a custom layout and your own colors on top of it.

It does not download or copy audio and does not block adverts.

## Download (Windows)

1. Open the [latest release](https://github.com/dieodoge/Funny-Music-App/releases/latest).
2. Under **Assets**, download the `YTM-Desktop-Setup` `.exe` file and open it. It installs in a
   few seconds and adds a **YTM Desktop** shortcut to the desktop and the Start menu.
3. Windows may say "Windows protected your PC", because the app is not signed with a paid
   certificate. Click **More info**, then **Run anyway**.
4. In the app, click **Sign in** and sign in with your own Google account.

Each person's sign-in, colors and settings stay on their own PC. To remove the app, use
Windows Settings > Apps > Installed apps > YTM Desktop > Uninstall.

**Updates come by themselves** (from version 1.10.0 on): the app checks this page
when it starts and every few hours, downloads a newer version in the background and
installs it when you close the app. A **Restart to update** button in the top bar
does it straight away.

## Start it

Double-click **YTM Desktop** on the desktop (or find it in the Start menu).

## What is where

- **Top bar**: YouTube Music's own bar, which also moves the window: back and
  forward beside the logo, the search box, the settings button, then minimize,
  maximize and close.
- **Left**: Home, Explore, Library and your playlists.
- **Bottom bar**: track art, title and artist on the left with the **Album**
  button beside them; previous, play/pause, next and the seek bar in the middle;
  volume and extras on the right.
- **Album button**: opens the full album of the song that is playing. It is
  greyed out when the track has no album.
- Keyboard media keys (play/pause, next, previous) work while music is loaded.
- **Taskbar buttons**: hover over the app's taskbar button for previous,
  play/pause and next under its preview.
- YouTube Music sometimes starts with its newer bottom bar instead (a thin
  line along its top in place of the seek bar under the buttons). Your colors,
  the Album button, the spectrum seek bar, the CD case and the media keys work
  with both.

## Change the colors

Click the settings button in the top bar. Pick one of the 18 presets, or click the
swatches next to Accent, Background and Text to choose your own. Changes show
immediately and are remembered. **Reset colors** undoes everything.

## Extras

In the settings panel, under **Look** and **CD**:

- **Glass background**: your desktop shows blurred behind the app, tinted with
  your colours. Switches instantly. (Windows itself makes it solid while Energy
  Saver is on or "Transparency effects" is off in its settings.)
- **3D case while browsing**: the small album picture at the bottom right (shown while
  you browse during a song) becomes a CD case. It turns by itself while music
  plays and comes to rest when you pause; drag it to turn or tilt it; click it to open the
  full player.
- **Spectrum seek bar**: the song's progress bar becomes a live
  spectrum of the music. Bars along its whole length (low notes on the left,
  high notes on the right) rise and fall smoothly with the sound; the whole line
  is in your accent colour, and the seek ball, a darker shade, shows where the
  song is. The sound is read live as it
  plays; nothing is downloaded, saved or sent. Clicking and dragging the bar
  still seeks.
- **Movement**: how the CD moves by itself, from a dropdown: Spin, Sway,
  Float, Flip, Tumble or Still. You can still drag it to turn it in every one.
- **CD color**: Smoke, Clear, Accent, Pearl, Midnight or Holo, for both 3D cases.

Under **Playback**:

- **Sleep timer**: pauses the music after 15, 30 or 45 minutes or an hour, and
  says at what time. Not remembered after the app closes.
- **Show on Discord** (on by default): while music plays, your Discord profile
  shows "Listening to" with the song, artist, album picture and a time bar. It
  goes through the Discord app on your PC (it needs to be open), and is cleared
  when you pause. Turn it off here, or in Discord's own Activity Privacy settings.

Always on:

- **3D CD on the now-playing page**: for songs, the album cover is replaced by
  a large spinning 3D CD case you can drag. The **CD / Cover** switch on its
  corner flips back to the plain cover; the choice is remembered. It and YouTube
  Music's own **Song / Video** switch share one look in your colours, and both
  fade away until you move the mouse over the picture.
- **Lyrics**: open the Lyrics tab on the now-playing page. With timed lyrics
  from LRCLIB (https://lrclib.net) the line being sung lights up in your accent
  colour and the lines glide along with the song; click a line to jump there,
  scroll to look around. **Karaoke lyrics** (settings panel > Look, on by
  default) light the sung line up word by word instead, like karaoke. During a
  gap in the singing, three dots pulse. LRCLIB times lines, not words, so each word's moment is estimated
  from the line's length and the time until the next line. When LRCLIB only has timing for another version of the
  song (a different length, like a radio edit), that timing is used: it is
  usually within a second. Songs without any timing show the same large text,
  from LRCLIB or YouTube Music, scrolling along with the song at an estimated
  pace. Uploaded videos named "Artist - Song (Official Video)" are looked up as
  that song.
  Between songs the view stays put while the next lyrics load, and a song with
  no lyrics at all switches the tab to Up next. Only the song title, artist,
  album and length are sent to LRCLIB.
- **Spinning album disc**: with the 3D case off, the small album picture is a
  round disc that spins while music plays and stops when paused.
- **Adverts stay rectangular**: during an advert the small picture is a plain
  rectangle, not a disc or case.
- **Album art instead of a blank video**: if the player is in video mode and no
  picture arrives within a few seconds, the album art is shown there.

## Signing in

Google refuses sign-in from apps built like this one. To get past that, the app
asks for Google's sign-in page (accounts.google.com only) the way Firefox would.
You type your own email and password on Google's real page. If Google changes
its checks this may stop working.

## Sharing with friends

Send them the link to the [latest release](https://github.com/dieodoge/Funny-Music-App/releases/latest)
and the steps under **Download** above.

## For rebuilding (only needed after changing the code)

Node.js is bundled in `.tools\node` (not installed system-wide). From this folder:

```
.tools\node\npm.cmd start        run from source
.tools\node\npm.cmd test         launch the app and click through every control
.tools\node\npm.cmd run build    rebuild dist\win-unpacked

.tools\node\node.exe test\features.js     disc, CD case, glass, adverts, sign-in page
.tools\node\node.exe test\page-cd.js      3D CD on the now-playing page
.tools\node\node.exe test\case-stays.js   CD case stays through page changes
.tools\node\node.exe test\lyrics.js       lyrics
.tools\node\node.exe test\seek-viz.js     spectrum seek bar
.tools\node\node.exe test\newer-bar.js    YouTube Music's newer bottom bar (the first run may need several starts to get it)
.tools\node\node.exe test\lyrics-lookup.js  lyrics name matching (no app needed)
.tools\node\node.exe test\extras.js       taskbar buttons, sleep timer, Discord switch, update button
.tools\node\node.exe test\layout.js       sidebar, panel edges and the corner case line up (add "newbar" for the newer bar)
.tools\node\node.exe test\discord.js      the Discord status, against a stand-in for Discord (no app needed)
.tools\node\node.exe test\update.js       automatic updates on a built copy (see the top of the file)
.tools\node\node.exe test\signin.js       every sign-in button
.tools\node\node.exe test\packaged.js     the built app in dist\win-unpacked starts
.tools\node\node.exe scripts\make-icon.js  redraw assets\icon.png and icon.ico
```

The tests share `test/helpers.js` (waiting, PASS / FAIL lines, adverts, starting
the app on a throwaway profile in `test/out`). Their windows open off the screen.

Code layout: `src/main.js` (window, settings, saving), `src/shell.*` (settings
panel, and the bar shown when YouTube Music is not up), `src/ytm-style.css` (layout and colors applied to the page),
`src/ytm-preload.js` (everything added to the page: Album button, disc and CD
cases, lyrics, spectrum seek bar), `src/theme.js` (presets, CD styles and
animations, colour variables), `src/lyrics.js` (the LRCLIB lookup), `src/discord.js`
(the Discord status). `scripts/make-icon.js` draws the app icon and the taskbar
button icons in `assets`.

Each GitHub release needs three files from `dist`: the `YTM-Desktop-Setup-<version>.exe`,
its `.blockmap` and `latest.yml`. Installed copies read `latest.yml` from the latest
release to find updates; without it they stay on their version.

## License

MIT; see [LICENSE](LICENSE).
