// Checks the spectrum seek bar: off by default; when switched on the seek bar
// becomes the glowing picture of the song, the music keeps playing, the volume
// still works, clicking still seeks, and switching it off brings the plain bar
// back. Run with:  node test/seek-viz.js
const path = require('path');
const fs = require('fs');
const { sleep, until, report, startApp, waitForMusic } = require('./helpers');

const { check, finish } = report();

(async () => {
  const { app, profile, ytm, shell } = await startApp('seek-viz', { glass: true, window: { x: 60, y: 40, width: 1240, height: 820 } });

  await require('./pick-song')(ytm);
  await waitForMusic(ytm);
  // (Some starts show no seek bar for a while: YouTube Music tries out both.)
  const classic = await until(() => ytm.evaluate(() => [...document.querySelectorAll('ytmusic-player-bar #progress-bar #sliderBar')].some((t) => t.getClientRects().length)), 60000);
  if (!classic) {
    // YouTube Music sometimes starts with its newer player design, which the spectrum does not draw on yet.
    const newDesign = await ytm.evaluate(() => Boolean(document.querySelector('.ytMusicMiniPlayerProgressBar')));
    check('A seek bar to draw on', false, newDesign ? "YouTube Music started with its newer player design (no classic seek bar); run again" : 'no seek bar at all');
    await app.close().catch(() => {});
    finish();
  }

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

  // The part already played is painted in the accent colour, and nothing past the playhead is.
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
  check('The part already played glows in the accent colour, and only that part', painted.before > 0 && painted.after === 0, `${painted.before} glowing pixels before the playhead, ${painted.after} after it`);

  // The whole line reacts: bar heights across each quarter of it, a moment apart.
  const heights = () =>
    ytm.evaluate(() => {
      const c = document.getElementById('ytmd-viz');
      const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const tall = [];
      for (let x = 0; x < c.width; x++) {
        let top = c.height / 2;
        for (let y = 0; y < c.height / 2; y++) {
          if (px[(y * c.width + x) * 4 + 3] > 20) {
            top = y;
            break;
          }
        }
        tall.push(c.height - 2 * top);
      }
      const quarter = Math.floor(c.width / 4);
      return [0, 1, 2, 3].map((q) => Math.max(...tall.slice(q * quarter, (q + 1) * quarter)));
    });
  const motion = [];
  for (let i = 0; i < 12; i++) {
    motion.push(await heights());
    await sleep(120);
  }
  const moved = [0, 1, 2, 3].map((q) => Math.max(...motion.map((m) => m[q])) - Math.min(...motion.map((m) => m[q])));
  check('The whole line moves with the music, end to end', moved.every((m) => m >= 4), `each quarter rose and fell by ${moved.join(', ')} px`);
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
  await sleep(800); // the page glides back to full width first
  // Clicking still seeks.
  const box = await ytm.evaluate(() => {
    const t = [...document.querySelectorAll('ytmusic-player-bar #progress-bar #sliderBar')].find((e) => e.getClientRects().length);
    const r = t.getBoundingClientRect();
    return { x: r.x + r.width * 0.5, y: r.y + r.height / 2 };
  });
  await ytm.mouse.click(box.x, box.y);
  const seek = await until(() => ytm.evaluate(() => { const v = document.querySelector('ytmusic-player video'); return Math.abs(v.currentTime / v.duration - 0.5) < 0.06 ? Math.round((v.currentTime / v.duration) * 100) : null; }), 5000);
  const went = seek || (await ytm.evaluate(() => { const v = document.querySelector('ytmusic-player video'); return `went to ${Math.round((v.currentTime / v.duration) * 100)}% (${v.currentTime.toFixed(1)} of ${v.duration.toFixed(1)}s${v.paused ? ', paused' : ''})`; }));
  check('Clicking the spectrum still jumps to that point', Boolean(seek), seek ? `${seek}% through the song` : went);

  // Paused, with the bars settled: a click elsewhere moves the lit part at once.
  await ytm.evaluate(() => document.querySelector('ytmusic-player video').pause());
  await sleep(2500);
  const p20 = await ytm.evaluate(() => { const r = document.getElementById('ytmd-viz').getBoundingClientRect(); return { x: r.x + r.width * 0.2, y: r.y + r.height / 2 }; });
  await ytm.mouse.click(p20.x, p20.y);
  await sleep(100);
  const edge = await ytm.evaluate(() => {
    const c = document.getElementById('ytmd-viz');
    const r = c.getBoundingClientRect();
    const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const probe = document.createElement('i');
    probe.style.color = 'var(--app-accent)';
    document.body.append(probe);
    const [ar, ag, ab] = getComputedStyle(probe).color.match(/\d+/g).map(Number);
    probe.remove();
    let lit = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] > 120 && Math.abs(px[i] - ar) + Math.abs(px[i + 1] - ag) + Math.abs(px[i + 2] - ab) < 40) lit = Math.max(lit, ((i / 4) % c.width) + 1);
    }
    const v = document.querySelector('ytmusic-player video');
    return { lit: Math.round((lit * r.width) / c.width), at: Math.round((v.currentTime / v.duration) * r.width), paused: v.paused };
  });
  check('Paused, a click elsewhere moves the lit part at once', edge.paused && Math.abs(edge.lit - edge.at) <= 8, `lit part ends at ${edge.lit}px, the song is at ${edge.at}px, 0.1 s after the click`);

  await sleep(800);
  check('The choice is remembered', JSON.parse(fs.readFileSync(path.join(profile, 'ytm-desktop.json'), 'utf8')).seekViz === true);

  await app.close().catch(() => {});
  finish();
})().catch((err) => {
  console.error(err);
  process.exit(2);
});
