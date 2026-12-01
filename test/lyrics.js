// Checks the synced lyrics in the Lyrics tab (looks lyrics up on LRCLIB).
// Run with:  node test/lyrics.js
const path = require('path'); const fs = require('fs');
const { _electron: electron } = require('playwright-core');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const until = async (fn, t) => { const end = Date.now() + t; for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() > end) return null; await sleep(300); } };
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  — ' + detail : '')); };
(async () => {
  const profile = path.join(__dirname, 'out', 'profile-lyrics');
  fs.rmSync(profile, { recursive: true, force: true });
  fs.mkdirSync(profile, { recursive: true });
  fs.writeFileSync(path.join(profile, 'ytm-desktop.json'), JSON.stringify({ glass: true, colors: { accent: '#c2185b', background: '#fbe8ee', text: '#3a1424' }, window: { x: 60, y: 40, width: 1300, height: 760 } }));
  const app = await electron.launch({ args: [path.join(__dirname, '..')], env: { ...process.env, YTM_TEST: '1', YTM_USER_DATA: profile } });
  await sleep(9000);
  const ytm = app.windows().find(p => !p.url().startsWith('file:'));
  require('./crash-watch')(app, ytm);
  await require('./pick-song')(ytm, until, sleep);
  for (let i = 0; i < 60; i++) { await sleep(1000); const ok = await ytm.evaluate(() => { const s = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button'); if (s && s.offsetParent) s.click(); return !document.querySelector('ytmusic-player .ad-showing') && document.querySelector('video').currentTime > 1; }); if (ok) break; }
  await ytm.evaluate(() => { const t = [...document.querySelectorAll('ytmusic-player-page tp-yt-paper-tab')].find(t => /lyrics/i.test(t.textContent)); t.click(); });
  const shown = await until(() => ytm.evaluate(() => { const s = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button'); if (s && s.offsetParent) s.click(); const l = document.getElementById('ytmd-lyrics'); return l && l.isConnected && l.querySelectorAll('.line').length; }), 120000);
  await ytm.evaluate(() => { document.querySelector('video').currentTime = 35; });
  await sleep(2000);
  check('Synced lyrics appear in the Lyrics tab', shown > 2, JSON.stringify(await ytm.evaluate(() => { const m = navigator.mediaSession.metadata; return m && [m.title, m.artist]; })) + ', ' + shown + ' lines');
  if (!shown) { await app.close().catch(() => {}); process.exit(1); }
  const now = () => ytm.evaluate(() => { const n = document.querySelector('#ytmd-lyrics .line.now'); const v = document.querySelector('video'); return { t: Math.round(v.currentTime), line: n && n.textContent, idx: n && n.dataset.index, y: n && Math.round(n.getBoundingClientRect().top) }; });
  const n1 = await now();
  await sleep(6000);
  const n2 = await now();
  check('The current line follows the song', n1.idx !== null && n2.idx !== null && Number(n2.idx) > Number(n1.idx), n1.t + 's line ' + n1.idx + ' -> ' + n2.t + 's line ' + n2.idx);
  check('The current line is kept near the middle', n2.y > 150 && n2.y < 560, 'at ' + n2.y + 'px');
  check('The current line uses the accent colour', await until(() => ytm.evaluate(() => (() => { const probe = document.createElement('i'); probe.style.color = 'var(--app-accent)'; document.body.append(probe); const accent = getComputedStyle(probe).color; probe.remove(); return getComputedStyle(document.querySelector('#ytmd-lyrics .line.now')).color === accent; })()), 3000));
  await require('./screen-grab')(app, path.join(__dirname, 'out', '16-lyrics.png'));
  const target = await ytm.evaluate(() => { const rows = document.querySelectorAll('#ytmd-lyrics .line'); const r = rows[Math.min(rows.length - 1, 25)]; return { time: Number(r.dataset.time), idx: r.dataset.index }; });
  await ytm.evaluate((i) => document.querySelectorAll('#ytmd-lyrics .line')[Number(i)].click(), target.idx);
  await sleep(1500);
  const n3 = await now();
  check('Clicking a line jumps the song there', Math.abs(n3.t - target.time) < 3 && n3.idx === target.idx, 'line ' + target.idx + ' at ' + Math.round(target.time) + 's, now ' + n3.t + 's');
  // Untimed lyrics: make the lookup answer with words but no timing, then move
  // to the next song so the lyrics are fetched again.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('lyrics:get');
    ipcMain.handle('lyrics:get', () => ({ synced: [], plain: 'First untimed line\nSecond untimed line\n\nThird after a gap', instrumental: false }));
  });
  // Every frame from here until the new lyrics show: is YouTube Music's own lyrics panel ever bare while Lyrics is chosen?
  await ytm.evaluate(() => {
    window.__bare = { frames: 0, bare: 0, on: true };
    const look = () => {
      if (!window.__bare.on) return;
      const chosen = document.querySelector('ytmusic-player-page tp-yt-paper-tab.iron-selected');
      const panel = document.querySelector('ytmusic-tab-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"]');
      if (chosen && /lyrics/i.test(chosen.textContent) && panel && panel.getClientRects().length) {
        window.__bare.frames++;
        if (!panel.hasAttribute('ytmd-synced')) window.__bare.bare++;
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await until(() => ytm.evaluate(() => { const n = document.querySelector('ytmusic-player-bar .next-button'); if (n) (n.querySelector('button') || n).click(); return Boolean(n); }), 30000);
  const plain = await until(() => ytm.evaluate(() => {
    const s = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button');
    if (s && s.offsetParent) s.click();
    const l = document.getElementById('ytmd-lyrics');
    if (!l || !l.isConnected || !l.classList.contains('plain')) return null;
    return { rows: [...l.querySelectorAll('.line')].map((r) => (r.classList.contains('gap') ? '(gap)' : r.textContent)), credit: l.querySelector('.credit').textContent, now: l.querySelectorAll('.line.now').length };
  }), 90000);
  check('Songs without timing get the same big lyrics view', Boolean(plain) && plain.rows.join('|') === 'First untimed line|Second untimed line|(gap)|Third after a gap' && plain.now === 0, plain ? `${plain.rows.join(' | ')} — ${plain.credit}` : 'not shown');
  const bare = await ytm.evaluate(() => { window.__bare.on = false; return window.__bare; });
  check('Changing song keeps the lyrics view up (no flash of the plain page lyrics)', bare.frames > 10 && bare.bare === 0, `${bare.bare} of ${bare.frames} frames bare`);
  // Untimed lyrics glide along with the song: later in the song, further down the words.
  const shiftAt = async (part) => {
    await ytm.evaluate((p) => { const v = document.querySelector('ytmusic-player video'); v.currentTime = v.duration * p; }, part);
    await sleep(1500);
    return ytm.evaluate(() => parseFloat(document.querySelector('#ytmd-lyrics .lines').style.getPropertyValue('--shift')));
  };
  const early = await shiftAt(0.15);
  const late = await shiftAt(0.85);
  check('Untimed lyrics scroll along with the song', Number.isFinite(early) && Number.isFinite(late) && early - late > 40, `${early}px early, ${late}px late`);
  await require('./screen-grab')(app, path.join(__dirname, 'out', '17-lyrics-untimed.png'));

  // YouTube Music reuses the Lyrics panel for Up next: the queue must show there.
  const tabs = 'ytmusic-player-page tp-yt-paper-tab';
  await ytm.evaluate((sel) => document.querySelector(sel).click(), tabs);
  const queue = await until(() => ytm.evaluate(() => {
    const items = [...document.querySelectorAll('ytmusic-player-page ytmusic-player-queue-item')].filter((i) => i.getBoundingClientRect().height > 0);
    return items.length;
  }), 10000);
  check('Up next shows the queue after leaving Lyrics', queue > 0, `${queue || 0} songs visible`);
  const glide = await ytm.evaluate(() => ({
    fade: Boolean(document.querySelector('ytmusic-player-page ytmusic-tab-renderer.ytmd-tab-in')),
    panel: getComputedStyle(document.querySelector('ytmusic-player-page #side-panel')).transitionProperty,
  }));
  check('Changing tab fades the new tab in and the panels glide', glide.fade && /flex-grow/.test(glide.panel), JSON.stringify(glide));

  // No lyrics anywhere: the Lyrics tab hands over to Up next by itself.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('lyrics:get');
    ipcMain.handle('lyrics:get', () => ({ synced: [], plain: '', instrumental: false }));
  });
  await ytm.evaluate(() => { const n = document.querySelector('ytmusic-player-bar .next-button'); (n.querySelector('button') || n).click(); });
  await sleep(4000);
  // Hide YouTube Music's own lyrics too, the moment they arrive.
  await ytm.evaluate(() => {
    const wipe = () => document.querySelectorAll('ytmusic-player-page ytmusic-description-shelf-renderer').forEach((d) => d.remove());
    wipe();
    window.__noLyrics = new MutationObserver(wipe);
    window.__noLyrics.observe(document.querySelector('ytmusic-player-page'), { childList: true, subtree: true });
  });
  await ytm.evaluate((sel) => [...document.querySelectorAll(sel)].find((t) => /lyrics/i.test(t.textContent)).click(), tabs);
  const opened = Date.now();
  const switched = await until(() => ytm.evaluate((sel) => document.querySelector(sel).classList.contains('iron-selected'), tabs), 15000);
  check('A Lyrics tab with no lyrics switches to Up next by itself', Boolean(switched), switched ? `after ${((Date.now() - opened) / 1000).toFixed(1)}s` : 'stayed on Lyrics');
  await ytm.evaluate(() => window.__noLyrics.disconnect());

  await app.close().catch(() => {});
  process.exit(failed ? 1 : 0);
})();
