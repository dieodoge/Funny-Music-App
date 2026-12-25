// Runs inside the YouTube Music page (in its own JavaScript world). It adds the
// app's extras on top of the page: the buttons in the top bar, the "View full album" button, the spinning
// mini disc and the 3D CD case, the CD on the now-playing page, the spectrum
// seek bar and the synced lyrics. Each part is described in its own section.

const { ipcRenderer } = require('electron');

// The music player's own video element (the page can hold other, unrelated ones).
const playerVideo = () => document.querySelector('ytmusic-player video') || document.querySelector('video');

// The time within the song, and its length. When one song runs on into the next,
// YouTube Music can keep playing both in the same video, whose clock then carries on
// from the song before (so a lyric's time would land in that song) and whose length
// is no longer the song's. The seek bar always counts within the song, in whole
// seconds, so then the song starts where the video's clock is that far ahead of it.
// (offset: kept between calls so the time stays smooth, not whole seconds.)
const clock = { offset: 0 };
function songClock(media) {
  const bar = [...document.querySelectorAll('ytmusic-player-bar #progress-bar, ytmusic-miniplayer .ytMusicMiniPlayerProgressBar')].find((e) => e.getClientRects().length);
  const value = bar ? Number(bar.localName === 'input' ? bar.value : bar.getAttribute('value')) : NaN;
  const max = bar ? Number(bar.localName === 'input' ? bar.max : bar.getAttribute('aria-valuemax')) : NaN;
  // Not loaded yet (NaN), or holding just this song (a bar lagging after a seek is ignored).
  if (Number.isNaN(media.duration) || !Number.isFinite(value) || !(max > 0) || Math.abs(media.duration - max) <= 2) {
    clock.offset = 0;
    return { time: media.currentTime, duration: Number.isFinite(media.duration) ? media.duration : 0, offset: 0 };
  }
  const gap = media.currentTime - value; // 0 to 1 s more than the song's start
  if (Math.abs(gap - clock.offset - 0.5) > 2.5) clock.offset = Math.max(0, gap - 0.5);
  return { time: Math.max(0, media.currentTime - clock.offset), duration: max, offset: clock.offset };
}

// Runs a check, ignoring the errors of a page that is in the middle of changing
// (the next run picks it up again).
function safely(fn) {
  try {
    fn();
  } catch {
    /* the page is mid-update */
  }
}

// The CD and the spectrum are drawn at most about 60 times a second, however fast
// the screen is, and both in the same frame (every callback of a frame gets its time).
let drawnAt = 0;
function skipFrame(now) {
  if (now !== drawnAt && now - drawnAt < 12) return true;
  drawnAt = now;
  return false;
}

// YouTube Music has two player bar designs and tries the newer one out on some
// starts: the classic ytmusic-player-bar, and ytmusic-miniplayer. Each part the
// app uses is looked up in both.
const BAR = 'ytmusic-player-bar, ytmusic-miniplayer';
const BAR_TITLE = 'ytmusic-player-bar .title, ytmusic-miniplayer .ytmusicTrackInfoTitle';
const BAR_BYLINE = 'ytmusic-player-bar .byline, ytmusic-miniplayer .ytmusicTrackInfoByline';

const BUTTON_ID = 'ytmd-album-button';
const SVG_NS = 'http://www.w3.org/2000/svg';

function albumLink() {
  const links = document.querySelectorAll('ytmusic-player-bar .byline a[href]');
  for (const link of links) {
    const href = link.getAttribute('href') || '';
    // Album pages are "browse/MPRE..." ; artists are "channel/...".
    if (/browse\/MPRE/.test(href)) return link;
  }
  // The newer bar reads "Artist • Album • Year" with links that have no
  // address: the album is the link right after the first dot.
  const item = document.querySelector('ytmusic-miniplayer .ytmusicTrackInfoBylineItem');
  for (const link of item ? item.querySelectorAll('a') : []) {
    const before = document.createRange();
    before.setStart(item, 0);
    before.setEndBefore(link);
    if ((before.toString().match(/•/g) || []).length === 1) return link;
  }
  return null;
}

// Music videos have no album link, but when one was started from an album the
// page address names that album's playlist ("list=OLAK5uy_..."). Remember it so
// the button can still open the album after browsing elsewhere.
let albumListId = '';
function rememberAlbumList() {
  if (location.pathname !== '/watch') return;
  const list = new URL(location.href).searchParams.get('list') || '';
  albumListId = /^OLAK5uy_[\w-]+$/.test(list) ? list : '';
}

// What the album button opens: the album link, else the remembered album playlist.
function albumTarget() {
  const link = albumLink();
  if (link) return { name: link.textContent.trim(), open: () => link.click() };
  if (!albumListId || !hasTrack()) return null;
  const id = albumListId;
  return {
    name: '',
    // The page's own navigation, so the music keeps playing.
    open: () =>
      document.querySelector('ytmusic-app').dispatchEvent(
        new CustomEvent('yt-navigate', {
          bubbles: true,
          composed: true,
          detail: { endpoint: { browseEndpoint: { browseId: `VL${id}` } } },
        }),
      ),
  };
}

function hasTrack() {
  const title = document.querySelector(BAR_TITLE);
  return Boolean(title && title.textContent.trim());
}

function buildButton() {
  const button = document.createElement('button');
  button.id = BUTTON_ID;
  button.type = 'button';
  button.textContent = 'Album';
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    const target = albumTarget();
    if (target) target.open();
  });
  return button;
}

function sync() {
  const bar = document.querySelector(BAR);
  if (!bar) return;
  // At some widths the page keeps two copies of the title block and hides one;
  // the button goes right after whichever one is showing.
  // (At those widths there can even be two player bars, so search them all.)
  const blocks = [...document.querySelectorAll('ytmusic-player-bar .content-info-wrapper, ytmusic-miniplayer .ytmusicTrackInfoContentInfoWrapper')];
  const info = blocks.find((block) => block.getBoundingClientRect().width > 0) || blocks[0];
  if (!info) return;

  let button = document.getElementById(BUTTON_ID);
  if (!button) button = buildButton();
  if (info.nextElementSibling !== button) info.after(button);

  rememberAlbumList();
  const target = albumTarget();
  const disabled = !target;
  if (button.disabled !== disabled) button.disabled = disabled;
  const tip = target
    ? target.name
      ? `View full album: ${target.name}`
      : 'View full album'
    : hasTrack()
      ? 'This track has no album page'
      : 'Play something to see its album';
  if (button.title !== tip) {
    button.title = tip;
    button.setAttribute('aria-label', tip);
  }
}

// ---------- the app's buttons in the page's top bar ----------
//
// The page fills the whole window, so its own top bar is the window's title bar
// too: Back and Forward sit beside the logo, the settings button beside the window
// buttons that Windows draws. Once they are in place the app is told (bar:ready).

const barState = { canGoBack: false, canGoForward: false, drawer: false, update: '' };
ipcRenderer.on('ytmd-bar', (_event, state) => {
  Object.assign(barState, state);
  safely(syncBar);
});

function barButton(id, label, channel, path) {
  const button = document.createElement('button');
  button.id = id;
  button.type = 'button';
  button.className = 'ytmd-bar-button';
  button.title = label;
  button.setAttribute('aria-label', label);
  if (path) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const line = document.createElementNS(SVG_NS, 'path');
    line.setAttribute('d', path);
    svg.append(line);
    button.append(svg);
  } else {
    button.textContent = label;
  }
  button.addEventListener('click', () => ipcRenderer.send(channel));
  return button;
}

let barButtons = null;
function syncBar() {
  const left = document.querySelector('ytmusic-nav-bar .left-content');
  const right = document.querySelector('ytmusic-nav-bar .right-content');
  if (!left || !right) return;
  if (!barButtons) {
    barButtons = {
      back: barButton('ytmd-back', 'Back', 'nav:back', 'M14.5 6l-6 6 6 6'),
      forward: barButton('ytmd-forward', 'Forward', 'nav:forward', 'M9.5 6l6 6-6 6'),
      update: barButton('ytmd-update', 'Restart to update', 'update:install'),
      settings: barButton('ytmd-settings', 'Settings', 'drawer:toggle', 'M4 8h9M19 8h1M4 16h1M11 16h9M16 5.5v5M8 13.5v5'),
    };
  }
  const { back, forward, update, settings } = barButtons;
  if (forward.parentElement !== left) left.append(back, forward);
  if (settings.parentElement !== right) {
    right.append(update, settings);
    ipcRenderer.send('bar:ready');
  }
  back.disabled = !barState.canGoBack;
  forward.disabled = !barState.canGoForward;
  settings.setAttribute('aria-expanded', String(barState.drawer));
  update.hidden = !barState.update;
  update.title = `Version ${barState.update} is ready. It also installs by itself when you close the app.`;
  document.documentElement.toggleAttribute('ytmd-drawer', barState.drawer);
}

// ---------- small visual helpers used by the stylesheet ----------

// Marks the page while music is actually playing (the mini album disc spins then).
function markPlaying() {
  const media = playerVideo();
  document.documentElement.toggleAttribute('ytmd-playing', Boolean(media && !media.paused && !media.ended));
}

// Tells the app what is playing, for the taskbar buttons, the sleep timer and the
// Discord status (see main.js). Sent only when that changes, or the song was moved.
let reported = { key: '', startedAt: 0 };
function reportPlayer() {
  const media = playerVideo();
  const track = currentTrack(); // null during adverts
  const playing = Boolean(media && !media.paused && !media.ended);
  const art = track ? currentArt() : '';
  const startedAt = track && playing ? Date.now() - songClock(media).time * 1000 : 0;
  const key = JSON.stringify([playing, track, art]);
  if (key === reported.key && Math.abs(startedAt - reported.startedAt) < 2000) return;
  reported = { key, startedAt };
  ipcRenderer.send('player:state', { playing, track: track && { ...track, art, startedAt } });
}

// The current track's artwork. Depending on the track and the window size the
// page keeps it in different places, so several are tried; any that failed to
// load is skipped next time.
const brokenArt = new Set();
function currentArt() {
  const found = [];
  const add = (url) => {
    if (typeof url === 'string' && /^https:/.test(url) && !brokenArt.has(url)) found.push(url);
  };
  const big = document.querySelector('ytmusic-player #song-image img');
  add(big && big.src);
  try {
    const art = (navigator.mediaSession.metadata && navigator.mediaSession.metadata.artwork) || [];
    for (const item of [...art].reverse()) add(item.src); // largest is listed last
  } catch {
    /* no media info yet */
  }
  const small = document.querySelector('ytmusic-player-bar .thumbnail-image-wrapper img, ytmusic-player-bar img.image, ytmusic-miniplayer img.ytmusicTrackInfoThumbnail');
  add(small && small.src && small.src.replace(/=w\d+-h\d+/, '=w544-h544'));
  add(small && small.src);
  const queue = document.querySelector('ytmusic-player-queue-item[selected] img');
  add(queue && queue.src);
  return found[0] || '';
}

// When the player is in video mode but no picture arrives, show the album art.
let noPictureSince = 0;
function checkVideoPicture() {
  const player = document.querySelector('ytmusic-player');
  if (!player) return;
  const media = player.querySelector('video');
  const advert = player.querySelector('.html5-video-player.ad-showing');
  const missing = videoAreaShown() && !advert && media && media.videoWidth === 0;
  if (!missing) {
    noPictureSince = 0;
    if (player.hasAttribute('ytmd-no-video')) player.removeAttribute('ytmd-no-video');
    return;
  }
  if (!noPictureSince) noPictureSince = Date.now();
  // Give a real video a few seconds to start before deciding there is none.
  if (Date.now() - noPictureSince < 3000) return;
  const src = currentArt();
  if (!src) return;
  player.style.setProperty('--ytmd-art', `url("${src.replace(/["\\\n]/g, '')}")`);
  if (!player.hasAttribute('ytmd-no-video')) player.setAttribute('ytmd-no-video', '');
}

// Marks the page while an advert is playing, so the mini picture stays a plain
// rectangle for adverts instead of being cropped into a disc.
function advertShowing() {
  const bar = document.querySelector('ytmusic-player-bar');
  const badge = bar && bar.querySelector('.badge-style-type-ad-stark');
  return Boolean(
    document.querySelector('ytmusic-player .html5-video-player.ad-showing') ||
      (badge && badge.getClientRects().length),
  );
}

// ---------- 3D CD case (optional, replaces the flat spinning disc) ----------

const CASE_SPIN = 26; // degrees per second while music plays
const spin = { el: null, box: null, y: -28, x: 10, speed: CASE_SPIN, dragging: false, moved: 0, last: 0, frame: 0, clock: 0, lift: 0, roll: 0, turn: '', restY: -24, restX: 10 };

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function buildCase() {
  const host = el('div');
  host.id = 'ytmd-case';
  host.title = 'Drag to turn - click to open the player';
  // The parts that move every frame live in a shadow root. YouTube Music's own style
  // rules react to every style change they can see (11 to 20 ms each with a song
  // loaded), and they cannot see in there. The faces are slotted into the turning box.
  const box = el('div');
  box.setAttribute('part', 'box');
  box.append(el('slot'));
  const shadow = el('div');
  shadow.setAttribute('part', 'shadow');
  host.attachShadow({ mode: 'open' }).append(shadow, box);

  const front = el('div', 'face front');
  front.append(el('div', 'hinge'), el('img'));
  const back = el('div', 'face back');
  back.append(el('img'), el('b'), el('span'));
  for (const img of [front.querySelector('img'), back.querySelector('img')]) {
    img.alt = '';
    img.draggable = false;
    // If this picture cannot be loaded, remember it so the next source is used.
    img.addEventListener('error', () => {
      if (img.src) brokenArt.add(img.src);
    });
  }
  host.append(front, back);
  for (const side of ['left', 'right', 'top', 'bottom']) host.append(el('div', `face side ${side}`));

  host.addEventListener('pointerdown', (event) => {
    spin.dragging = true;
    spin.moved = 0;
    host.classList.add('dragging');
    host.setPointerCapture(event.pointerId);
    event.preventDefault();
    wakeCase();
  });
  host.addEventListener('pointermove', (event) => {
    if (!spin.dragging) return;
    spin.moved += Math.abs(event.movementX) + Math.abs(event.movementY);
    spin.y += event.movementX * 0.7;
    spin.x = Math.max(-65, Math.min(65, spin.x - event.movementY * 0.5));
    // A flick keeps the case turning for a moment after letting go.
    spin.speed = Math.max(-720, Math.min(720, event.movementX * 40));
  });
  const release = () => {
    if (!spin.dragging) return;
    spin.dragging = false;
    // Still: it stays the way it was turned.
    spin.restY = spin.y;
    spin.restX = spin.x;
    host.classList.remove('dragging');
    if (spin.moved < 5 && !host.classList.contains('on-page')) {
      // A plain click (no drag) opens the full player, like the normal mini picture.
      spin.speed = CASE_SPIN;
      // (In the newer bar a click on its picture does it.)
      const toggle = document.querySelector('ytmusic-player-bar .toggle-player-page-button, ytmusic-miniplayer .ytmusicTrackInfoThumbnail');
      if (toggle) (toggle.querySelector('button') || toggle).click();
    }
  };
  host.addEventListener('pointerup', release);
  host.addEventListener('pointercancel', release);

  spin.el = host;
  spin.box = box;
  spin.shadow = shadow;
  return host;
}

// The CD animation setting. Spin is the original free turn (a flick keeps it
// turning); the others say where the case should be at a moment of the
// animation's own clock (angles in degrees, lift in pixels, roll in degrees)
// and the case eases there, so switching style, letting go after a drag or
// pausing all blend smoothly.
const CASE_MOTIONS = {
  sway: (t) => ({ y: 34 * Math.sin(t * 0.9), x: 10 + 4 * Math.sin(t * 0.6) }),
  float: (t) => ({ y: -16 + 12 * Math.sin(t * 0.45), x: 8 + 7 * Math.sin(t * 0.7), lift: 9 * Math.sin(t * 1.3), roll: 3 * Math.sin(t * 0.55) }),
  flip: (t) => {
    // Hold the cover (or the back) for a few seconds, then turn over.
    const cycle = 7;
    const n = Math.floor(t / cycle);
    const f = Math.min(1, Math.max(0, (t - n * cycle - (cycle - 1.4)) / 1.4));
    return { y: -20 + 180 * (n + f * f * (3 - 2 * f)), x: 10 };
  },
  tumble: (t) => ({ y: t * 22, x: 10 + 24 * Math.sin(t * 0.5), roll: 8 * Math.sin(t * 0.37) }),
  // Where it was left after a drag (a gentle three-quarter view to begin with).
  still: () => ({ y: spin.restY, x: spin.restX }),
};

// Starts the turning (it stops by itself once the case is at rest).
function wakeCase() {
  if (spin.frame || !spin.el || spin.el.hidden) return;
  spin.last = 0;
  spin.frame = requestAnimationFrame(turnCase);
}

function turnCase(now) {
  spin.frame = 0;
  if (!spin.el || spin.el.hidden) return;
  if (skipFrame(now)) {
    spin.frame = requestAnimationFrame(turnCase);
    return;
  }
  const dt = Math.min(0.1, (now - (spin.last || now)) / 1000);
  spin.last = now;
  const playing = document.documentElement.hasAttribute('ytmd-playing');
  // Paused: it glides to a stop where it is.
  if (playing) spin.clock += dt;
  const motion = CASE_MOTIONS[options.cdMotion];
  if (spin.dragging) {
    /* the pointer handlers turn it */
  } else if (!motion) {
    const target = playing ? CASE_SPIN : 0;
    // Ease from a flick (or a stop) back to the steady turning speed.
    spin.speed += (target - spin.speed) * Math.min(1, dt * 2.2);
    spin.y += spin.speed * dt;
    spin.x += (10 - spin.x) * Math.min(1, dt * 1.5);
    spin.lift += (0 - spin.lift) * Math.min(1, dt * 3);
    spin.roll += (0 - spin.roll) * Math.min(1, dt * 3);
  } else {
    const aim = motion(spin.clock);
    // A whole turn more or less looks the same: head for the nearest one.
    const y = aim.y + Math.round((spin.y - aim.y) / 360) * 360;
    const k = Math.min(1, dt * 4);
    spin.y += (y - spin.y) * k;
    spin.x += (aim.x - spin.x) * k;
    spin.lift += ((aim.lift || 0) - spin.lift) * k;
    spin.roll += ((aim.roll || 0) - spin.roll) * k;
  }
  const turn = `translateY(${(-spin.lift).toFixed(2)}px) rotateX(${spin.x.toFixed(2)}deg) rotateY(${spin.y.toFixed(2)}deg) rotateZ(${spin.roll.toFixed(2)}deg)`;
  const resting = dt > 0 && turn === spin.turn; // (the first frame after waking has moved nothing yet)
  if (resting && !playing) spin.speed = 0; // else every regular check nudges it on a little
  if (!resting) {
    spin.turn = turn;
    spin.box.style.transform = turn;
    // The shadow shrinks and fades a little as the case rises.
    spin.shadow.style.transform = `scale(${(1 - spin.lift / 45).toFixed(3)})`;
    spin.shadow.style.opacity = (1 - spin.lift / 30).toFixed(3);
  }
  const following = now < (spin.followUntil || 0);
  if (!resting || spin.dragging || following || (playing && options.cdMotion !== 'still')) spin.frame = requestAnimationFrame(turnCase);
  // Briefly after a layout change the panels are still gliding: keep up with them.
  if (following) {
    safely(() => {
      syncCase();
      syncPageCd();
    });
  }
}

function videoAreaShown() {
  const area = document.querySelector('ytmusic-player #song-video');
  return Boolean(area && area.getClientRects().length);
}

// Adverts and music videos keep the mini picture a plain rectangle (a wide video
// cropped into a circle becomes a squashed oval).
function markAdvertOrVideo() {
  document.documentElement.toggleAttribute('ytmd-ad', advertShowing() || videoAreaShown());
}

// The 3D case is wanted (switched on, on the now-playing page, or still showing).
const caseWanted = () => options.case3d || document.documentElement.hasAttribute('ytmd-page-cd') || Boolean(spin.el && !spin.el.hidden);

// Settings sent by the app (see main.js): the 3D case, CD colour and animation, CD / Cover,
// the spectrum seek bar and karaoke lyrics.
const options = { case3d: false, cdStyle: 'smoke', cdMotion: 'spin', pageCd: true, seekViz: false, karaoke: true };
ipcRenderer.on('ytmd-options', (_event, next) => {
  const karaokeWas = options.karaoke;
  Object.assign(options, next || {});
  if (options.karaoke !== karaokeWas && lyricState.frame) {
    // Redo the line being sung with or without its word fills.
    clearTimeout(lyricState.frame);
    lyricState.current = -2;
    tickLyrics();
  }
  document.documentElement.setAttribute('ytmd-cd', String(options.cdStyle || 'smoke'));
  syncPageCd();
  syncViz();
});

// ---------- CD on the now-playing page ----------
//
// For songs, the big album picture on the now-playing page becomes a spinning
// CD (styled by the CD colour setting). A small switch on top of it flips
// between the CD and the plain album cover, and the choice is remembered.

const PAGE_CD_ID = 'ytmd-page-cd-switch';

function buildPageCdSwitch() {
  const button = document.createElement('button');
  button.id = PAGE_CD_ID;
  button.type = 'button';
  const cd = document.createElement('span');
  cd.textContent = 'CD';
  const cover = document.createElement('span');
  cover.textContent = 'Cover';
  button.append(cd, cover);
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    options.pageCd = !options.pageCd;
    syncPageCd();
    ipcRenderer.send('settings:set', 'pageCd', options.pageCd);
  });
  return button;
}

// The CD / Cover and Song / Video switches show for a couple of seconds, then
// fade (html[ytmd-controls-idle]); moving the mouse over the picture brings them back.
let switchTimer = 0;
let pageWasOpen = false;
function wakeSwitches() {
  const root = document.documentElement;
  root.removeAttribute('ytmd-controls-idle');
  clearTimeout(switchTimer);
  switchTimer = setTimeout(() => root.setAttribute('ytmd-controls-idle', ''), 2200);
}

document.addEventListener(
  'pointermove',
  (event) => {
    if (!pageWasOpen) return;
    const area = document.querySelector('ytmusic-player-page #main-panel');
    const r = area && area.getBoundingClientRect();
    if (r && event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom) {
      wakeSwitches();
    }
  },
  { passive: true },
);

function syncPageCd() {
  const root = document.documentElement;
  const player = document.querySelector('ytmusic-player');
  const pageOpen = Boolean(player && player.getAttribute('player-ui-state') === 'PLAYER_PAGE_OPEN');
  if (pageOpen !== pageWasOpen) {
    pageWasOpen = pageOpen;
    if (pageOpen) wakeSwitches(); // shown each time the page opens, then they fade
  }
  const image = pageOpen && player.querySelector('#song-image');
  const song = Boolean(image && image.getClientRects().length && !videoAreaShown() && !advertShowing());
  root.toggleAttribute('ytmd-page-cd', song && Boolean(options.pageCd));

  let button = document.getElementById(PAGE_CD_ID);
  if (!song) {
    if (button) button.remove();
    return;
  }
  if (!button) {
    button = buildPageCdSwitch();
    wakeSwitches();
  }
  // Lives beside the 3D case (above it), pinned to the cover's top-left corner.
  if (button.parentElement !== document.body) document.body.append(button);
  const box = options.pageCd && spin.pageBox;
  const spot = image.getBoundingClientRect();
  const x = box ? box.cx - 88 * box.scale + 10 : spot.left + 12;
  const y = box ? box.cy - 78 * box.scale + 10 : spot.top + 12;
  const left = `${Math.round(x)}px`;
  const top = `${Math.round(y)}px`;
  if (button.style.left !== left) button.style.left = left;
  if (button.style.top !== top) button.style.top = top;
  const label = options.pageCd ? 'Show the album cover' : 'Show the CD';
  if (button.title !== label) {
    button.title = label;
    button.setAttribute('aria-label', label);
  }
  button.setAttribute('aria-pressed', String(Boolean(options.pageCd)));
}

function syncCase() {
  const root = document.documentElement;
  const player = document.querySelector('ytmusic-player');
  const layout = document.querySelector('ytmusic-app-layout');
  const state = (layout && layout.getAttribute('player-ui-state')) || '';
  const advert = advertShowing();

  // The case stays up whenever something is loaded in the player and the full
  // now-playing page is not open, whatever YouTube Music does with its own
  // small player in the meantime (page changes, videos, adverts, closing it).
  const corner = options.case3d && hasTrack() && !/PLAYER_PAGE_OPEN|FULLSCREEN|INACTIVE/.test(state);
  // On the now-playing page the case replaces the album cover (CD / Cover switch).
  const onPage = state === 'PLAYER_PAGE_OPEN' && root.hasAttribute('ytmd-page-cd');
  const wanted = corner || onPage;

  if (!wanted) {
    if (spin.el && !spin.el.hidden) spin.el.hidden = true;
    root.removeAttribute('ytmd-case-on');
    return;
  }

  const host = spin.el || buildCase();
  if (!host.isConnected) document.body.append(host);

  // During an advert the case keeps showing the song's own artwork and title.
  if (!advert) {
    // Album pictures can be asked for at any size: a large one keeps the big case sharp.
    const src = currentArt();
    const large = src.replace(/=w\d+-h\d+/, '=w1200-h1200');
    const pick = brokenArt.has(large) ? src : large;
    for (const img of host.querySelectorAll('img')) {
      if (pick && img.src !== pick) img.src = pick;
    }
    const title = document.querySelector(BAR_TITLE);
    const byline = document.querySelector(BAR_BYLINE);
    const titleText = title ? title.textContent.trim() : '';
    const bylineText = byline ? byline.textContent.trim() : '';
    const b = host.querySelector('.back b');
    const span = host.querySelector('.back span');
    if (titleText && b.textContent !== titleText) b.textContent = titleText;
    if (bylineText && span.textContent !== bylineText) span.textContent = bylineText;
  }

  // Sit where the page puts its small player when it shows one (so the case
  // follows it when the window or the settings panel changes the space);
  // otherwise keep to the bottom-right corner above the player bar.
  const size = 200;
  const spot = player && state === 'MINIPLAYER' ? player.getBoundingClientRect() : null;
  const area = onPage ? document.querySelector('ytmusic-player-page #main-panel') : null;
  const cover = area ? area.getBoundingClientRect() : null;
  host.classList.toggle('on-page', onPage);
  let left;
  let top;
  let scale = 1;
  if (cover && cover.width > 40 && cover.height > 40) {
    // The visible case is 176 x 156 inside its 200px box. It is at least as big
    // as the cover it replaces and fills about 80% of the area, never spilling out.
    const art = player.querySelector('#song-image').getBoundingClientRect();
    const wanted = Math.max(Math.min(art.width, art.height), Math.min(cover.width, cover.height * 1.12) * 0.8);
    scale = Math.max(1, Math.min(wanted, cover.width * 0.95, cover.height * 1.05) / 176);
    // Scaling happens around the middle, so centre the unscaled box on the cover.
    left = cover.left + cover.width / 2 - size / 2;
    top = cover.top + cover.height / 2 - size / 2;
  } else if (spot && spot.width > 40 && spot.height > 40) {
    // Centred on the square at the small player's right end (it is wider for
    // videos), and 10px lower: the visible case is 20px wider than tall, so it
    // is then as far from the panel's right edge as from its bottom.
    left = spot.right - spot.height / 2 - size / 2;
    top = spot.top + spot.height / 2 - size / 2 + 10;
  } else {
    // Where it sits beside the page's small player (see the stylesheet).
    left = innerWidth - size - 24;
    top = innerHeight - 88 - size - 10;
  }
  if (!onPage) {
    left = Math.max(8, Math.min(innerWidth - size - 8, left));
    top = Math.max(72, Math.min(innerHeight - size - 8, top));
  }
  left = Math.round(left);
  top = Math.round(top);
  spin.pageBox = onPage ? { cx: left + size / 2, cy: top + size / 2, scale } : null;
  // zoom (not scale) so the big case is drawn at its real size and stays sharp;
  // a zoomed element's own left/top are zoomed too, hence the division.
  const zoomText = scale.toFixed(3);
  if (host.style.zoom !== zoomText) host.style.zoom = zoomText;
  const x = `${((left + size / 2 - (size * scale) / 2) / scale).toFixed(2)}px`;
  const y = `${((top + size / 2 - (size * scale) / 2) / scale).toFixed(2)}px`;
  if (host.style.left !== x) host.style.left = x;
  if (host.style.top !== y) host.style.top = y;

  if (host.hidden) host.hidden = false;
  root.setAttribute('ytmd-case-on', '');
  wakeCase();
}

let queued = false;
function scheduleSync() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    safely(sync);
  });
}

// ---------- spectrum seek bar (optional) ----------
//
// The seek bar becomes a live spectrum of the music: soft bars along its whole
// length, low notes on the left and high notes on the right, every one rising
// and falling with the sound. Each bar eases up quickly and settles slowly, so the
// line moves smoothly. The seek bar's own ball, a darker shade of the accent, shows
// where the song is. The sound is read live as it plays (nothing is downloaded, saved or
// sent), and the seek bar still works underneath.

const VIZ_ID = 'ytmd-viz';
const VIZ_HEIGHT = 22; // px
const VIZ_LOW = 40; // Hz, the left end
const VIZ_HIGH = 11000; // Hz, the right end (above this music has little to show)
const viz = {
  ctx: null,
  analyser: null,
  data: null,
  media: null,
  connecting: false,
  canvas: null,
  bars: new Float32Array(0), // the height of each bar now, 0 to 1
  peaks: new Float32Array(0), // each band's recent loudest, so quiet high notes move too
  target: new Float32Array(0), // where each bar is heading this frame
  level: 0,
  last: 0,
  frame: 0,
  advert: false, // an advert is playing (the spectrum steps aside)
  accent: '#8b7cf6',
  width: 0, // of the seek bar; 0 while there is nothing to draw on
};

// Sends the music through a Web Audio analyser on its way to the speakers. The
// sound itself is unchanged. Done once per media element; never into a stopped
// audio context, which would silence the music.
async function connectAudio(media) {
  if (viz.media === media || viz.connecting) return;
  viz.connecting = true;
  try {
    const ctx = viz.ctx || new AudioContext({ latencyHint: 'playback' });
    if (ctx.state !== 'running') await ctx.resume();
    if (ctx.state !== 'running') return;
    if (!viz.ctx) {
      viz.ctx = ctx;
      // If Windows or Chrome ever pauses the audio, pick it straight back up.
      ctx.addEventListener('statechange', () => {
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      });
    }
    const source = ctx.createMediaElementSource(media);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048; // fine enough steps for the low notes on the left
    analyser.minDecibels = -85;
    analyser.maxDecibels = -20;
    // The drawing does its own smoothing, tied to the frame time.
    analyser.smoothingTimeConstant = 0;
    source.connect(analyser);
    analyser.connect(ctx.destination);
    viz.analyser = analyser;
    viz.data = new Uint8Array(analyser.frequencyBinCount);
    viz.media = media;
    // Playing again starts the bars at once, not at the next check.
    media.addEventListener('play', () => safely(syncViz));
  } catch {
    /* left as it was: the plain seek bar */
  } finally {
    viz.connecting = false;
  }
}

// The seek bar that is showing (at some widths the page keeps two player bars;
// in the newer bar it is a plain slider along the top, see the stylesheet).
function vizTarget() {
  for (const bar of document.querySelectorAll(BAR)) {
    const track = bar.querySelector('#progress-bar #sliderBar, .ytMusicMiniPlayerProgressBar');
    if (track && track.getClientRects().length && track.getBoundingClientRect().width > 40) return { bar, track };
  }
  return null;
}

// Reads the music once and moves every bar toward it, smoothly whatever the
// frame rate: quick to rise, slow to fall.
function stepBars(count, dt, playing) {
  if (viz.bars.length !== count) {
    viz.bars = new Float32Array(count);
    viz.peaks = new Float32Array(count).fill(0.3);
    viz.target = new Float32Array(count);
  }
  const target = viz.target.fill(0);
  if (playing) {
    viz.analyser.getByteFrequencyData(viz.data);
    const data = viz.data;
    const hzPerBin = viz.ctx.sampleRate / 2 / data.length;
    const high = Math.min(VIZ_HIGH, viz.ctx.sampleRate / 2);
    let sum = 0;
    for (let i = 0; i < count; i++) {
      // Even steps in pitch (each bar a bit wider in Hz than the one before).
      const lo = (VIZ_LOW * (high / VIZ_LOW) ** (i / count)) / hzPerBin;
      const hi = (VIZ_LOW * (high / VIZ_LOW) ** ((i + 1) / count)) / hzPerBin;
      let v = 0;
      for (let b = Math.floor(lo); b <= Math.max(Math.floor(lo), Math.floor(hi)); b++) v = Math.max(v, data[b] || 0);
      v /= 255;
      sum += v;
      // Each band against its own recent loudest (forgotten over a few seconds);
      // the high bands are naturally quieter, so they need less to move.
      viz.peaks[i] = Math.max(v, viz.peaks[i] * 0.85 ** dt, 0.3 - 0.18 * (i / count));
      target[i] = Math.min(1, 0.45 * v + 0.55 * (v / viz.peaks[i])) ** 1.4;
    }
    viz.level = sum / count;
  } else {
    viz.level = 0;
  }
  // Neighbours blend a little, so the line flows like a wave instead of jittering.
  const rise = 1 - Math.exp(-dt * 24);
  const fall = 1 - Math.exp(-dt * 6);
  for (let i = 0; i < count; i++) {
    const t = (target[Math.max(0, i - 1)] + 2 * target[i] + target[Math.min(count - 1, i + 1)]) / 4;
    viz.bars[i] += (t - viz.bars[i]) * (t > viz.bars[i] ? rise : fall);
  }
}

function hideViz() {
  if (viz.canvas) viz.canvas.hidden = true;
  document.documentElement.removeAttribute('ytmd-viz');
  viz.width = 0;
}

// Puts the canvas over the seek bar that is showing. Reading the page's layout is
// slow, so this runs with the regular checks and on a resize, not on every frame.
function placeViz() {
  const target = options.seekViz && viz.analyser && !viz.advert ? vizTarget() : null;
  if (!target) return hideViz();
  if (!viz.canvas) {
    viz.canvas = document.createElement('canvas');
    viz.canvas.id = VIZ_ID;
  }
  const canvas = viz.canvas;
  if (canvas.parentElement !== target.bar) target.bar.append(canvas);
  const barBox = target.bar.getBoundingClientRect();
  const box = target.track.getBoundingClientRect();
  const left = `${Math.round(box.left - barBox.left)}px`;
  const top = `${Math.round(box.top + box.height / 2 - barBox.top - VIZ_HEIGHT / 2)}px`;
  const width = `${Math.round(box.width)}px`;
  if (canvas.style.left !== left) canvas.style.left = left;
  if (canvas.style.top !== top) canvas.style.top = top;
  if (canvas.style.width !== width) canvas.style.width = width;
  viz.width = box.width;
  viz.accent = getComputedStyle(document.documentElement).getPropertyValue('--app-accent').trim() || viz.accent;
  // The current loudness, readable from outside (the tests check the sound gets here).
  canvas.dataset.level = viz.level.toFixed(2);
  if (canvas.hidden) canvas.hidden = false;
  document.documentElement.setAttribute('ytmd-viz', '');
}

function drawViz(now) {
  viz.frame = 0;
  if (!viz.width || document.hidden) {
    viz.last = 0;
    return;
  }
  if (skipFrame(now)) {
    viz.frame = requestAnimationFrame(drawViz);
    return;
  }
  const dt = Math.min(0.1, (now - (viz.last || now)) / 1000);
  viz.last = now;
  const canvas = viz.canvas;
  const dpr = devicePixelRatio || 1;
  const W = Math.max(1, Math.round(viz.width * dpr));
  const H = Math.round(VIZ_HEIGHT * dpr);
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const count = Math.max(24, Math.min(180, Math.floor(viz.width / 4)));
  const playing = !viz.media.paused;
  stepBars(count, dt, playing);
  paintViz(canvas.getContext('2d'), W, H, dpr, count);
  // Paused and settled: nothing to draw until the next regular check.
  if (playing || viz.bars.some((h) => h > 0.01)) viz.frame = requestAnimationFrame(drawViz);
  else viz.last = 0;
}

function paintViz(g, W, H, dpr, count) {
  const step = W / count;
  const barW = Math.max(1, step * 0.56);
  const rest = 2.2 * dpr; // a resting bar is a small rounded dot
  const bars = new Path2D();
  for (let i = 0; i < count; i++) {
    const h = rest + viz.bars[i] * (H - rest);
    bars.roundRect(i * step + (step - barW) / 2, (H - h) / 2, barW, h, barW / 2);
  }
  g.clearRect(0, 0, W, H);
  g.fillStyle = viz.accent;
  g.fill(bars);
}

// Called with the regular checks: connects the analyser once something plays,
// places the canvas, and starts the drawing.
function syncViz() {
  if (!options.seekViz) return hideViz();
  viz.advert = advertShowing();
  const media = playerVideo();
  if (media && media !== viz.media && !media.paused) connectAudio(media);
  placeViz();
  if (viz.width && !viz.frame && !document.hidden) viz.frame = requestAnimationFrame(drawViz);
}

// ---------- synced lyrics in the Lyrics tab ----------
//
// When the Lyrics tab is open the lyrics are shown large. With timed lyrics (LRCLIB) the line being sung pops up in
// the accent color, the view keeps it centred, and clicking a line jumps the
// song there. Without timing the same look is used, scrolled by hand, with the
// words from LRCLIB or from YouTube Music's own Lyrics tab.

const LYRICS_ID = 'ytmd-lyrics';
const lyricState = {
  key: '',
  lines: [],
  status: 'idle', // idle | loading | ready (timed) | plain (untimed) | none | error
  source: '',
  el: null,
  list: null,
  current: -2,
  frame: 0,
  manualUntil: 0,
  manualShift: 0,
  pos: 0, // untimed lyrics: the estimated line, with a fraction
};

function currentTrack() {
  const media = playerVideo();
  const meta = navigator.mediaSession && navigator.mediaSession.metadata;
  if (!media || !meta || !meta.title || advertShowing()) return null;
  const { duration } = songClock(media);
  if (!duration) return null;
  return { title: meta.title, artist: meta.artist || '', album: meta.album || '', duration };
}

function lyricsTab() {
  const tab = document.querySelector('ytmusic-player-page ytmusic-tab-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"]');
  return tab && tab.getClientRects().length ? tab : null;
}

function buildLyrics() {
  const host = document.createElement('div');
  host.id = LYRICS_ID;
  const list = document.createElement('div');
  list.className = 'lines';
  const credit = document.createElement('div');
  credit.className = 'credit';
  credit.textContent = 'Synced lyrics from LRCLIB';
  const viewport = document.createElement('div');
  viewport.className = 'viewport';
  viewport.append(list);
  host.append(viewport, credit);

  list.addEventListener('click', (event) => {
    const line = event.target.closest('.line');
    const media = playerVideo();
    if (!line || !media) return;
    const time = Number(line.dataset.time);
    if (Number.isFinite(time)) {
      media.currentTime = songClock(media).offset + Math.max(0, time - 0.05); // within this song
      lyricState.manualUntil = 0;
      lyricState.manualShift = 0;
      clearTimeout(lyricState.frame);
      tickLyrics(); // lights the clicked line now
    }
  });
  // Scrolling with the mouse looks around; following resumes a few seconds later.
  host.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      lyricState.manualShift -= event.deltaY;
      lyricState.manualUntil = Date.now() + 3500;
      placeLines(true);
    },
    { passive: false },
  );
  // The panel gliding, the window resizing or lines rewrapping move the rows:
  // keep the sung line where it belongs instead of waiting for the next line.
  const resized = new ResizeObserver(() => placeLines(true));
  resized.observe(host);
  resized.observe(list);
  lyricState.el = host;
  lyricState.list = list;
  return host;
}

function fillLines() {
  const list = lyricState.list;
  list.textContent = '';
  lyricState.lines.forEach((line, index) => {
    const row = document.createElement('div');
    row.className = 'line';
    row.dataset.time = String(line.time);
    row.dataset.index = String(index);
    row.style.setProperty('--i', String(Math.min(index, 14)));
    row.style.setProperty('--d', String(Math.min(index, 6)));
    if (line.text && lyricState.status === 'ready') {
      // Each word its own piece, for karaoke (see startKaraoke). The browser's word
      // splitter also finds the words of languages written without spaces (Chinese,
      // Japanese), so a long line can still wrap; punctuation stays with its word.
      let word = null;
      for (const { segment, isWordLike } of WORDS.segment(line.text)) {
        if (!segment.trim()) {
          row.append(segment);
          word = null;
        } else if (word && !isWordLike) {
          word.textContent += segment;
          word.dataset.text = word.textContent;
        } else {
          word = document.createElement('span');
          word.className = 'w';
          word.dataset.text = word.textContent = segment;
          row.append(word);
        }
      }
    } else if (line.text) {
      row.textContent = line.text;
    } else if (!Number.isFinite(line.time)) {
      row.classList.add('gap');
    } else {
      // A gap in the singing: three soft dots.
      row.classList.add('pause');
      row.textContent = '• • •';
    }
    list.append(row);
  });
  lyricState.current = -2;
  lyricState.manualShift = 0;
  lyricState.pos = 0;
  for (const fill of karaoke.splice(0)) fill.cancel();
  if (lyricState.status === 'plain') shareLines(lyricState.lines);
  if (lyricState.el) {
    lyricState.el.classList.remove('waiting');
    lyricState.el.classList.toggle('plain', lyricState.status === 'plain');
    lyricState.el.querySelector('.credit').textContent = lyricState.source;
    // Replay the entrance animation for the new song.
    list.classList.remove('enter');
    void list.offsetWidth;
    list.classList.add('enter');
  }
}

// Untimed lyrics: one entry per line, no time.
function plainLines(textBlock) {
  return String(textBlock)
    .split(/\r?\n/)
    .map((line) => ({ time: NaN, text: line.trim() }))
    .filter((line, i, all) => line.text || (i > 0 && all[i - 1].text)); // collapse blank runs to one gap
}

// Untimed lyrics still move along with the song: each line gets a share of the
// sung part of the track (longer lines a bigger share). It is only an estimate,
// so the view glides and brightens the lines around it rather than lighting one up.
function shareLines(lines) {
  const weight = (line) => (line.text ? 1 + line.text.length / 28 : 0.8);
  const total = lines.reduce((sum, line) => sum + weight(line), 0) || 1;
  let sum = 0;
  for (const line of lines) {
    line.share = sum / total;
    sum += weight(line);
  }
}

// Where the singing roughly is, as a line number with a fraction (2.5 = halfway
// from line 2 to line 3). A short intro and outro are left out.
function flowPosition(time, duration) {
  const lines = lyricState.lines;
  if (!lines.length) return 0;
  const intro = Math.min(15, duration * 0.07);
  const outro = Math.min(20, duration * 0.08);
  const done = Math.max(0, Math.min(1, (time - intro) / Math.max(1, duration - intro - outro)));
  const at = Math.max(0, lines.findLastIndex((line) => line.share <= done));
  const next = at + 1 < lines.length ? lines[at + 1].share : 1;
  return at + (next > lines[at].share ? (done - lines[at].share) / (next - lines[at].share) : 0);
}

const lineAt = (time) => lyricState.lines.findLastIndex((line) => line.time <= time);

// The middle of a row, measured from the top of the list.
const rowMiddle = (row) => row.offsetTop + row.offsetHeight / 2;

function placeLines(instant) {
  const { el, list, current } = lyricState;
  if (!el || !list) return;
  // Centre within the part of the lyrics box that is on screen: the box can be
  // taller than the window (seen signed in), which put the sung line off the bottom.
  const box = el.getBoundingClientRect();
  const top = Math.max(box.top, 0);
  const visible = Math.max(120, Math.min(box.bottom, innerHeight - 90) - top);
  const centre = top - box.top + visible * 0.42;
  let target;
  if (lyricState.status === 'plain') {
    // Untimed: the estimated spot, between two rows.
    const at = Math.floor(lyricState.pos);
    const a = list.children[at];
    const b = list.children[at + 1];
    target = a ? rowMiddle(a) + (b ? (rowMiddle(b) - rowMiddle(a)) * (lyricState.pos - at) : 0) : 0;
  } else {
    const row = list.children[Math.max(0, current)];
    target = row ? rowMiddle(row) : 0;
  }
  if (Date.now() > lyricState.manualUntil) lyricState.manualShift = 0;
  // Looking around by hand stops at the first and last lines.
  const lowest = centre - list.offsetHeight + 40;
  const shift = Math.max(Math.min(lowest, centre), Math.min(centre, centre - target + lyricState.manualShift));
  lyricState.manualShift = shift - (centre - target);
  list.classList.toggle('instant', Boolean(instant));
  // Each line moves itself, a little after the one before it (see the stylesheet).
  list.style.setProperty('--shift', `${Math.round(shift)}px`);
}

// Karaoke: in the line being sung each word fills with the accent colour as it is
// sung. LRCLIB only times lines, so the words' moments are estimated: the line is
// sung over part of the time until the next one (a longer line taking longer),
// shared out by the words' lengths. The browser runs the fills; tickLyrics keeps
// them on the song's clock.
const karaoke = []; // the word fills of the line being sung
const WORDS = new Intl.Segmenter(undefined, { granularity: 'word' });
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const WIPE = [{ clipPath: 'inset(-0.4em 100% -0.4em 0)' }, { clipPath: 'inset(-0.4em -0.4em -0.4em -0.4em)' }];
function startKaraoke(index) {
  for (const fill of karaoke.splice(0)) fill.cancel();
  const on = Boolean(options.karaoke) && !reduceMotion.matches;
  lyricState.el.toggleAttribute('karaoke', on);
  const row = lyricState.list.children[index];
  const line = lyricState.lines[index];
  if (!on || !row || !line || !line.text) return;
  const words = [...row.querySelectorAll('.w')];
  const next = lyricState.lines[index + 1];
  const sung = Math.max(0.4, Math.min((next ? next.time - line.time : 4) * 0.9, 0.6 + line.text.length * 0.075));
  const letters = words.reduce((sum, word) => sum + word.dataset.text.length + 1, 0);
  let at = 0;
  for (const word of words) {
    const share = (sung * (word.dataset.text.length + 1)) / letters;
    // Half a letter at a time: a smooth wipe redrew the screen at its full rate (165 times
    // a second here) and cost several times the CPU of these small steps.
    const steps = `steps(${(word.dataset.text.length + 1) * 2})`;
    karaoke.push(word.animate(WIPE, { pseudoElement: '::after', delay: at * 1000, duration: share * 1000, fill: 'both', easing: steps }));
    at += share;
  }
}

// Runs only when something is due (the next line, or a few times a second to
// notice seeks and pauses), not every frame: the stylesheet does the gliding.
function tickLyrics() {
  lyricState.frame = 0;
  const tab = lyricsTab();
  const media = playerVideo();
  const words = lyricState.status === 'ready' || lyricState.status === 'plain';
  if (!tab || !media || document.hidden || !words || !lyricState.el || !lyricState.el.isConnected) return;
  const { time, duration } = songClock(media);
  if (lyricState.status === 'plain') {
    // Untimed: a few times a second is plenty.
    if (duration > 0) {
      lyricState.pos = flowPosition(time, duration);
      const rows = lyricState.list.children;
      for (let i = 0; i < rows.length; i++) {
        const d = String(Math.min(6, Math.round(Math.abs(i - lyricState.pos) * 2) / 2));
        if (rows[i].dataset.d !== d) {
          rows[i].dataset.d = d;
          rows[i].style.setProperty('--d', d);
        }
      }
      placeLines(false);
    }
    lyricState.frame = setTimeout(tickLyrics, 400);
    return;
  }
  // A touch early, so the line lights up as it starts being sung.
  const index = lineAt(time + 0.25);
  if (index !== lyricState.current) {
    const rows = lyricState.list.children;
    for (let i = 0; i < rows.length; i++) {
      rows[i].classList.toggle('now', i === index);
      rows[i].classList.toggle('past', i < index);
      // Distance from the current line: further lines fade more and move a beat later.
      rows[i].style.setProperty('--d', String(Math.min(Math.abs(i - index), 6)));
    }
    lyricState.current = index;
    startKaraoke(index);
    placeLines(false);
  } else if (Date.now() > lyricState.manualUntil && lyricState.manualShift) {
    placeLines(false);
  }
  // The word fills follow pauses, jumps, stalls and the playback speed.
  const sungFor = index >= 0 ? (time - lyricState.lines[index].time) * 1000 : 0;
  for (const fill of karaoke) {
    if (fill.playbackRate !== (media.playbackRate || 1)) fill.playbackRate = media.playbackRate || 1;
    if (media.paused) fill.pause();
    else if (fill.playState === 'paused') fill.play(); // rewinds a finished fill: put back below
    if (Math.abs(fill.currentTime - sungFor) > 60) fill.currentTime = sungFor;
  }
  const next = lyricState.lines[index + 1];
  const due = next && !media.paused ? ((next.time - 0.25 - time) / (media.playbackRate || 1)) * 1000 : Infinity;
  lyricState.frame = setTimeout(tickLyrics, Math.max(0, Math.min(200, due)));
}

async function loadLyrics(track, key) {
  if (key === lyricState.key) return;
  lyricState.key = key;
  lyricState.status = 'loading';
  lyricState.lines = [];
  let result = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      result = await ipcRenderer.invoke('lyrics:get', track);
    } catch {
      result = { error: 'no answer' };
    }
    if (key !== lyricState.key) return; // the song changed while waiting
    if (!result || !result.error) break;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  if (key !== lyricState.key) return;
  if (result && Array.isArray(result.synced) && result.synced.length > 2) {
    lyricState.lines = result.synced;
    lyricState.status = 'ready';
    lyricState.source = result.otherVersion ? 'Synced lyrics from LRCLIB · timed for another version of this song, so they may be a little off' : 'Synced lyrics from LRCLIB';
    if (lyricState.list) fillLines();
  } else if (result && result.plain && result.plain.trim()) {
    lyricState.lines = plainLines(result.plain);
    lyricState.status = 'plain';
    lyricState.source = 'Lyrics from LRCLIB · not timed, so they scroll along roughly';
    if (lyricState.list) fillLines();
  } else {
    lyricState.status = result && result.error ? 'error' : 'none';
    // LRCLIB could not be reached: try this song again a little later.
    if (lyricState.status === 'error') {
      setTimeout(() => {
        if (lyricState.key === key && lyricState.status === 'error') lyricState.key = '';
      }, 15000);
    }
  }
}

let emptySince = 0; // the Lyrics tab has had nothing to show since then
let waitingSince = 0; // the lyrics view has been waiting for words since then

// Lyrics are looked up once the song's title and length have both settled
// (right after a change one can still belong to the previous song).
// YouTube Music's own lyrics (used when LRCLIB has none) keep showing the previous
// song's words when this one has none of its own, so its words count as the song's
// that was playing when they appeared (ytSong): never shown for another song, but
// shown again when that song comes back.
const seen = { key: '', at: 0, ytWords: '', ytSong: '' };
function syncLyrics() {
  const tab = lyricsTab();
  const site = tab && tab.querySelector('ytmusic-description-shelf-renderer .description');
  const ytWords = (site && site.textContent.trim()) || '';
  const track = currentTrack();
  if (track && ytWords && ytWords !== seen.ytWords) {
    seen.ytWords = ytWords;
    seen.ytSong = track.title;
  }
  if (track) {
    const key = `${track.title}\n${track.artist}\n${Math.round(track.duration)}`;
    if (key !== seen.key) {
      seen.key = key;
      seen.at = Date.now();
      // Never run the previous song's lyrics (or its lack of them) against this one.
      if (key !== lyricState.key) {
        lyricState.status = 'loading';
        lyricState.lines = [];
        lyricState.key = ''; // looked up afresh even if it flips back to the same song
      }
    } else if (Date.now() - seen.at >= 700) {
      loadLyrics(track, key);
    }
  }

  if (tab && (lyricState.status === 'none' || lyricState.status === 'error')) {
    const words = Boolean(track) && seen.ytSong === track.title && ytWords;
    if (words) {
      lyricState.lines = plainLines(words);
      lyricState.status = 'plain';
      lyricState.source = 'Lyrics from YouTube Music · not timed, so they scroll along roughly';
      if (lyricState.list) fillLines();
    }
  }
  const words = lyricState.status === 'ready' || lyricState.status === 'plain';
  const advert = advertShowing();

  // No lyrics anywhere for this song: a moment for YouTube Music's own lyrics
  // to arrive, then hand over to Up next.
  if (tab && !words && (lyricState.status === 'none' || lyricState.status === 'error')) {
    if (!emptySince) emptySince = Date.now();
    if (Date.now() - emptySince >= 2500) {
      emptySince = 0;
      const upNext = document.querySelector('ytmusic-player-page tp-yt-paper-tab');
      if (upNext) upNext.click();
    }
  } else {
    emptySince = 0;
  }

  // Between songs (the new one being looked up, or an advert) the lyrics view
  // stays, dimmed with a soft pause, instead of dropping to YouTube Music's own
  // small lyrics and back, which also made the panels and the CD jump about.
  // A lookup that hangs steps aside after a while.
  if (tab && !words) {
    if (!waitingSince) waitingSince = Date.now();
  } else {
    waitingSince = 0;
  }
  const waiting = Boolean(tab) && (advert || (!words && Date.now() - waitingSince < 20000));
  const show = Boolean(tab) && (words || waiting);
  // YouTube Music reuses one tab panel for every tab, so the mark must come off
  // when another tab (Up next) takes it over, or that tab's content stays hidden.
  for (const panel of document.querySelectorAll('ytmusic-tab-renderer')) {
    panel.toggleAttribute('ytmd-synced', show && panel === tab);
  }
  const page = document.querySelector('ytmusic-player-page');
  if (page && page.hasAttribute('ytmd-lyrics-open') !== show) {
    page.toggleAttribute('ytmd-lyrics-open', show);
    spin.followUntil = performance.now() + 700; // the CD keeps up while the panels glide
  }
  if (!show) {
    if (lyricState.el && lyricState.el.isConnected) lyricState.el.remove();
    return;
  }
  const host = lyricState.el || buildLyrics();
  if (host.parentElement !== tab) {
    tab.prepend(host);
    fillLines();
    placeLines(true);
  } else if (!waiting && lyricState.list.children.length !== lyricState.lines.length) {
    fillLines();
    placeLines(true);
  }
  // While waiting the old lines fade out where they are (see the stylesheet).
  host.classList.toggle('waiting', waiting);
  const credit = host.querySelector('.credit');
  const note = waiting ? (advert ? '' : 'Looking for lyrics…') : lyricState.source;
  if (credit.textContent !== note) credit.textContent = note;
  if (words && !lyricState.frame) tickLyrics();
}

function start() {
  if (location.hostname !== 'music.youtube.com') return;
  // Watch only the player bar (title, artist and album links live there); the
  // rest of the page changes constantly and is not needed.
  const watchBar = () => {
    const bar = document.querySelector(BAR);
    if (!bar) return false;
    new MutationObserver(scheduleSync).observe(bar, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['href'],
    });
    return true;
  };
  if (!watchBar()) {
    const waitForBar = setInterval(() => {
      if (watchBar()) clearInterval(waitForBar);
    }, 500);
  }
  // Runs a check every so often while the window is showing.
  const every = (ms, fn) =>
    setInterval(() => {
      if (!document.hidden) safely(fn);
    }, ms);

  const waitForTopBar = setInterval(() => {
    safely(syncBar);
    if (barButtons) clearInterval(waitForTopBar);
  }, 100);

  // Safety net, and the page address (for album playlists) is not in the bar.
  every(2000, () => {
    sync();
    syncBar();
  });
  scheduleSync();

  // Move the CD case the moment the space changes (window resized, settings panel).
  window.addEventListener('resize', () => {
    safely(() => spin.el && !spin.el.hidden && syncCase());
    if (viz.width) safely(placeViz);
  });

  // In glass mode the page scrolls inside the main panel; a newly opened page
  // starts at its top, as it does when the whole window scrolls.
  window.addEventListener('yt-navigate-finish', () => {
    const panel = document.querySelector('ytmusic-app-layout > #content');
    if (panel && panel.scrollTop) panel.scrollTop = 0;
  });

  // Switching tab, song/video or opening the player: update the CD, the switch
  // and the lyrics on the next frame instead of the next half-second check, and
  // let the case follow the panels while they glide to their new size.
  let quick = 0;
  const quickSync = () => {
    quick = 0;
    safely(markAdvertOrVideo);
    safely(syncPageCd);
    safely(syncLyrics);
    if (caseWanted()) safely(syncCase);
    spin.followUntil = performance.now() + 700;
  };
  new MutationObserver((changes) => {
    for (const change of changes) {
      // The tab panel is reused for every tab: replay its fade-in when it changes.
      if (change.attributeName === 'page-type' && change.target.localName === 'ytmusic-tab-renderer') {
        change.target.classList.remove('ytmd-tab-in');
        void change.target.offsetWidth;
        change.target.classList.add('ytmd-tab-in');
      }
    }
    if (!quick) quick = requestAnimationFrame(quickSync);
  }).observe(document.documentElement, {
    subtree: true,
    attributes: true,
    attributeFilter: ['page-type', 'playback-mode', 'player-ui-state'],
  });

  // Twice a second (cheap): the CD on the now-playing page and the 3D case,
  // the lyrics (animated only while their tab is open) and the spectrum bar.
  // Each part on its own, so a hiccup in one never holds up the others.
  every(500, () => {
    safely(markAdvertOrVideo);
    safely(syncPageCd);
    if (caseWanted()) safely(syncCase);
    safely(syncLyrics);
    safely(syncViz);
  });

  // Media events do not bubble, so listen during the capture phase.
  for (const type of ['play', 'playing', 'pause', 'ended', 'emptied', 'seeked']) {
    document.addEventListener(
      type,
      () => {
        markPlaying();
        wakeCase();
        safely(reportPlayer);
      },
      true,
    );
  }
  // Two songs can run on in one video without any of those events, and the checks below rest
  // while the window is hidden: Discord would keep showing the song before.
  let lookedAt = 0;
  document.addEventListener(
    'timeupdate',
    () => {
      if (!document.hidden || Date.now() - lookedAt < 5000) return;
      lookedAt = Date.now();
      safely(reportPlayer);
    },
    true,
  );
  every(1000, () => {
    markPlaying();
    checkVideoPicture();
    safely(reportPlayer);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start, { once: true });
} else {
  start();
}
