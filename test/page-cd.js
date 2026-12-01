// Checks the 3D CD on the now-playing page: it replaces the cover, spins,
// turns when dragged, ignores plain clicks, and the CD / Cover switch and the
// CD colour picker work and are remembered. Run with:  node test/page-cd.js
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
  const profile = path.join(__dirname, 'out', 'profile-page-cd');
  fs.rmSync(profile, { recursive: true, force: true });
  fs.mkdirSync(profile, { recursive: true });
  // The corner 3D case is off: the page's CD must show regardless.
  fs.writeFileSync(path.join(profile, 'ytm-desktop.json'), JSON.stringify({ glass: true, cdStyle: 'holo', window: { x: 60, y: 40, width: 1240, height: 820 } }));
  const app = await electron.launch({ args: [path.join(__dirname, '..')], env: { ...process.env, YTM_TEST: '1', YTM_USER_DATA: profile } });
  await sleep(9000);
  const ytm = app.windows().find((p) => !p.url().startsWith('file:'));
  require('./crash-watch')(app, ytm);
  const shell = app.windows().find((p) => p.url().startsWith('file:'));

  await require('./pick-song')(ytm, until, sleep);
  await until(
    () =>
      ytm.evaluate(() => {
        const s = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button');
        if (s && s.offsetParent) s.click();
        return !document.querySelector('ytmusic-player .ad-showing') && document.querySelector('video').currentTime > 1;
      }),
    120000,
  );
  const mode = await require('./pick-song').preferSong(ytm, until);
  await ytm.evaluate(() => {
    if (document.querySelector('ytmusic-app-layout[player-page-open]')) return;
    const h = document.querySelector('ytmusic-player-bar .toggle-player-page-button');
    (h.querySelector('button') || h).click();
  });

  const state = () =>
    ytm.evaluate(() => {
      const c = document.getElementById('ytmd-case');
      const img = document.querySelector('ytmusic-player #song-image');
      const b = document.getElementById('ytmd-page-cd-switch');
      const shown = Boolean(c && !c.hidden && c.classList.contains('on-page'));
      const tf = c ? c.querySelector('.box').style.transform : '';
      const at = tf.indexOf('rotateY(');
      const ir = img.getBoundingClientRect();
      return {
        shown,
        size: shown ? Math.round(c.getBoundingClientRect().width) : 0,
        cover: Math.round(Math.min(ir.width, ir.height)),
        coverHidden: getComputedStyle(img).visibility === 'hidden',
        turn: at < 0 ? null : parseFloat(tf.slice(at + 8)),
        switchOn: b ? b.getAttribute('aria-pressed') : null,
        style: document.documentElement.getAttribute('ytmd-cd'),
        page: document.querySelector('ytmusic-player').getAttribute('player-ui-state'),
      };
    });

  const s1 = await until(async () => { const s = await state(); return s.shown ? s : null; }, 10000);
  check('3D CD replaces the cover on the now-playing page, at least as big', s1 && s1.coverHidden && s1.size >= s1.cover, s1 ? `${s1.size}px over a ${s1.cover}px cover (${mode === 'simulated' ? 'simulated song' : 'real song'})` : 'not shown');
  // Waits for the large picture to finish loading (it can take a moment).
  const sharp = await until(() => ytm.evaluate(() => {
    const c = document.getElementById('ytmd-case');
    const r = c.getBoundingClientRect();
    const p = document.querySelector('ytmusic-player-page #main-panel').getBoundingClientRect();
    const img = c.querySelector('.front img');
    return {
      zoom: Number(c.style.zoom),
      scale: c.style.scale,
      off: Math.round(Math.hypot(r.x + r.width / 2 - (p.x + p.width / 2), r.y + r.height / 2 - (p.y + p.height / 2))),
      art: img.naturalWidth,
    };
  }).then((v) => (v.art ? v : null)), 10000) || { zoom: 0, scale: '', off: 99, art: 0 };
  check('The big CD is drawn at full size, with large art', sharp.zoom > 1 && !sharp.scale && sharp.art >= 500, `zoom ${sharp.zoom}, art ${sharp.art}px`);
  check('The big CD sits centred on the cover area', sharp.off <= 3, `${sharp.off}px off centre`);
  const clip = await ytm.evaluate(() => getComputedStyle(document.querySelector('ytmusic-player-page')).clipPath);
  check('The open now-playing page is cut to the panel outline', clip.startsWith('inset('), clip);
  await sleep(1500);
  const s2 = await state();
  check('It spins by itself', s1 && s2.turn - s1.turn > 8, s1 ? `${Math.round(s1.turn)}° → ${Math.round(s2.turn)}°` : '');

  const box = await ytm.evaluate(() => { const r = document.getElementById('ytmd-case').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await ytm.mouse.move(box.x, box.y);
  await ytm.mouse.down();
  await ytm.mouse.move(box.x + 120, box.y - 30, { steps: 12 });
  const s3 = await state();
  await ytm.mouse.up();
  check('Dragging turns it', s3.turn - s2.turn > 40, `${Math.round(s2.turn)}° → ${Math.round(s3.turn)}°`);
  await ytm.mouse.click(box.x, box.y);
  await sleep(1200);
  check('A plain click leaves the now-playing page open', (await state()).page === 'PLAYER_PAGE_OPEN');

  await ytm.click('#ytmd-page-cd-switch');
  const s4 = await until(async () => { const s = await state(); return !s.shown ? s : null; }, 5000);
  check('Switch to Cover shows the album cover', s4 && !s4.coverHidden && s4.switchOn === 'false');
  await sleep(800);
  check('The choice is remembered', JSON.parse(fs.readFileSync(path.join(profile, 'ytm-desktop.json'), 'utf8')).pageCd === false);
  await ytm.click('#ytmd-page-cd-switch');
  check('Switch back to CD shows the case again', Boolean(await until(async () => (await state()).shown, 5000)));

  await shell.click('#btn-settings');
  await shell.click('.cd-style[data-id="pearl"]');
  check('CD colour picker changes the CD style', await until(async () => (await state()).style === 'pearl', 5000));

  // CD animation dropdown: each style moves the case its own way.
  const pose = () =>
    ytm.evaluate(() => {
      const tf = document.querySelector('#ytmd-case .box').style.transform;
      const num = (name) => parseFloat((tf.match(new RegExp(`${name}\\((-?[\\d.]+)`)) || [])[1]);
      return { lift: -num('translateY'), y: num('rotateY'), x: num('rotateX') };
    });
  const watch = async (ms) => {
    const seen = [];
    for (let end = Date.now() + ms; Date.now() < end; ) {
      seen.push(await pose());
      await sleep(150);
    }
    const span = (k) => Math.max(...seen.map((p) => p[k])) - Math.min(...seen.map((p) => p[k]));
    return { y: span('y'), x: span('x'), lift: span('lift') };
  };
  const options = await shell.evaluate(() => [...document.querySelectorAll('#cd-motion option')].map((o) => o.value));
  check('The CD animation dropdown lists the animations', options.join(',') === 'spin,sway,float,flip,tumble,still', options.join(', '));
  await shell.selectOption('#cd-motion', 'float');
  await sleep(1500);
  const float = await watch(3000);
  check('Float: the CD rises and sinks', float.lift > 4, `moved ${float.lift.toFixed(1)}px up and down`);
  await shell.selectOption('#cd-motion', 'sway');
  await sleep(1500);
  const sway = await watch(3500);
  check('Sway: the CD rocks without turning all the way round', sway.y > 15 && sway.y < 90, `swung through ${Math.round(sway.y)}°`);
  await shell.selectOption('#cd-motion', 'still');
  await sleep(2000);
  const still = await watch(1500);
  check('Still: the CD stays put', still.y < 1 && still.x < 1 && still.lift < 0.5, JSON.stringify(still));
  await sleep(800);
  check('The CD animation choice is remembered', JSON.parse(fs.readFileSync(path.join(profile, 'ytm-desktop.json'), 'utf8')).cdMotion === 'still');
  await shell.screenshot({ path: path.join(__dirname, 'out', '19-cd-motion-setting.png') }).catch(() => {});
  await require('./screen-grab')(app, path.join(__dirname, 'out', '18-page-cd.png'));

  await app.close().catch(() => {});
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(2);
});
