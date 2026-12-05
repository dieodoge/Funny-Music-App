// Checks the synced lyrics in the Lyrics tab (looks lyrics up on LRCLIB).
// Run with:  node test/lyrics.js
const path = require('path');
const { sleep, until, report, startApp, waitForMusic } = require('./helpers');
const { check, finish } = report();
(async () => {
  const { app, ytm, shell } = await startApp('lyrics', { glass: true, colors: { accent: '#c2185b', background: '#fbe8ee', text: '#3a1424' }, window: { x: 60, y: 40, width: 1300, height: 760 } });
  await require('./pick-song')(ytm);
  await waitForMusic(ytm, 60000);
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
  // Karaoke (on by default): the sung line's words fill with the accent colour one after another.
  const fills = () => ytm.evaluate(() => {
    const row = document.querySelector('#ytmd-lyrics[karaoke] .line.now');
    if (!row) return null;
    const probe = document.createElement('i');
    probe.style.color = 'var(--app-accent)';
    document.body.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    const anims = document.getAnimations().filter((a) => a.effect && a.effect.pseudoElement === '::after' && row.contains(a.effect.target));
    const first = row.querySelector('.w');
    return { line: row.dataset.index, words: row.querySelectorAll('.w').length, done: anims.map((a) => Math.round((a.effect.getComputedTiming().progress || 0) * 100) / 100), accent: Boolean(first) && getComputedStyle(first, '::after').color === accent };
  });
  const karaokeDefault = await shell.evaluate(() => document.getElementById('toggle-karaoke').checked);
  const filling = await until(async () => { const f = await fills(); return f && f.words > 1 && f.done.length === f.words && f.done.some((p) => p > 0) && f.done.some((p) => p < 1) ? f : null; }, 10000, 120);
  check('Karaoke is on by default and the sung words fill one after another', karaokeDefault && Boolean(filling) && filling.accent, filling ? `line ${filling.line}: ${filling.done.join(' ')}` : 'no fill seen');
  await ytm.evaluate(() => document.querySelector('ytmusic-player video').pause());
  await sleep(400);
  const held1 = await fills();
  await sleep(800);
  const held2 = await fills();
  await ytm.evaluate(() => document.querySelector('ytmusic-player video').play());
  check('Pausing the song holds the word fills', Boolean(held1) && JSON.stringify(held1) === JSON.stringify(held2), JSON.stringify([held1 && held1.done, held2 && held2.done]));
  await shell.evaluate(() => window.ytmd.setOption('karaoke', false));
  check('With karaoke off the whole sung line lights up in the accent colour', await until(() => ytm.evaluate(() => (() => { const probe = document.createElement('i'); probe.style.color = 'var(--app-accent)'; document.body.append(probe); const accent = getComputedStyle(probe).color; probe.remove(); const host = document.getElementById('ytmd-lyrics'); return !host.hasAttribute('karaoke') && getComputedStyle(host.querySelector('.line.now')).color === accent; })()), 3000));
  await shell.evaluate(() => window.ytmd.setOption('karaoke', true));
  const tabColours = await ytm.evaluate(() => {
    const colour = (v) => { const probe = document.createElement('i'); probe.style.color = v; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; };
    const tabs = [...document.querySelectorAll('ytmusic-player-page tp-yt-paper-tab')];
    return { text: colour('var(--app-text)'), muted: colour('var(--app-muted)'), chosen: getComputedStyle(tabs.find((t) => t.classList.contains('iron-selected'))).color, others: [...new Set(tabs.filter((t) => !t.classList.contains('iron-selected')).map((t) => getComputedStyle(t).color))] };
  });
  check('The tab labels are in your text colours (readable on this light preset)', tabColours.chosen === tabColours.text && tabColours.others.every((c) => c === tabColours.muted), JSON.stringify(tabColours));
  await require('./screen-grab')(app, path.join(__dirname, 'out', '16-lyrics.png'));
  const target = await ytm.evaluate(() => { const rows = document.querySelectorAll('#ytmd-lyrics .line'); const r = rows[Math.min(rows.length - 1, 25)]; return { time: Number(r.dataset.time), idx: r.dataset.index }; });
  await ytm.evaluate((i) => document.querySelectorAll('#ytmd-lyrics .line')[Number(i)].click(), target.idx);
  await sleep(1500);
  const n3 = await now();
  check('Clicking a line jumps the song there', Math.abs(n3.t - target.time) < 3 && n3.idx === target.idx, 'line ' + target.idx + ' at ' + Math.round(target.time) + 's, now ' + n3.t + 's');
  // Signed in, one video can hold the song before too: its clock and length then run past the
  // song's (the seek bar's). Pretend that on the paused bar; a click must stay in this song.
  const joined = await ytm.evaluate(() => {
    const v = document.querySelector('ytmusic-player video');
    const bar = [...document.querySelectorAll('ytmusic-player-bar #progress-bar, ytmusic-miniplayer .ytMusicMiniPlayerProgressBar')].find((e) => e.getClientRects().length);
    const row = [...document.querySelectorAll('#ytmd-lyrics .line')].find((r) => Number(r.dataset.time) > 3);
    if (!bar || !row || v.currentTime < 30) return null;
    v.pause();
    const before = Math.floor(v.currentTime) - 5; // as if a song that long had played first
    // Both bars take these as properties (the classic one rewrites its attributes from them).
    const set = (max, value) => { bar.max = max; bar.value = value; };
    const was = [bar.max, bar.value];
    set(Math.ceil(v.duration) - before, 5);
    row.click();
    const result = { bar: bar.localName, before, line: Number(row.dataset.time), video: +v.currentTime.toFixed(2) };
    set(...was); // YouTube Music's newer bar keeps a length until the song changes
    v.currentTime = before + 5;
    v.play();
    return result;
  });
  check('A line click stays in this song when the video also holds the song before', Boolean(joined) && Math.abs(joined.video - (joined.before + joined.line)) < 1.5, JSON.stringify(joined));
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
  // Hide YouTube Music's own lyrics too, the moment they arrive (all but the test's stand-in below).
  await ytm.evaluate(() => {
    const wipe = () => document.querySelectorAll('ytmusic-player-page ytmusic-description-shelf-renderer:not([data-test])').forEach((d) => d.remove());
    wipe();
    window.__noLyrics = new MutationObserver(wipe);
    window.__noLyrics.observe(document.querySelector('ytmusic-player-page'), { childList: true, subtree: true });
  });
  await ytm.evaluate((sel) => [...document.querySelectorAll(sel)].find((t) => /lyrics/i.test(t.textContent)).click(), tabs);
  const opened = Date.now();
  const switched = await until(() => ytm.evaluate((sel) => document.querySelector(sel).classList.contains('iron-selected'), tabs), 15000);
  check('A Lyrics tab with no lyrics switches to Up next by itself', Boolean(switched), switched ? `after ${((Date.now() - opened) / 1000).toFixed(1)}s` : 'stayed on Lyrics');

  // YouTube Music's own lyrics can keep the song before's words (when the next song has none of
  // its own): they must never be shown for the next song. A stand-in in its panel plays that part.
  await app.evaluate(({ ipcMain }) => {
    globalThis.__asked = [];
    ipcMain.removeHandler('lyrics:get');
    ipcMain.handle('lyrics:get', (e, q) => {
      globalThis.__asked.push(q.title);
      return { synced: [], plain: '', instrumental: false };
    });
  });
  const standIn = (text) => ytm.evaluate((t) => {
    const panel = document.querySelector('ytmusic-player-page ytmusic-tab-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"]');
    if (!panel || !panel.getClientRects().length) return false;
    let shelf = panel.querySelector('ytmusic-description-shelf-renderer[data-test]');
    if (!shelf) {
      shelf = document.createElement('ytmusic-description-shelf-renderer'); // YouTube Music fills it in itself
      shelf.dataset.test = '';
      panel.append(shelf);
    }
    const words = shelf.querySelector('.description');
    if (!words) return false;
    if (words.textContent !== t) words.textContent = t;
    return true;
  }, text);
  const viewShows = () => ytm.evaluate(() => {
    const l = document.getElementById('ytmd-lyrics');
    const row = l && l.isConnected && !l.classList.contains('waiting') && l.classList.contains('plain') && l.querySelector('.line');
    return row ? row.textContent : null;
  });
  const OLD = 'Words of the song before';
  const NEW = 'Words of this song';
  await ytm.evaluate((sel) => [...document.querySelectorAll(sel)].find((t) => /lyrics/i.test(t.textContent)).click(), tabs);
  const firstSong = await ytm.evaluate(() => navigator.mediaSession.metadata.title);
  const ownShown = await until(async () => (await standIn(OLD)) && (await viewShows()) === OLD, 8000);
  check("YouTube Music's own lyrics are used when LRCLIB has none", Boolean(ownShown), firstSong);
  await sleep(1500);
  await ytm.evaluate(() => { const n = document.querySelector('ytmusic-player-bar .next-button'); (n.querySelector('button') || n).click(); });
  // Until the next song is looked up, and a moment after, YouTube Music keeps showing the old words.
  let staleShown = 0;
  let samples = 0;
  const lookedUp = await until(async () => {
    await ytm.evaluate(() => { const s = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button'); if (s && s.offsetParent) s.click(); });
    await standIn(OLD);
    const asked = await app.evaluate(() => globalThis.__asked.filter(Boolean));
    return asked.some((t) => t !== firstSong) && asked.slice(-1)[0];
  }, 90000);
  for (let k = 0; k < 6; k++) {
    await standIn(OLD);
    samples++;
    if ((await viewShows()) === OLD) staleShown++;
    await sleep(200);
  }
  check("The next song never shows the song before's YouTube Music lyrics", Boolean(lookedUp) && staleShown === 0, `${lookedUp || 'no lookup'}: shown in ${staleShown} of ${samples} looks`);
  const ownLater = await until(async () => (await standIn(NEW)) && (await viewShows()) === NEW, 3000);
  check('...but it does show its own when YouTube Music gets them', Boolean(ownLater));
  await ytm.evaluate(() => window.__noLyrics.disconnect());

  await app.close().catch(() => {});
  finish();
})();
