// Checks the taskbar preview buttons, the sleep timer, the Discord switch and the
// "Restart to update" button. The taskbar buttons are pressed through the app
// itself (never the real keyboard), and the sleep timer is sped up for the test.
// Run with:  node test/extras.js
const path = require('path');
const fs = require('fs');
const { sleep, until, report, skipAdvert, startApp, waitForMusic } = require('./helpers');
const { PRESETS } = require('../src/theme');
const { check, finish } = report();
(async () => {
  // A light preset, so the app itself is light while the taskbar keeps the system's colours
  // (as it was saved before December 2026).
  const { app, ytm, shell, profile } = await startApp('extras', { colors: { accent: '#c2185b', background: '#fbe8ee', text: '#3a1424' }, window: { x: 60, y: 40, width: 1240, height: 820 } });
  const accent = await ytm.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--app-accent').trim());
  check('A preset saved with its old colours becomes the new version', accent === PRESETS.find((p) => p.id === 'raspberry-blush').accent, accent);
  // Watch what the app puts on the taskbar and what the music page reports.
  await app.evaluate(({ BrowserWindow, ipcMain }) => {
    const w = BrowserWindow.getAllWindows()[0];
    const real = w.setThumbarButtons.bind(w);
    w.setThumbarButtons = (buttons) => {
      const ok = real(buttons);
      globalThis.__thumbar = { buttons, ok };
      return ok;
    };
    ipcMain.on('player:state', (_event, state) => {
      globalThis.__player = state;
    });
  });
  const thumbar = () => app.evaluate(({ nativeImage, nativeTheme }, dir) => {
    const t = globalThis.__thumbar;
    if (!t) return null;
    const colour = nativeTheme.shouldUseDarkColorsForSystemIntegratedUI ? 'white' : 'black';
    const same = t.buttons.every((b, i) => b.icon.toDataURL() === nativeImage.createFromPath(`${dir}/${['previous', b.tooltip.toLowerCase(), 'next'][i]}-${colour}.png`).toDataURL());
    return { ok: t.ok, tips: t.buttons.map((b) => b.tooltip), colour, iconsMatch: same, icons: t.buttons.map((b) => b.icon.getSize().width) };
  }, path.join(__dirname, '..', 'assets', 'thumbar'));
  const press = (i) => app.evaluate((_e, n) => globalThis.__thumbar.buttons[n].click(), i);
  const paused = () => ytm.evaluate(() => document.querySelector('ytmusic-player video').paused);

  await require('./pick-song')(ytm);
  await waitForMusic(ytm);
  await sleep(1500);

  const playing = await until(async () => { const t = await thumbar(); return t && t.tips[1] === 'Pause' && t; }, 10000);
  check('Taskbar preview shows previous, pause and next while music plays', playing && playing.ok && playing.tips.join() === 'Previous,Pause,Next', JSON.stringify(playing));
  check('Taskbar icons follow the Windows taskbar colours, not the app colours', playing && playing.iconsMatch && playing.icons.every((w) => w === 16), JSON.stringify(playing && { colour: playing.colour, iconsMatch: playing.iconsMatch }));

  // During an advert nothing is reported (Discord never shows adverts): wait it out.
  const reported = (await until(async () => {
    await ytm.evaluate(skipAdvert);
    const r = await app.evaluate(() => globalThis.__player);
    return r && r.track ? r : null;
  }, 60000)) || (await app.evaluate(() => globalThis.__player));
  const page = await ytm.evaluate(() => { const v = document.querySelector('ytmusic-player video'); const m = navigator.mediaSession.metadata; return { title: m && m.title, artist: m && m.artist, startedAt: Date.now() - v.currentTime * 1000 }; });
  check(
    'The music page tells the app what is playing (for Discord)',
    reported && reported.playing && reported.track && reported.track.title === page.title && reported.track.artist === page.artist && /^https:/.test(reported.track.art) && Math.abs(reported.track.startedAt - page.startedAt) < 3000 && reported.track.duration > 0,
    JSON.stringify(reported && { ...reported.track, art: (reported.track && reported.track.art || '').slice(0, 40) }),
  );

  await press(1);
  const pausedNow = await until(paused, 5000, 200);
  const afterPause = await until(async () => { const t = await thumbar(); return t && t.tips[1] === 'Play' && t; }, 5000, 200);
  check('Taskbar pause button pauses, and turns into play', Boolean(pausedNow && afterPause && afterPause.iconsMatch), JSON.stringify(afterPause));
  await press(1);
  check('Taskbar play button plays again', Boolean(await until(async () => !(await paused()), 5000, 200)));

  const before = page.title;
  await press(2);
  const changed = await until(async () => {
    await ytm.evaluate(skipAdvert);
    return ytm.evaluate((t) => { const m = navigator.mediaSession.metadata; return m && m.title && m.title !== t && m.title; }, before);
  }, 30000);
  check('Taskbar next button skips to the next song', Boolean(changed), `${before} -> ${changed}`);
  await waitForMusic(ytm);

  // Sleep timer, sped up: 15 minutes become 2 seconds.
  await ytm.click('#ytmd-settings');
  await app.evaluate(() => {
    const real = globalThis.setTimeout;
    globalThis.__realTimeout = real;
    globalThis.setTimeout = (fn, ms, ...rest) => real(fn, ms >= 15 * 60000 ? 2000 : ms, ...rest);
  });
  await shell.selectOption('#sleep-timer', '15');
  const note = await until(() => shell.evaluate(() => /pauses at/.test(document.getElementById('sleep-note').textContent) && document.getElementById('sleep-note').textContent), 3000, 100);
  const expected = new Date(Date.now() + 15 * 60000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  check('Choosing a sleep time says when the music will pause', Boolean(note) && note.includes(expected), `${note} (expected ${expected})`);
  const slept = await until(paused, 8000, 200);
  const reset = await until(() => shell.evaluate(() => document.getElementById('sleep-timer').value === '0' && !document.getElementById('sleep-note').textContent), 3000, 200);
  check('When the time is up the music pauses and the timer goes back to Off', Boolean(slept && reset), `paused ${slept}, ${reset}`);
  await app.evaluate(() => { globalThis.setTimeout = globalThis.__realTimeout; });
  await shell.selectOption('#sleep-timer', '30');
  await sleep(300);
  await shell.selectOption('#sleep-timer', '0');
  const off = await until(() => shell.evaluate(() => !document.getElementById('sleep-note').textContent), 3000, 100);
  check('A sleep timer can be turned off again', Boolean(off));

  // Discord switch: on by default, remembered when turned off.
  const discordOn = await shell.evaluate(() => document.getElementById('toggle-discord').checked);
  await shell.click('#toggle-discord');
  await sleep(1200);
  const saved = JSON.parse(fs.readFileSync(path.join(profile, 'ytm-desktop.json'), 'utf8'));
  check('"Show on Discord" is on by default and is remembered when turned off', discordOn && saved.discord === false, `default ${discordOn}, saved ${saved.discord}`);
  await shell.evaluate(() => document.querySelector('.drawer-body').scrollTo(0, 1e5));
  await sleep(400);
  await shell.screenshot({ path: path.join(__dirname, 'out', '20-playback-panel.png') });

  // A downloaded update shows the button (not pressed: that would install it).
  const hiddenFirst = await ytm.evaluate(() => document.getElementById('ytmd-update').hidden);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.send('ytmd-bar', { update: '9.9.9' }));
  const shown = await until(() => ytm.evaluate(() => { const b = document.getElementById('ytmd-update'); return !b.hidden && b.getBoundingClientRect().width > 40 && b.title; }), 3000, 100);
  check('"Restart to update" appears only once an update is downloaded', hiddenFirst && Boolean(shown) && shown.includes('9.9.9'), String(shown));
  await ytm.screenshot({ path: path.join(__dirname, 'out', '21-update-button.png'), clip: { x: 0, y: 0, width: 900, height: 64 } });

  await app.close().catch(() => {});
  finish();
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
