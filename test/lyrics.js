// Checks the synced lyrics in the Lyrics tab (looks lyrics up on LRCLIB).
// Run with:  node test/lyrics.js
const path = require('path');
const { sleep, until, report, startApp, waitForMusic } = require('./helpers');
const { check, finish } = report();
(async () => {
  const { app, ytm, shell } = await startApp('lyrics', { glass: true, colors: { accent: '#c2185b', background: '#fbe8ee', text: '#3a1424' }, window: { x: 60, y: 40, width: 1300, height: 760 } });
  await require('./pick-song')(ytm, 'beach house wildflower depression cherry'); // (has timed lyrics)
  await waitForMusic(ytm, 60000);
  await ytm.evaluate(() => { const t = [...document.querySelectorAll('ytmusic-player-page tp-yt-paper-tab')].find(t => /lyrics/i.test(t.textContent)); t.click(); });
  const shown = await until(() => ytm.evaluate(() => { const s = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button'); if (s && s.offsetParent) s.click(); const l = document.getElementById('ytmd-lyrics'); return l && l.isConnected && l.querySelectorAll('.line').length; }), 120000);
  await ytm.evaluate(() => { document.querySelector('video').currentTime = 35; });
  await sleep(2000);
  check('Synced lyrics appear in the Lyrics tab', shown > 2, JSON.stringify(await ytm.evaluate(() => { const m = navigator.mediaSession.metadata; return m && [m.title, m.artist, document.querySelector('ytmusic-player .ad-showing') ? 'advert on: run it again' : 'no advert']; })) + ', ' + shown + ' lines');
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
  // Pause once a word has filled and at least half the line is still to come.
  await until(async () => { const f = await fills(); return f && f.done.includes(1) && f.words > 3 && f.done.filter((p) => p === 0).length >= f.words / 2; }, 30000, 60);
  await ytm.evaluate(() => document.querySelector('ytmusic-player video').pause());
  await sleep(400);
  const held1 = await fills();
  await sleep(800);
  const held2 = await fills();
  check('Pausing the song holds the word fills', Boolean(held1) && JSON.stringify(held1) === JSON.stringify(held2), JSON.stringify([held1 && held1.done, held2 && held2.done]));
  // Playing on: the filled words stay filled (watched every frame while that line lasts).
  const resumed = await ytm.evaluate(async () => {
    const row = document.querySelector('#ytmd-lyrics[karaoke] .line.now');
    const fillsOf = () => document.getAnimations().filter((a) => a.effect && a.effect.pseudoElement === '::after' && row.contains(a.effect.target));
    const filled = fillsOf().filter((a) => a.effect.getComputedTiming().progress === 1);
    document.querySelector('ytmusic-player video').play();
    let frames = 0;
    let dark = 0;
    const end = performance.now() + 700;
    while (performance.now() < end && row.classList.contains('now')) {
      await new Promise((r) => requestAnimationFrame(r));
      if (!row.classList.contains('now')) break; // the next line has begun
      frames++;
      if (filled.some((a) => a.effect.getComputedTiming().progress !== 1)) dark++;
    }
    return { filled: filled.length, frames, dark };
  });
  check('Playing on keeps the filled words filled', resumed.filled > 0 && resumed.frames > 5 && resumed.dark === 0, JSON.stringify(resumed));
  await shell.evaluate(() => window.ytmd.setOption('karaoke', false));
  check('With karaoke off the whole sung line lights up in the accent colour', await until(() => ytm.evaluate(() => (() => { const probe = document.createElement('i'); probe.style.color = 'var(--app-accent)'; document.body.append(probe); const accent = getComputedStyle(probe).color; probe.remove(); const host = document.getElementById('ytmd-lyrics'); return !host.hasAttribute('karaoke') && getComputedStyle(host.querySelector('.line.now')).color === accent; })()), 3000));
  await shell.evaluate(() => window.ytmd.setOption('karaoke', true));
  const tabColours = await ytm.evaluate(() => {
    const colour = (v) => { const probe = document.createElement('i'); probe.style.color = v; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; };
    const tabs = [...document.querySelectorAll('ytmusic-player-page tp-yt-paper-tab')];
    return { text: colour('var(--app-text)'), muted: colour('var(--app-muted)'), chosen: getComputedStyle(tabs.find((t) => t.classList.contains('iron-selected'))).color, others: [...new Set(tabs.filter((t) => !t.classList.contains('iron-selected')).map((t) => getComputedStyle(t).color))] };
  });
  check('The tab labels are in your text colours (readable on this light preset)', tabColours.chosen === tabColours.text && tabColours.others.every((c) => c === tabColours.muted), JSON.stringify(tabColours));
  await ytm.screenshot({ path: path.join(__dirname, 'out', '16-lyrics.png') }).catch(() => {});
  const target = await ytm.evaluate(() => { const rows = document.querySelectorAll('#ytmd-lyrics .line'); const r = rows[Math.min(rows.length - 1, 8)]; return { time: Number(r.dataset.time), idx: r.dataset.index }; });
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
  await ytm.screenshot({ path: path.join(__dirname, 'out', '17-lyrics-untimed.png') }).catch(() => {});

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
  // (YouTube Music greys the tab out for some songs without lyrics: on to one where it opens.)
  await until(async () => {
    await ytm.evaluate(() => { const n = document.querySelector('ytmusic-player-bar .next-button'); (n.querySelector('button') || n).click(); });
    await sleep(4000);
    return ytm.evaluate((sel) => [...document.querySelectorAll(sel)].some((t) => /lyrics/i.test(t.textContent) && !t.hasAttribute('disabled')), tabs);
  }, 60000);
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
  // Skips an advert, and opens Lyrics again if a song with no words switched it to Up next.
  const keepLyricsOpen = () => ytm.evaluate((sel) => {
    const s = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button');
    if (s && s.offsetParent) s.click();
    const t = [...document.querySelectorAll(sel)].find((e) => /lyrics/i.test(e.textContent));
    if (t && !t.classList.contains('iron-selected')) t.click();
  }, tabs);
  const OLD = 'Words of the song before';
  const NEW = 'Words of this song';
  await ytm.evaluate((sel) => [...document.querySelectorAll(sel)].find((t) => /lyrics/i.test(t.textContent)).click(), tabs);
  const firstSong = await ytm.evaluate(() => navigator.mediaSession.metadata.title);
  const ownShown = await until(async () => { await keepLyricsOpen(); return (await standIn(OLD)) && (await viewShows()) === OLD; }, 8000);
  check("YouTube Music's own lyrics are used when LRCLIB has none", Boolean(ownShown), firstSong);
  await sleep(1500);
  await ytm.evaluate(() => { const n = document.querySelector('ytmusic-player-bar .next-button'); (n.querySelector('button') || n).click(); });
  // Until the next song is looked up, and a moment after, YouTube Music keeps showing the old words.
  let staleShown = 0;
  let samples = 0;
  const lookedUp = await until(async () => {
    await keepLyricsOpen();
    await standIn(OLD);
    const asked = await app.evaluate(() => globalThis.__asked.filter(Boolean));
    return asked.some((t) => t !== firstSong) && asked.slice(-1)[0];
  }, 90000);
  for (let k = 0; k < 6; k++) {
    await keepLyricsOpen();
    await standIn(OLD);
    samples++;
    if ((await viewShows()) === OLD) staleShown++;
    await sleep(200);
  }
  check("The next song never shows the song before's YouTube Music lyrics", Boolean(lookedUp) && staleShown === 0, `${lookedUp || 'no lookup'}: shown in ${staleShown} of ${samples} looks`);
  const ownLater = await until(async () => { await keepLyricsOpen(); return (await standIn(NEW)) && (await viewShows()) === NEW; }, 4000);
  check('...but it does show its own when YouTube Music gets them', Boolean(ownLater));

  // Going back: YouTube Music keeps a song's words on screen through a next song that has none;
  // back on the first song they are its own again and must show.
  // Presses Next or Previous and waits until the new song is looked up; returns its title.
  const changeSong = async (button, words) => {
    const before = await app.evaluate(() => globalThis.__asked.length);
    await ytm.evaluate((b) => {
      if (b === 'previous') document.querySelector('ytmusic-player video').currentTime = 0; // else it restarts this song
      const n = document.querySelector(`ytmusic-player-bar .${b}-button`);
      (n.querySelector('button') || n).click();
    }, button);
    return until(async () => {
      await keepLyricsOpen();
      await standIn(words);
      const asked = await app.evaluate(() => globalThis.__asked);
      return asked.length > before && asked.slice(-1)[0];
    }, 90000);
  };
  const thirdSong = await changeSong('next', NEW);
  let shownOnThird = 0;
  for (let k = 0; k < 6; k++) {
    await keepLyricsOpen();
    await standIn(NEW);
    if ((await viewShows()) === NEW) shownOnThird++;
    await sleep(200);
  }
  const back = await changeSong('previous', NEW);
  const backShown = await until(async () => { await keepLyricsOpen(); return (await standIn(NEW)) && (await viewShows()) === NEW; }, 6000);
  check("Going back to a song shows its YouTube Music lyrics again", shownOnThird === 0 && back === lookedUp && Boolean(backShown), `${lookedUp} -> ${thirdSong} (shown there ${shownOnThird}x) -> back to ${back}`);
  await ytm.evaluate(() => window.__noLyrics.disconnect());

  // Karaoke on a line without spaces (Japanese): split into words, so the line wraps and every
  // word (with its fill on top) stays on one row.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('lyrics:get');
    ipcMain.handle('lyrics:get', (e, q) => {
      globalThis.__asked.push(q.title);
      return { synced: [{ time: 0, text: 'First line, with a comma' }, { time: 1, text: 'Second line' }, { time: 2, text: '夜空に光る星をずっと見ていたいと思った帰り道の途中で' }], plain: '', instrumental: false };
    });
  });
  await changeSong('next', '');
  const split = await until(() => ytm.evaluate(() => {
    const rows = [...document.querySelectorAll('#ytmd-lyrics .line')];
    const ja = rows.find((r) => r.textContent.startsWith('夜空'));
    const en = rows.find((r) => r.textContent.startsWith('First'));
    if (!ja || !en) return null;
    const words = [...ja.querySelectorAll('.w')];
    return {
      words: words.length,
      rows: new Set(words.map((w) => Math.round(w.getBoundingClientRect().top))).size,
      eachOnOneRow: words.every((w) => w.getClientRects().length === 1),
      en: [...en.querySelectorAll('.w')].map((w) => w.dataset.text).join('|'),
    };
  }), 20000);
  check('Karaoke splits lines without spaces into words, each on one row', Boolean(split) && split.words > 3 && split.rows > 1 && split.eachOnOneRow && split.en === 'First|line,|with|a|comma', JSON.stringify(split));

  // A gap in the singing: the dots pulse while it plays, hold still on pause, and the pulse
  // neither stops the lines rising in nor makes the dots rise in again when the gap ends.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('lyrics:get');
    ipcMain.handle('lyrics:get', (e, q) => {
      globalThis.__asked.push(q.title);
      return { synced: [{ time: 0, text: '' }, { time: 60, text: 'After the gap' }, { time: 70, text: 'The end' }], plain: '', instrumental: false };
    });
  });
  await ytm.evaluate(() => {
    window.__rises = new Map(); // row -> times it rose in
    document.addEventListener('animationstart', (e) => {
      if (e.animationName === 'ytmd-line-in') window.__rises.set(e.target, (window.__rises.get(e.target) || 0) + 1);
    }, true);
  });
  await changeSong('next', '');
  const dots = () => ytm.evaluate(async () => {
    const row = document.querySelector('#ytmd-lyrics .line.pause');
    if (!row) return null;
    let faintest = 1;
    const end = performance.now() + 2000; // longer than one pulse
    while (performance.now() < end) {
      await new Promise((r) => requestAnimationFrame(r));
      faintest = Math.min(faintest, Number(getComputedStyle(row).opacity));
    }
    return { now: row.classList.contains('now'), faintest: +faintest.toFixed(2), running: document.getAnimations().filter((a) => a.effect && a.effect.target === row && a.playState === 'running') /* (YouTube's own row.getAnimations() finds nothing) */.map((a) => a.animationName), rises: window.__rises.get(row) || 0 };
  });
  const pulsing = await until(async () => { await keepLyricsOpen(); const d = await dots(); return d && d.now && d.running.includes('ytmd-breathe') && d; }, 30000);
  check('The dots pulse during a gap in the singing', Boolean(pulsing) && pulsing.faintest < 0.55, JSON.stringify(pulsing));
  await ytm.evaluate(() => document.querySelector('ytmusic-player video').pause());
  await sleep(1000);
  const still = await dots();
  check('Pausing the song stops the pulse', Boolean(still) && still.now && still.faintest === 1 && !still.running.length, JSON.stringify(still));
  await ytm.evaluate(() => { const v = document.querySelector('ytmusic-player video'); v.currentTime = 62; v.play(); });
  await until(() => ytm.evaluate(() => /After/.test(document.querySelector('#ytmd-lyrics .line.now').textContent)), 10000);
  const after = await dots();
  check('After the gap the dots stop pulsing and do not rise in again', Boolean(after) && !after.now && !after.running.length && after.rises === 1, JSON.stringify(after));

  await app.close().catch(() => {});
  finish();
})();
