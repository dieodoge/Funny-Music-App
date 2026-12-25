// Checks that the main layout lines up: the sidebar's items beside the main panel, the
// panel meeting the player bar with nothing of the page past it, the top bar's buttons
// clear of each other and of the window buttons, and the mini album art / 3D case as far
// from the panel's right edge as from its bottom.
// Run with:  node test/layout.js          (classic player bar, fresh profile)
//            node test/layout.js newbar   (the newer bar, reusing test/out/profile-newbar from newer-bar.js)
const { sleep, until, report, skipAdvert, startApp, waitForMusic } = require('./helpers');
const { check, finish } = report();
const newbar = process.argv[2] === 'newbar';
(async () => {
  const settings = { colors: { accent: '#f472b6', background: '#1b1218', text: '#fae8f1' }, window: { x: 30, y: 20, width: 1438, height: 853 }, case3d: true };
  const { app, ytm } = await startApp(newbar ? 'newbar' : 'layout', settings, { keep: newbar });
  await require('./pick-song')(ytm);
  await waitForMusic(ytm);
  // Home, with the player shrunk to the corner and the page scrolled.
  await ytm.evaluate(() => document.querySelector('ytmusic-guide-entry-renderer tp-yt-paper-item').click());
  await sleep(4000);
  await ytm.evaluate(skipAdvert);
  await ytm.evaluate(() => { document.querySelector('ytmusic-app-layout > #content').scrollBy(0, 700); });
  await sleep(2500);
  // The player glides to the corner (after an advert, or on a busy computer, a little later).
  let spot = '';
  await until(async () => {
    const was = spot;
    spot = await ytm.evaluate(() => { const r = (e) => { const b = e && e.getClientRects().length && e.getBoundingClientRect(); return b ? [b.x, b.y].map(Math.round) : ''; }; return [r(document.querySelector('ytmusic-player[player-ui-state="MINIPLAYER"]')), r(document.getElementById('ytmd-case'))].filter(String).join(' / '); });
    return spot.includes('/') && spot === was;
  }, 60000, 1000);
  const m = await ytm.evaluate(() => {
    const rect = (el) => el && el.getBoundingClientRect();
    const px = (v) => parseFloat(v);
    const main = getComputedStyle(document.querySelector('ytmusic-app'), '::after');
    const content = document.querySelector('ytmusic-app-layout > #content');
    const bar = rect(document.querySelector('ytmusic-player-bar:not([hidden]), ytmusic-miniplayer'));
    const icon = rect(document.querySelector('ytmusic-guide-entry-renderer yt-icon'));
    const burger = rect(document.querySelector('ytmusic-nav-bar #guide-button, ytmusic-nav-bar yt-icon-button'));
    return {
      newer: Boolean(document.querySelector('ytmusic-miniplayer')),
      panelLeft: px(main.left),
      active: rect(document.querySelector('ytmusic-guide-entry-renderer[active] tp-yt-paper-item')),
      iconMiddle: icon.left + icon.width / 2,
      burgerMiddle: burger.left + burger.width / 2,
      panelBottom: innerHeight - px(main.bottom),
      right: innerWidth - px(main.right),
      pageBottom: rect(content).bottom,
      barTop: bar.top,
      mini: rect(document.querySelector('ytmusic-player[player-ui-state="MINIPLAYER"]')),
      case: rect(document.getElementById('ytmd-case')),
    };
  });
  check(newbar ? 'This start has the newer player bar' : 'This start has the classic player bar', m.newer === newbar, m.newer === newbar || !newbar ? '' : 'run test/newer-bar.js until it gets the newer bar');
  const [inL, inR] = [m.active.left, m.panelLeft - m.active.right];
  check('The chosen sidebar item sits between the window\'s edge and the main panel', inL >= 0 && inR >= 0, `${inL}px left, ${inR}px right`);
  check('The sidebar icons stay under the menu button', Math.abs(m.iconMiddle - m.burgerMiddle) <= 1, `${m.iconMiddle} / ${m.burgerMiddle}`);
  check('The panel and the page end where the player bar starts', Math.abs(m.barTop - m.panelBottom) <= 1 && Math.abs(m.barTop - m.pageBottom) <= 1, `panel ${m.panelBottom}, page ${m.pageBottom}, bar ${m.barTop}`);
  const mini = { right: m.right - m.mini.right, bottom: m.panelBottom - m.mini.bottom };
  check('The page\'s mini player is as far from the panel\'s right edge as from its bottom', Math.abs(mini.right - mini.bottom) <= 1, JSON.stringify(mini));
  // The visible case is 176 x 156 in the middle of its 200px box.
  const box = { right: m.right - (m.case.right - 12), bottom: m.panelBottom - (m.case.bottom - 22) };
  check('The 3D case is as far from the panel\'s right edge as from its bottom', Math.abs(box.right - box.bottom) <= 2 && box.right > 8, JSON.stringify(box));
  // The top bar at the smallest window, on the home page and with a search typed in.
  const topBar = () => ytm.evaluate(() => {
    const r = (q) => document.querySelector('ytmusic-nav-bar ' + q).getBoundingClientRect();
    return { forward: r('#ytmd-forward').right, search: [r('.search-box').left, r('.search-box').right], right: Math.min(...[...document.querySelectorAll('ytmusic-nav-bar .right-content > *')].map((e) => e.getBoundingClientRect()).filter((b) => b.width).map((b) => b.left)), settings: r('#ytmd-settings').right, window: innerWidth };
  });
  const clear = (b) => b.forward < b.search[0] && b.search[1] - b.search[0] > 150 && b.search[1] <= b.right && b.settings <= b.window - 138;
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(940, 600));
  await sleep(1200);
  const home = await topBar();
  await ytm.evaluate(() => document.querySelector('ytmusic-app').dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: { searchEndpoint: { query: 'a rather long search that fills the box' } } } })));
  await sleep(4000);
  const search = await topBar();
  check('In the smallest window the top bar\'s parts and the window buttons stay clear of each other', clear(home) && clear(search), JSON.stringify([home, search]));
  await ytm.screenshot({ path: require('path').join(__dirname, 'out', `23-layout-${newbar ? 'newer' : 'classic'}.png`) });
  await app.close().catch(() => {});
  finish();
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
