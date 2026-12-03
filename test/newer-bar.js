// Checks the app on YouTube Music's newer player bar (ytmusic-miniplayer),
// which YouTube Music shows on some starts instead of the classic one. The
// first run keeps starting fresh test profiles until one shows it (it can take
// several), then reuses that profile. Run with:  node test/newer-bar.js
const path = require('path');
const fs = require('fs');
const { sleep, until, report, startApp, waitForMusic } = require('./helpers');

const { check, finish } = report();
const settings = { seekViz: true, case3d: true, colors: { accent: '#c2185b', background: '#fbe8ee', text: '#3a1424' }, window: { x: 60, y: 40, width: 1240, height: 820 } };
const profile = path.join(__dirname, 'out', 'profile-newbar');

async function newerStart() {
  for (let attempt = 1; attempt <= 15; attempt++) {
    const started = await startApp('newbar', settings, { keep: true });
    await require('./pick-song')(started.ytm);
    await waitForMusic(started.ytm);
    const design = await until(() => started.ytm.evaluate(() => (document.querySelector('ytmusic-miniplayer .ytMusicMiniPlayerProgressBar') ? 'newer' : document.querySelector('ytmusic-player-bar #progress-bar') ? 'classic' : '')), 20000);
    if (design === 'newer') return { ...started, attempt };
    await started.app.close().catch(() => {});
    fs.rmSync(profile, { recursive: true, force: true }); // a new visitor gets a new draw
  }
  return null;
}

// Runs in the page: a CSS colour (such as var(--app-accent)) as the browser writes it.
const colorOf = (ytm, value) =>
  ytm.evaluate((v) => {
    const probe = document.createElement('i');
    probe.style.color = v;
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, value);

(async () => {
  const started = await newerStart();
  if (!started) {
    check('YouTube Music showed its newer player bar', false, 'not in 15 starts');
    finish();
  }
  const { app, ytm, attempt } = started;
  check('YouTube Music showed its newer player bar', true, attempt > 1 ? `after ${attempt} starts` : 'reusing the saved test profile');

  // Colours: readable on a light preset, the accent where the app puts it.
  const accent = await colorOf(ytm, 'var(--app-accent)');
  const text = await colorOf(ytm, 'var(--app-text)');
  const seen = await ytm.evaluate(() => {
    const css = (sel) => getComputedStyle(document.querySelector(sel));
    return {
      title: css('ytmusic-miniplayer .ytmusicTrackInfoTitle').color,
      play: css('ytmusic-miniplayer .ytmusicPlayerControlsPlayPauseButton button').backgroundColor,
      next: css('ytmusic-miniplayer .ytmusicPlayerControlsNextButton button').color,
      line: document.querySelector('.ytMusicMiniPlayerProgressBar').style.background ? getComputedStyle(document.querySelector('.ytMusicMiniPlayerProgressBar')).backgroundImage : '',
    };
  });
  check('The title is in your text colour', seen.title === text, `${seen.title} (text ${text})`);
  check('Play / pause is the accent circle', seen.play === accent, seen.play);
  check('The other buttons are readable (not white)', seen.next !== 'rgb(255, 255, 255)', seen.next);
  await ytm.screenshot({ path: path.join(__dirname, 'out', '21-newer-bar.png') });

  // The Album button beside the title.
  const album = await until(() => ytm.evaluate(() => {
    const b = document.getElementById('ytmd-album-button');
    return b && b.closest('ytmusic-miniplayer') && b.getClientRects().length ? { disabled: b.disabled, title: b.title } : null;
  }), 10000);
  check('The Album button sits beside the title', Boolean(album), album ? album.title : 'missing');

  // The spectrum along the top of the bar.
  const viz = await until(() => ytm.evaluate(() => {
    const c = document.getElementById('ytmd-viz');
    const line = document.querySelector('.ytMusicMiniPlayerProgressBar').getBoundingClientRect();
    const bar = document.querySelector('ytmusic-miniplayer').getBoundingClientRect();
    if (!c || c.hidden || Number(c.dataset.level) < 0.05) return null;
    const r = c.getBoundingClientRect();
    return { inside: r.top >= bar.top - 1 && r.bottom <= bar.bottom, overLine: Math.abs(r.left - line.left) <= 1 && Math.abs(r.width - line.width) <= 1 && line.top >= r.top && line.bottom <= r.bottom + 1, level: c.dataset.level, line: Math.round(line.height) };
  }), 15000);
  check('The spectrum moves along the top of the bar, inside it', Boolean(viz) && viz.inside && viz.overLine, JSON.stringify(viz));
  const painted = await ytm.evaluate(() => {
    const c = document.getElementById('ytmd-viz');
    const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const v = document.querySelector('ytmusic-player video');
    const playhead = (v.currentTime / v.duration) * c.width;
    const probe = document.createElement('i');
    probe.style.color = 'var(--app-accent)';
    document.body.append(probe);
    const [ar, ag, ab] = getComputedStyle(probe).color.match(/\d+/g).map(Number);
    probe.remove();
    let before = 0;
    let after = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 120 || Math.abs(px[i] - ar) + Math.abs(px[i + 1] - ag) + Math.abs(px[i + 2] - ab) >= 40) continue;
      if ((i / 4) % c.width < playhead + 6) before++;
      else after++;
    }
    return { before, after };
  });
  check('Only the part already played is lit', painted.before > 0 && painted.after === 0, `${painted.before} lit pixels before the playhead, ${painted.after} after`);
  await ytm.screenshot({ path: path.join(__dirname, 'out', '22-newer-bar-spectrum.png'), clip: await ytm.evaluate(() => { const b = document.querySelector('ytmusic-miniplayer').getBoundingClientRect(); return { x: b.x, y: b.y - 10, width: b.width, height: b.height + 10 }; }) });

  // The Album button opens the album, and the music keeps going.
  const state = () => ytm.evaluate(() => document.querySelector('ytmusic-app-layout').getAttribute('player-ui-state'));
  if (album && !album.disabled) {
    await ytm.evaluate(() => document.getElementById('ytmd-album-button').click());
    // (The newer bar opens an album as its playlist page, "playlist?list=OLAK5uy_...".)
    const opened = await until(() => ytm.evaluate(() => (/^\/browse\/MPRE/.test(location.pathname) || /[?&]list=OLAK5uy_/.test(location.search) ? location.pathname + location.search.slice(0, 20) : null)), 10000);
    const t0 = await ytm.evaluate(() => document.querySelector('ytmusic-player video').currentTime);
    await sleep(1500);
    const t1 = await ytm.evaluate(() => document.querySelector('ytmusic-player video').currentTime);
    check('The Album button opens the album, music still playing', Boolean(opened) && t1 > t0 + 0.8, `${opened || 'did not open'}, ${t0.toFixed(1)}s → ${t1.toFixed(1)}s`);
  } else {
    check('The Album button opens the album, music still playing', false, 'this track has no album to try');
  }

  // Browsing: the 3D case shows the song and opens the full player.
  const caseShown = await until(() => ytm.evaluate(() => {
    const c = document.getElementById('ytmd-case');
    const title = document.querySelector('ytmusic-miniplayer .ytmusicTrackInfoTitle');
    if (!c || c.hidden || !c.getClientRects().length) return null;
    const r = c.getBoundingClientRect();
    return { back: c.querySelector('.back b').textContent, title: title.textContent.trim(), x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }), 10000);
  check('While browsing, the 3D case shows the song', Boolean(caseShown) && caseShown.back === caseShown.title, caseShown ? `"${caseShown.back}"` : 'not shown');
  if (caseShown) {
    await ytm.mouse.click(caseShown.x, caseShown.y);
    const open = await until(async () => ((await state()) === 'PLAYER_PAGE_OPEN' ? true : null), 5000);
    check('Clicking the case opens the full player', Boolean(open), await state());
  }

  // Clicking the spectrum seeks, without opening or closing the full player.
  await sleep(1200);
  const before = await state();
  const spot = await ytm.evaluate(() => { const r = document.getElementById('ytmd-viz').getBoundingClientRect(); return { x: r.x + r.width * 0.5, y: r.y + r.height / 2 }; });
  await ytm.mouse.click(spot.x, spot.y);
  const seek = await until(() => ytm.evaluate(() => { const v = document.querySelector('ytmusic-player video'); return Math.abs(v.currentTime / v.duration - 0.5) < 0.06 ? Math.round((v.currentTime / v.duration) * 100) : null; }), 5000);
  const after = await state();
  check('Clicking the spectrum jumps there, and leaves the full player as it was', Boolean(seek) && after === before, `${seek ? `${seek}% through the song` : 'did not seek'}, ${before} → ${after}`);

  // The buttons the keyboard media keys press (the same lookup as in main.js).
  const keys = await ytm.evaluate(() => ['#play-pause-button', '.next-button', '.previous-button'].map((classic, i) => {
    const newer = ['.ytmusicPlayerControlsPlayPauseButton', '.ytmusicPlayerControlsNextButton', '.ytmusicPlayerControlsPreviousButton'][i];
    const host = document.querySelector(`ytmusic-player-bar ${classic}, ytmusic-miniplayer ${newer}`);
    return Boolean(host && host.querySelector('button'));
  }));
  check('The media keys find play / pause, next and previous', keys.every(Boolean), JSON.stringify(keys));

  await app.close().catch(() => {});
  finish();
})().catch((err) => {
  console.error(err);
  process.exit(2);
});
