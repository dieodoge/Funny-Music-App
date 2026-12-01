// Checks the spectrum seek bar: off by default; when switched on the seek bar
// becomes the glowing picture of the song, the music keeps playing, the volume
// still works, clicking still seeks, and switching it off brings the plain bar
// back. Run with:  node test/seek-viz.js
const path = require('path');
const fs = require('fs');
const { _electron: electron } = require('playwright-core');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, t) => {
  const end = Date.now() + t;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* retry */
    }
    if (Date.now() > end) return null;
    await sleep(300);
  }
};
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

(async () => {
  const profile = path.join(__dirname, 'out', 'profile-seek-viz');
  fs.rmSync(profile, { recursive: true, force: true });
  fs.mkdirSync(profile, { recursive: true });
  fs.writeFileSync(path.join(profile, 'ytm-desktop.json'), JSON.stringify({ glass: true, window: { x: 60, y: 40, width: 1240, height: 820 } }));
  const app = await electron.launch({ args: [path.join(__dirname, '..')], env: { ...process.env, YTM_TEST: '1', YTM_USER_DATA: profile } });
  await sleep(9000);
  const ytm = app.windows().find((p) => !p.url().startsWith('file:'));
  require('./crash-watch')(app, ytm);
  const shell = app.windows().find((p) => p.url().startsWith('file:'));

  await require('./pick-song')(ytm, until, sleep);
  const noAdvert = () =>
    until(
      () =>
        ytm.evaluate(() => {
          const s = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button');
          if (s && s.offsetParent) s.click();
          const v = document.querySelector('ytmusic-player video');
          return !document.querySelector('ytmusic-player .ad-showing') && v && !v.paused && v.currentTime > 1;
        }),
      120000,
    );
  await noAdvert();

  const state = () =>
    ytm.evaluate(() => {
      const c = document.getElementById('ytmd-viz');
      const bars = [...document.querySelectorAll('ytmusic-player-bar #progress-bar #sliderBar')].find((t) => t.getClientRects().length);
      const t = bars.getBoundingClientRect();
      const r = c && !c.hidden ? c.getBoundingClientRect() : null;
      const v = document.querySelector('ytmusic-player video');
      return {
        on: document.documentElement.hasAttribute('ytmd-viz'),
        canvas: r && { left: Math.round(r.left - t.left), width: Math.round(r.width - t.width), height: Math.round(r.height) },
        level: c ? Number(c.dataset.level) : null,
        track: getComputedStyle(bars.querySelector('#progressContainer')).backgroundColor,
        time: v.currentTime,
        paused: v.paused,
      };
    });

  const off = await state();
  check('Off by default: the plain seek bar', !off.on && !off.canvas && off.track !== 'rgba(0, 0, 0, 0)', off.track);

  await shell.click('#btn-settings');
  await shell.click('#toggle-seek-viz');
  // (The Colors panel glides open meanwhile; wait until the seek bar has settled.)
  let last = null;
  const on = await until(async () => {
    const s = (last = await state());
    return s.on && s.canvas && Math.abs(s.canvas.left) <= 1 && Math.abs(s.canvas.width) <= 1 ? s : null;
  }, 15000);
  check('Switching it on draws the spectrum over the seek bar', Boolean(on) && Math.abs(on.canvas.left) <= 1 && Math.abs(on.canvas.width) <= 1 && on.canvas.height === 22 && on.track === 'rgba(0, 0, 0, 0)', JSON.stringify((on || last || {}).canvas || 'not shown'));
  await shell.click('#btn-drawer-close');

  const t0 = (await state()).time;
  await sleep(2500);
  const t1 = await state();
  check('The music keeps playing through it', !t1.paused && t1.time - t0 > 1.5, `${t0.toFixed(1)}s → ${t1.time.toFixed(1)}s`);

  const loud = await until(async () => {
    const s = await state();
    return s.level > 0.05 ? s.level : null;
  }, 8000);
  check('It hears the music', Boolean(loud), `loudness ${loud}`);

  // The page's own volume still decides how loud it is.
  const levels = async (ms) => {
    const seen = [];
    for (let end = Date.now() + ms; Date.now() < end; ) {
      seen.push((await state()).level);
      await sleep(200);
    }
    return seen.reduce((a, b) => a + b, 0) / seen.length;
  };
  const full = await levels(2000);
  await ytm.evaluate(() => { document.querySelector('ytmusic-player video').volume = 0.03; });
  await sleep(800);
  const quiet = await levels(2000);
  await ytm.evaluate(() => { document.querySelector('ytmusic-player video').volume = 1; });
  check('The volume still controls the sound', quiet < full * 0.6, `loudness ${full.toFixed(2)} at full volume, ${quiet.toFixed(2)} turned down`);

  // The part already played is painted in the accent colour.
  const painted = await ytm.evaluate(() => {
    const c = document.getElementById('ytmd-viz');
    const g = c.getContext('2d');
    const px = g.getImageData(0, 0, c.width, c.height).data;
    const probe = document.createElement('i');
    probe.style.color = 'var(--app-accent)';
    document.body.append(probe);
    const [ar, ag, ab] = getComputedStyle(probe).color.match(/\d+/g).map(Number);
    probe.remove();
    let accent = 0;
    let other = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 120) continue;
      if (Math.abs(px[i] - ar) + Math.abs(px[i + 1] - ag) + Math.abs(px[i + 2] - ab) < 40) accent++;
      else other++;
    }
    return { accent, other };
  });
  check('The part already played glows in the accent colour', painted.accent > 20, JSON.stringify(painted));
  await sleep(6000);
  await ytm.screenshot({ path: path.join(__dirname, 'out', '20-seek-viz.png'), clip: await ytm.evaluate(() => { const b = document.querySelector('ytmusic-player-bar').getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }) }).catch(() => {});

  await shell.click('#btn-settings');
  await shell.click('#toggle-seek-viz');
  const back = await until(async () => {
    const s = await state();
    return !s.on && !s.canvas ? s : null;
  }, 6000);
  const t2 = await state();
  await sleep(1500);
  const t3 = await state();
  check('Switching it off brings the plain seek bar back, music still playing', Boolean(back) && back.track !== 'rgba(0, 0, 0, 0)' && !t3.paused && t3.time > t2.time + 0.8, back ? `${back.track}, ${t2.time.toFixed(1)}s → ${t3.time.toFixed(1)}s${t3.paused ? ' (paused)' : ''}` : 'still showing');

  // On again for the seek check. (Signed out, this test copy cannot load the
  // music after a jump, so the playing checks come first.)
  await shell.click('#toggle-seek-viz');
  await until(async () => (await state()).on, 15000);
  await shell.click('#btn-drawer-close');
  // Clicking still seeks.
  const box = await ytm.evaluate(() => {
    const t = [...document.querySelectorAll('ytmusic-player-bar #progress-bar #sliderBar')].find((e) => e.getClientRects().length);
    const r = t.getBoundingClientRect();
    return { x: r.x + r.width * 0.5, y: r.y + r.height / 2 };
  });
  await ytm.mouse.click(box.x, box.y);
  const seek = await until(() => ytm.evaluate(() => { const v = document.querySelector('ytmusic-player video'); return Math.abs(v.currentTime / v.duration - 0.5) < 0.06 ? Math.round((v.currentTime / v.duration) * 100) : null; }), 5000);
  check('Clicking the spectrum still jumps to that point', Boolean(seek), seek ? `${seek}% through the song` : 'did not seek');

  await sleep(800);
  check('The choice is remembered', JSON.parse(fs.readFileSync(path.join(profile, 'ytm-desktop.json'), 'utf8')).seekViz === true);

  await app.close().catch(() => {});
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(2);
});
