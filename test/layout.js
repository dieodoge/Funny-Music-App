// Checks that the main layout lines up: the sidebar's items inside its panel,
// nothing of the page showing between the panels and the player bar, the main
// panel beside the scrollbar, and the mini album art / 3D case as far from the
// panel's right edge as from its bottom.
// Run with:  node test/layout.js          (classic player bar, fresh profile)
//            node test/layout.js newbar   (the newer bar, reusing test/out/profile-newbar from newer-bar.js)
const { sleep, report, skipAdvert, startApp, waitForMusic } = require('./helpers');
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
  await ytm.evaluate(() => { window.scrollBy(0, 700); document.querySelector('ytmusic-app-layout > #content').scrollBy(0, 700); });
  await sleep(2500);
  const m = await ytm.evaluate(() => {
    const rect = (el) => el && el.getBoundingClientRect();
    const px = (v) => parseFloat(v);
    const side = getComputedStyle(document.querySelector('ytmusic-app'), '::before');
    const main = getComputedStyle(document.querySelector('ytmusic-app'), '::after');
    const content = document.querySelector('ytmusic-app-layout > #content');
    const scroller = content.scrollHeight > content.clientHeight && /auto|scroll/.test(getComputedStyle(content).overflowY) ? content : document.documentElement;
    const bar = rect(document.querySelector('ytmusic-player-bar:not([hidden]), ytmusic-miniplayer'));
    const icon = rect(document.querySelector('ytmusic-guide-entry-renderer yt-icon'));
    const burger = rect(document.querySelector('ytmusic-nav-bar #guide-button, ytmusic-nav-bar yt-icon-button'));
    const probe = document.createElement('i');
    probe.style.color = 'var(--app-base)';
    document.body.append(probe);
    const base = getComputedStyle(probe).color;
    probe.remove();
    return {
      newer: Boolean(document.querySelector('ytmusic-miniplayer')),
      sidePanel: [px(side.left), px(side.left) + px(side.width)],
      active: rect(document.querySelector('ytmusic-guide-entry-renderer[active] tp-yt-paper-item')),
      iconMiddle: icon.left + icon.width / 2,
      burgerMiddle: burger.left + burger.width / 2,
      panelRight: px(main.left) + px(main.width),
      panelBottom: innerHeight - px(main.bottom),
      scrollerRight: scroller.getBoundingClientRect().left + scroller.clientWidth,
      pageBottom: rect(document.querySelector('ytmusic-browse-response #contents')).bottom,
      barTop: bar.top,
      fill: getComputedStyle(document.querySelector('#player-bar-background')).boxShadow,
      base,
      mini: rect(document.querySelector('ytmusic-player[player-ui-state="MINIPLAYER"]')),
      case: rect(document.getElementById('ytmd-case')),
    };
  });
  check(newbar ? 'This start has the newer player bar' : 'This start has the classic player bar', m.newer === newbar, m.newer === newbar || !newbar ? '' : 'run test/newer-bar.js until it gets the newer bar');
  const [inL, inR] = [m.active.left - m.sidePanel[0], m.sidePanel[1] - m.active.right];
  check('The chosen sidebar item sits evenly inside the sidebar panel', inL >= 2 && Math.abs(inL - inR) <= 1, `${inL}px left, ${inR}px right`);
  check('The sidebar icons stay under the menu button', Math.abs(m.iconMiddle - m.burgerMiddle) <= 1, `${m.iconMiddle} / ${m.burgerMiddle}`);
  check(
    'Nothing of the page shows between the panels and the player bar',
    m.pageBottom > m.barTop && Math.round(m.barTop - m.panelBottom) === 8 && m.fill.startsWith(m.base) && /0px -8px 0px/.test(m.fill),
    `panel ends ${m.panelBottom}, bar starts ${m.barTop}, filled with ${m.fill}`,
  );
  check('The main panel ends beside the scrollbar', Math.abs(m.panelRight - m.scrollerRight) <= 1, `panel ${m.panelRight}, page area ${m.scrollerRight}`);
  const mini = { right: m.panelRight - m.mini.right, bottom: m.panelBottom - m.mini.bottom };
  check('The page\'s mini player is as far from the panel\'s right edge as from its bottom', Math.abs(mini.right - mini.bottom) <= 1, JSON.stringify(mini));
  // The visible case is 176 x 156 in the middle of its 200px box.
  const box = { right: m.panelRight - (m.case.right - 12), bottom: m.panelBottom - (m.case.bottom - 22) };
  check('The 3D case is as far from the panel\'s right edge as from its bottom', Math.abs(box.right - box.bottom) <= 2 && box.right > 8, JSON.stringify(box));
  await ytm.screenshot({ path: require('path').join(__dirname, 'out', `23-layout-${newbar ? 'newer' : 'classic'}.png`) });
  await app.close().catch(() => {});
  finish();
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
