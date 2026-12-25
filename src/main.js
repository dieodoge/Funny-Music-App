const { app, BrowserWindow, WebContentsView, ipcMain, shell, screen, globalShortcut, nativeTheme, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const theme = require('./theme');
const lyrics = require('./lyrics');
const presence = require('./discord');

const HOME_URL = 'https://music.youtube.com/';
const BAR_HEIGHT = 64; // YouTube Music's own top bar
const DRAWER_WIDTH = 340;
const TEST_MODE = process.env.YTM_TEST === '1';

// Tests use a throwaway profile so they never touch the real sign-in or settings.
if (process.env.YTM_USER_DATA) app.setPath('userData', process.env.YTM_USER_DATA);

// YouTube Music sees the plain identity of the Chrome engine this app is built on.
const chromeMajor = process.versions.chrome.split('.')[0];
const CHROME_UA =
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ` +
  `Chrome/${chromeMajor}.0.0.0 Safari/537.36`;
app.userAgentFallback = CHROME_UA;

// Google's own sign-in page (accounts.google.com) turns this kind of app away
// with "This browser or app may not be secure". The owner of this app asked
// for that page, and only that page, to be requested with a Firefox identity,
// which Google accepts. The owner types their own password on Google's page.
const SIGN_IN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0';

function isSignInUrl(url) {
  try {
    // accounts.google.com, its country versions, and YouTube's own account host.
    return /^accounts\.(google\.[a-z.]{2,6}|youtube\.com)$/.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

// This app handles the keyboard media keys itself (see registerMediaKeys).
// Turn off the engine's built-in handling so a key press is not acted on twice.
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling');

if (!app.requestSingleInstanceLock()) app.quit();

// ---------- small JSON store (settings + window position) ----------

const storeFile = () => path.join(app.getPath('userData'), 'ytm-desktop.json');
// The simple settings: their defaults, and which values each accepts.
const oneOf = (list) => (value) => list.some((item) => item.id === value);
const isOnOff = (value) => typeof value === 'boolean';
const OPTIONS = {
  glass: { start: false, ok: isOnOff }, // glass background
  case3d: { start: false, ok: isOnOff }, // 3D CD case for the mini album art
  seekViz: { start: false, ok: isOnOff }, // spectrum seek bar
  karaoke: { start: true, ok: isOnOff }, // timed lyrics fill word by word
  pageCd: { start: true, ok: isOnOff }, // CD (or plain cover) on the now-playing page
  cdStyle: { start: 'smoke', ok: oneOf(theme.CD_STYLES) },
  cdMotion: { start: 'spin', ok: oneOf(theme.CD_MOTIONS) },
  discord: { start: true, ok: isOnOff }, // "Listening to" status on Discord
};
const store = { colors: { ...theme.DEFAULT_COLORS }, window: null };
for (const [key, option] of Object.entries(OPTIONS)) store[key] = option.start;
// The settings as the music page and the settings panel need them.
const options = () => Object.fromEntries(Object.keys(OPTIONS).map((key) => [key, store[key]]));
let saveTimer = null;

function loadStore() {
  try {
    const raw = JSON.parse(fs.readFileSync(storeFile(), 'utf8'));
    store.colors = theme.renew(theme.sanitize(raw.colors));
    for (const [key, option] of Object.entries(OPTIONS)) if (option.ok(raw[key])) store[key] = raw[key];
    if (raw.window && typeof raw.window === 'object') store.window = raw.window;
  } catch {
    /* first launch or unreadable file: keep defaults */
  }
}

function saveStoreNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    fs.mkdirSync(path.dirname(storeFile()), { recursive: true });
    fs.writeFileSync(storeFile(), JSON.stringify(store, null, 2));
  } catch (err) {
    console.error('Could not save settings:', err.message);
  }
}

function saveStoreSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveStoreNow, 400);
}

// ---------- window ----------

let win = null;
let view = null;
let drawerOpen = false;
let variablesKey = null;

function restoredBounds() {
  const saved = store.window;
  const fallback = { width: 1280, height: 820 };
  if (!saved || !Number.isFinite(saved.width) || !Number.isFinite(saved.height)) return fallback;
  const bounds = {
    width: Math.max(940, Math.round(saved.width)),
    height: Math.max(600, Math.round(saved.height)),
  };
  if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    // Only reuse the position if it is still on a connected screen.
    const visible = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return (
        saved.x < a.x + a.width - 80 &&
        saved.x + bounds.width > a.x + 80 &&
        saved.y >= a.y - 10 &&
        saved.y < a.y + a.height - 80
      );
    });
    if (visible) {
      bounds.x = Math.round(saved.x);
      bounds.y = Math.round(saved.y);
    }
  }
  return bounds;
}

function rememberBounds() {
  if (!win || win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
  const maximized = win.isMaximized();
  // Keep the last un-maximized size so "restore" still gives a sensible window.
  // (Content bounds: after a resize Electron reports getBounds 16px too small for a window like this.)
  const normal = maximized ? store.window || {} : win.getContentBounds();
  store.window = { x: normal.x, y: normal.y, width: normal.width, height: normal.height, maximized };
  saveStoreSoon();
}

// On YouTube Music the page fills the window and its top bar is the title bar. On
// any other page (Google's sign-in) or none at all, it sits below the bar in shell.html.
let pageHasBar = false;
function setPageHasBar(has) {
  pageHasBar = has;
  sendToShell('page-bar', has);
  if (view) view.setBackgroundColor(viewPaint());
  layout();
}

// The music area makes room for the settings panel by gliding narrower (and back
// wider when it closes) over a quarter of a second, instead of jumping.
const DRAWER_GLIDE_MS = 260;
let drawerShown = 0; // how much room the panel has right now, in pixels
let drawerGlide = null;

function placeView(drawer) {
  const [width, height] = win.getContentSize();
  const room = Math.min(drawer, Math.max(0, width - 400));
  view.setBounds({
    x: 0,
    y: pageHasBar ? 0 : BAR_HEIGHT,
    width: Math.max(0, Math.round(width - room)),
    height: Math.max(0, height - (pageHasBar ? 0 : BAR_HEIGHT)),
  });
  fitPage(width - room);
}

function layout() {
  if (!win || win.isDestroyed() || !view) return;
  const target = drawerOpen ? DRAWER_WIDTH : 0;
  clearInterval(drawerGlide);
  drawerGlide = null;
  if (Math.abs(target - drawerShown) < 1 || !win.isVisible()) {
    drawerShown = target;
    placeView(target);
    return;
  }
  const from = drawerShown;
  const start = Date.now();
  drawerGlide = setInterval(() => {
    if (!win || win.isDestroyed() || !view) return clearInterval(drawerGlide);
    const t = Math.min(1, (Date.now() - start) / DRAWER_GLIDE_MS);
    drawerShown = from + (target - from) * (1 - (1 - t) ** 3); // ease out
    placeView(drawerShown);
    if (t >= 1) {
      clearInterval(drawerGlide);
      drawerGlide = null;
    }
  }, 16);
}

// Below about 800px YouTube Music switches to a cramped phone-style player bar.
// When the music area gets that narrow (a small window with the settings panel
// open), the page is shown slightly smaller instead, so it keeps its normal layout.
const NARROWEST_PAGE = 800;
function fitPage(pageWidth) {
  if (!view || pageWidth <= 0) return;
  const zoom = pageWidth < NARROWEST_PAGE ? Math.max(0.6, pageWidth / NARROWEST_PAGE) : 1;
  const wc = view.webContents;
  if (Math.abs(wc.getZoomFactor() - zoom) > 0.001) wc.setZoomFactor(zoom);
}

function sendToShell(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// What the app's buttons in the page's top bar show (see syncBar in ytm-preload.js).
function sendBarState() {
  if (!view) return;
  const nav = view.webContents.navigationHistory;
  view.webContents.send('ytmd-bar', { canGoBack: nav.canGoBack(), canGoForward: nav.canGoForward(), drawer: drawerOpen, update: updateReady });
}

function setDrawer(open) {
  if (!win || !view) return;
  drawerOpen = open;
  sendToShell('drawer', open);
  (open ? win : view).webContents.focus(); // so Escape closes the panel
  sendBarState();
  layout();
}

// The minimize, maximize and close buttons, drawn by Windows over the top bar.
const windowButtons = (p) => ({ color: '#00000000', symbolColor: p.text, height: BAR_HEIGHT - 1 });

function isMusicPage(contents) {
  try {
    return new URL(contents.getURL()).hostname === 'music.youtube.com';
  } catch {
    return false;
  }
}

const layoutCss = () => fs.readFileSync(path.join(__dirname, 'ytm-style.css'), 'utf8');

async function applyVariables() {
  if (!view || !isMusicPage(view.webContents)) return;
  view.webContents.send('ytmd-options', options());
  const previous = variablesKey;
  try {
    variablesKey = await view.webContents.insertCSS(theme.variablesCss(theme.palette(store.colors), store.glass));
    if (previous) await view.webContents.removeInsertedCSS(previous);
  } catch {
    /* page went away mid-update */
  }
}

// The music page is see-through: the window's own background (shell.css) lies behind it.
const windowPaint = () => (store.glass ? '#00000000' : theme.palette(store.colors).bg);
const viewPaint = () => (pageHasBar ? '#00000000' : windowPaint());

function applyTheme() {
  const p = theme.palette(store.colors);
  // Windows tints the glass dark or light; make it follow the chosen colors.
  nativeTheme.themeSource = p.dark ? 'dark' : 'light';
  if (win && !win.isDestroyed()) {
    win.setBackgroundMaterial(store.glass ? 'acrylic' : 'none');
    win.setBackgroundColor(windowPaint());
    win.setTitleBarOverlay(windowButtons(p));
  }
  if (view) view.setBackgroundColor(viewPaint());
  sendToShell('theme', { colors: store.colors, vars: theme.colorVars(p, store.glass), ...options() });
  applyVariables();
}

// Pages we keep inside the app: YouTube Music itself and Google's sign-in.
function staysInApp(url) {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol !== 'https:') return false;
    return (
      /(^|\.)youtube\.com$/.test(hostname) ||
      /(^|\.)google\.[a-z.]{2,6}$/.test(hostname) ||
      /(^|\.)gstatic\.com$/.test(hostname)
    );
  } catch {
    return false;
  }
}

function openOutside(url) {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
}

function createWindow() {
  const p = theme.palette(store.colors);
  win = new BrowserWindow({
    ...restoredBounds(),
    ...(TEST_MODE && { x: -6000, y: 40 }), // tests never cover the screen of whoever is using the computer
    minWidth: 940,
    minHeight: 600,
    titleBarStyle: 'hidden',
    titleBarOverlay: windowButtons(p),
    show: false,
    // Glass look: Windows draws a blurred view of the desktop behind the window.
    backgroundMaterial: store.glass ? 'acrylic' : 'none',
    backgroundColor: windowPaint(),
    title: 'YTM Desktop',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'shell-preload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });

  view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'ytm-preload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  view.setBackgroundColor(viewPaint());
  win.contentView.addChildView(view);
  layout();

  const wc = view.webContents;
  if (TEST_MODE) wc.setAudioMuted(true);

  wc.on('dom-ready', async () => {
    variablesKey = null;
    layout(); // re-apply the page size after a page load
    if (!isMusicPage(wc)) return;
    try {
      await wc.insertCSS(layoutCss());
    } catch {
      /* navigated away */
    }
    applyVariables();
    sendBarState();
  });
  wc.on('did-fail-load', (_event, code, _text, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) setPageHasBar(false); // (-3: only cancelled)
  });
  // While music plays the page asks "leave site?". There is no such dialog in
  // this app, so without this the Sign in, Reload and Home buttons would do nothing.
  wc.on('will-prevent-unload', (event) => event.preventDefault());
  // If the music page ever crashes, bring it back instead of leaving a blank window.
  wc.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return;
    console.error('Music page stopped:', details.reason);
    setTimeout(() => {
      if (!wc.isDestroyed()) wc.loadURL(HOME_URL);
    }, 1000);
  });
  wc.on('did-navigate', () => setPageHasBar(false)); // until its own bar is ready
  wc.on('did-navigate-in-page', sendBarState);
  // Requests to the sign-in page carry the sign-in identity; everything else is
  // Chrome. Only the request headers change: the page's own scripts still see
  // Chrome (a page claiming Firefox while behaving like Chrome was refused too).
  wc.session.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = details.requestHeaders;
    if (isSignInUrl(details.url)) {
      for (const name of Object.keys(headers)) {
        if (/^user-agent$/i.test(name) || /^sec-ch-ua/i.test(name)) delete headers[name];
      }
      headers['User-Agent'] = SIGN_IN_UA;
    }
    callback({ requestHeaders: headers });
  });
  wc.on('will-navigate', (event, url) => {
    if (!staysInApp(url)) {
      event.preventDefault();
      openOutside(url);
    }
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (staysInApp(url)) {
      // Keep sign-in and other Google/YouTube links in this window.
      wc.loadURL(url);
    } else {
      openOutside(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.on('resize', () => {
    layout();
    rememberBounds();
  });
  win.on('move', rememberBounds);
  for (const evt of ['maximize', 'unmaximize', 'restore']) {
    win.on(evt, () => {
      layout();
      rememberBounds();
    });
  }
  // Windows still changes the size a moment after full screen ends, without a 'resize'.
  win.on('leave-full-screen', () => setTimeout(layout, 200));
  // Windows turns the glass plain grey in a window that is not the active one. Setting
  // it again brings it back (Electron then tells Windows the window is active).
  win.on('blur', () => store.glass && win.setBackgroundMaterial('acrylic'));
  win.on('close', saveStoreNow);
  win.on('closed', () => {
    win = null;
    view = null;
  });

  win.once('ready-to-show', () => {
    if (store.window && store.window.maximized) win.maximize();
    if (TEST_MODE) win.showInactive(); // (nor take the keyboard)
    else win.show();
    updateThumbar();
  });

  win.loadFile(path.join(__dirname, 'shell.html'));
  wc.loadURL(HOME_URL);
}

// ---------- messages from the top bar / settings panel ----------

ipcMain.on('bar:ready', (event) => {
  if (view && event.sender === view.webContents) setPageHasBar(true);
});
ipcMain.on('nav:back', () => view && view.webContents.navigationHistory.goBack());
ipcMain.on('nav:forward', () => view && view.webContents.navigationHistory.goForward());
ipcMain.on('nav:reload', () => view && view.webContents.reload());
ipcMain.on('nav:home', () => view && view.webContents.loadURL(HOME_URL));

ipcMain.handle('settings:get', () => ({
  colors: store.colors,
  vars: theme.colorVars(theme.palette(store.colors), store.glass),
  ...options(),
  cdStyles: theme.CD_STYLES,
  cdMotions: theme.CD_MOTIONS,
  presets: theme.PRESETS,
}));

ipcMain.on('settings:set-colors', (_event, colors) => {
  store.colors = theme.sanitize({ ...store.colors, ...(colors || {}) });
  saveStoreSoon();
  applyTheme();
});

ipcMain.on('settings:reset', () => {
  store.colors = { ...theme.DEFAULT_COLORS };
  saveStoreSoon();
  applyTheme();
});

// One setting changed (from the settings panel, or the CD / Cover switch on the
// music page). Applied live: the music keeps playing.
ipcMain.on('settings:set', (_event, key, value) => {
  if (!Object.hasOwn(OPTIONS, key) || !OPTIONS[key].ok(value)) return;
  store[key] = value;
  saveStoreSoon();
  applyTheme();
  updateDiscord();
});

// Synced lyrics for the Lyrics tab (looked up on LRCLIB, see lyrics.js).
ipcMain.handle('lyrics:get', async (event, query) => {
  if (!view || event.sender !== view.webContents || !query || typeof query !== 'object') return null;
  try {
    return await lyrics.lookUp(query);
  } catch (err) {
    return { error: String(err && err.message ? err.message : err).slice(0, 200) };
  }
});

ipcMain.on('drawer:toggle', () => setDrawer(!drawerOpen));

// ---------- app lifecycle ----------

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
});

// ---------- the player: media keys, taskbar buttons, sleep timer, Discord ----------

// The page's own player buttons, in the classic player bar and in the newer one
// YouTube Music tries out. The click runs as a user gesture; without that the
// browser engine may refuse to start playback.
const PLAYER_BUTTONS = {
  playPause: ['#play-pause-button', '.ytmusicPlayerControlsPlayPauseButton'],
  next: ['.next-button', '.ytmusicPlayerControlsNextButton'],
  previous: ['.previous-button', '.ytmusicPlayerControlsPreviousButton'],
};
function pressPlayer(name) {
  if (!view || !isMusicPage(view.webContents)) return;
  const [classic, newer] = PLAYER_BUTTONS[name];
  const code =
    `(() => { const host = document.querySelector('ytmusic-player-bar ${classic}, ytmusic-miniplayer ${newer}');` +
    ` if (host) (host.querySelector('button') || host).click(); })()`;
  view.webContents.executeJavaScript(code, true).catch(() => {});
}

function registerMediaKeys() {
  const keys = { MediaPlayPause: 'playPause', MediaNextTrack: 'next', MediaPreviousTrack: 'previous' };
  for (const [key, name] of Object.entries(keys)) {
    if (!globalShortcut.register(key, () => pressPlayer(name))) console.warn(`Could not claim the ${key} key (another program holds it).`);
  }
}

// What is playing, as the music page reports it whenever it changes (see
// reportPlayer in ytm-preload.js): { playing, track: { title, artist, album, art,
// duration, startedAt } or null (nothing, or an advert) }.
let player = { playing: false, track: null };
ipcMain.on('player:state', (event, state) => {
  if (!view || event.sender !== view.webContents || !state || typeof state !== 'object') return;
  const t = state.track && typeof state.track === 'object' ? state.track : {};
  const text = (value) => (typeof value === 'string' ? value.slice(0, 1000) : '');
  const number = (value) => (Number.isFinite(value) ? value : 0);
  player = {
    playing: state.playing === true,
    track: text(t.title)
      ? { title: text(t.title), artist: text(t.artist), album: text(t.album), art: /^https:\/\//.test(t.art) ? text(t.art) : '', duration: number(t.duration), startedAt: number(t.startedAt) }
      : null,
  };
  updateThumbar();
  updateDiscord();
});

// Previous / play-pause / next under the app's preview when the mouse is over its
// taskbar button: white icons on a dark taskbar, black on a light one.
let thumbarShown = '';
function updateThumbar() {
  if (!win || win.isDestroyed()) return;
  const colour = nativeTheme.shouldUseDarkColorsForSystemIntegratedUI ? 'white' : 'black';
  const key = colour + player.playing;
  if (key === thumbarShown) return;
  const icon = (name) => nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'thumbar', `${name}-${colour}.png`));
  const playPause = player.playing ? ['Pause', 'pause'] : ['Play', 'play'];
  const ok = win.setThumbarButtons([
    { tooltip: 'Previous', icon: icon('previous'), click: () => pressPlayer('previous') },
    { tooltip: playPause[0], icon: icon(playPause[1]), click: () => pressPlayer('playPause') },
    { tooltip: 'Next', icon: icon('next'), click: () => pressPlayer('next') },
  ]);
  if (ok) thumbarShown = key; // else the taskbar button is not there yet: next change tries again
}

// Sleep timer (from the settings panel): pauses the music after the chosen time.
const SLEEP_MINUTES = [15, 30, 45, 60];
let sleepTimer = null;
ipcMain.on('sleep:set', (_event, minutes) => {
  clearTimeout(sleepTimer);
  sleepTimer = null;
  if (!SLEEP_MINUTES.includes(minutes)) return sendToShell('sleep', 0);
  sleepTimer = setTimeout(() => {
    sleepTimer = null;
    if (player.playing) pressPlayer('playPause');
    sendToShell('sleep', 0);
  }, minutes * 60000);
  sendToShell('sleep', Date.now() + minutes * 60000);
});

// The Discord app the status shows as ("Listening to <its name>"): its Application
// ID from discord.com/developers.
const DISCORD_APP_ID = '1578210667821793354';
const discord = presence(TEST_MODE ? '' : DISCORD_APP_ID); // (tests never show on anyone's profile)
const updateDiscord = () => discord.show(store.discord && player.playing ? player.track : null);

// ---------- updates ----------

// An installed copy checks the GitHub releases ("publish" in package.json) at start
// and every few hours, downloads a newer version in the background and installs it
// when the app closes; the top bar offers "Restart to update" meanwhile. A copy run
// from the build folder (no uninstaller beside it) leaves updates alone.
let updateReady = '';
function keepUpdated() {
  if (!app.isPackaged || !fs.existsSync(path.join(path.dirname(process.execPath), 'Uninstall YTM Desktop.exe'))) return;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.on('update-downloaded', (info) => {
    updateReady = info.version;
    sendBarState();
  });
  autoUpdater.on('error', (err) => console.warn('Update check failed:', err.message));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 6 * 60 * 60 * 1000);
}
ipcMain.on('update:install', () => {
  if (updateReady) require('electron-updater').autoUpdater.quitAndInstall(true, true);
});

app.whenReady().then(() => {
  loadStore();
  nativeTheme.themeSource = theme.palette(store.colors).dark ? 'dark' : 'light';
  nativeTheme.on('updated', updateThumbar);
  createWindow();
  registerMediaKeys();
  keepUpdated();
});

app.on('will-quit', () => globalShortcut.unregisterAll());

app.on('window-all-closed', () => app.quit());
