// Color presets and helpers. The user picks three colors (accent, background,
// text); every other shade used by the app is derived from those here.

const PRESETS = [
  { id: 'midnight', name: 'Midnight', accent: '#8b7cf6', background: '#14141b', text: '#f2f2f7' },
  { id: 'ocean', name: 'Ocean', accent: '#38bdf8', background: '#0e1826', text: '#e6f1fa' },
  { id: 'ember', name: 'Ember', accent: '#fb7a3c', background: '#1a1413', text: '#f7ece6' },
  { id: 'moss', name: 'Moss', accent: '#b4d455', background: '#131812', text: '#ecf2e6' },
  { id: 'rose', name: 'Rose', accent: '#f472b6', background: '#1b1218', text: '#fae8f1' },
  { id: 'paper', name: 'Paper', accent: '#4f46e5', background: '#f4f2ec', text: '#1c1b22' },
  { id: 'raspberry-blush', name: 'Raspberry & Blush', accent: '#c2185b', background: '#fbe8ee', text: '#3a1424' },
  { id: 'midnight-orchid', name: 'Midnight & Orchid', accent: '#da70d6', background: '#13142a', text: '#f3eafa' },
  { id: 'denim-peach', name: 'Denim & Peach', accent: '#ffb38a', background: '#1d304c', text: '#f3f6fb' },
  { id: 'aloe-pine', name: 'Aloe & Pine', accent: '#93d4a2', background: '#12271d', text: '#e8f4ec' },
  { id: 'spruce-seaglass', name: 'Spruce & Sea Glass', accent: '#a3dccf', background: '#14302d', text: '#eaf6f3' },
  { id: 'peacock-honeydew', name: 'Peacock & Honeydew', accent: '#d8f5c6', background: '#0e4a57', text: '#f0fbf4' },
];

// Looks for the CD (the 3D case and the disc on the now-playing page).
const CD_STYLES = [
  { id: 'smoke', name: 'Smoke' },
  { id: 'clear', name: 'Clear' },
  { id: 'accent', name: 'Accent' },
  { id: 'pearl', name: 'Pearl' },
  { id: 'midnight', name: 'Midnight' },
  { id: 'holo', name: 'Holo' },
];

// How the CD moves by itself (the 3D case and the CD on the now-playing page).
const CD_MOTIONS = [
  { id: 'spin', name: 'Spin', note: 'Turns round and round' },
  { id: 'sway', name: 'Sway', note: 'Rocks gently from side to side' },
  { id: 'float', name: 'Float', note: 'Hovers up and down, showing its cover' },
  { id: 'flip', name: 'Flip', note: 'Shows the cover, then flips to the back now and then' },
  { id: 'tumble', name: 'Tumble', note: 'Turns and tilts as if floating in space' },
  { id: 'still', name: 'Still', note: 'Stays where you leave it after dragging' },
];

const DEFAULT_COLORS = {
  accent: PRESETS[0].accent,
  background: PRESETS[0].background,
  text: PRESETS[0].text,
};

const HEX = /^#[0-9a-f]{6}$/i;

function isHex(value) {
  return typeof value === 'string' && HEX.test(value);
}

function sanitize(colors) {
  const out = { ...DEFAULT_COLORS };
  if (colors && typeof colors === 'object') {
    for (const key of Object.keys(DEFAULT_COLORS)) {
      if (isHex(colors[key])) out[key] = colors[key].toLowerCase();
    }
  }
  return out;
}

function toRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(rgb) {
  return '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

// Blend color a toward color b by amount t (0..1).
function mix(a, b, t) {
  const ra = toRgb(a);
  const rb = toRgb(b);
  return toHex(ra.map((v, i) => v + (rb[i] - v) * t));
}

function luminance(hex) {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function palette(input) {
  const c = sanitize(input);
  const dark = luminance(c.background) < 0.4;
  return {
    accent: c.accent,
    bg: c.background,
    text: c.text,
    dark,
    base: dark ? mix(c.background, '#000000', 0.5) : mix(c.background, '#000000', 0.08),
    surface: mix(c.background, c.text, 0.07),
    surface2: mix(c.background, c.text, 0.14),
    border: mix(c.background, c.text, 0.12),
    muted: mix(c.text, c.background, 0.38),
    onAccent: luminance(c.accent) > 0.4 ? '#0b0b0f' : '#ffffff',
    accentSoft: mix(c.background, c.accent, 0.22),
  };
}

// The colour variables both the settings panel and the music page use, solid.
function solidVars(p) {
  return {
    '--app-accent': p.accent,
    '--app-bg': p.bg,
    '--app-text': p.text,
    '--app-base': p.base,
    '--app-panel': p.bg,
    '--app-surface': p.surface,
    '--app-surface2': p.surface2,
    '--app-border': p.border,
    '--app-muted': p.muted,
    '--app-on-accent': p.onAccent,
    '--app-accent-soft': p.accentSoft,
    '--app-solid': p.surface,
    'color-scheme': p.dark ? 'dark' : 'light',
  };
}

// CSS custom properties for the YouTube Music page.
// With `glass` on, the window uses Windows' frosted-glass backdrop: the desktop
// shows through, blurred, and the panels become tinted, glossy sheets on top.
function variablesCss(input, options = {}) {
  const p = palette(input);
  const glass = Boolean(options.glass);
  const values = solidVars(p);
  if (glass) {
    // See-through layers, tinted with the chosen colours.
    Object.assign(values, {
      '--app-base': 'transparent',
      '--app-panel': `color-mix(in srgb, ${p.bg} 14%, transparent)`,
      '--app-surface': `color-mix(in srgb, ${p.text} 10%, transparent)`,
      '--app-surface2': `color-mix(in srgb, ${p.text} 17%, transparent)`,
      '--app-border': `color-mix(in srgb, ${p.text} 16%, transparent)`,
    });
  }
  const vars = `:root{${Object.entries(values).map(([name, value]) => `${name}:${value};`).join('')}}`;
  if (!glass) return vars;
  const frost = `color-mix(in srgb, ${p.bg} 34%, transparent)`;
  const shadow = p.dark ? '0 1px 2px rgba(0,0,0,0.45)' : '0 1px 2px rgba(255,255,255,0.6)';
  return `${vars}
/* Glass: the page's own background layers are made clear, so the tint does not
   stack up into grey. Only the two rounded panels carry a light tint. */
html:root{
  --ytmusic-background:transparent !important;--ytmusic-general-background-a:transparent !important;
  --ytmusic-general-background-c:transparent !important;--ytmusic-color-black2:transparent !important;
  --ytmusic-color-black4:transparent !important;--ytmusic-player-page-background:transparent !important;
  --ytmusic-detail-header:transparent !important;--ytmusic-footer-background:transparent !important;
  --yt-spec-base-background:transparent !important;--yt-spec-general-background-a:transparent !important;
  --yt-spec-general-background-b:transparent !important;--yt-spec-general-background-c:transparent !important;
  /* Menus and dialogs stay solid so they are easy to read. */
  --ytmusic-dropdown-background:var(--app-solid) !important;--ytmusic-dialog-background-color:var(--app-solid) !important;
  --ytmusic-menu-popup-background:var(--app-solid) !important;--yt-spec-menu-background:var(--app-solid) !important;
  --yt-spec-raised-background:var(--app-solid) !important;--ytmusic-search-background:var(--app-solid) !important;
  --ytmusic-color-black1:var(--app-solid) !important;--ytmusic-brand-background-solid:var(--app-solid) !important;
}
html{text-shadow:${shadow};}
tp-yt-iron-dropdown,ytmusic-popup-container,tp-yt-paper-dialog,ytmusic-search-box,#ytmd-album-button,#ytmd-case{text-shadow:none;}
/* Panels: a thin glossy sheen and an accent edge. */
ytmusic-app::before,ytmusic-app::after{
  background:linear-gradient(135deg, rgba(255,255,255,0.10), rgba(255,255,255,0.02) 30%, transparent 55%), var(--app-panel) !important;
  border:1px solid color-mix(in srgb, ${p.accent} 34%, color-mix(in srgb, ${p.text} 14%, transparent));
  box-shadow:inset 0 1px 0 rgba(255,255,255,0.22);
  box-sizing:border-box;
}
/* The page scrolls inside the main panel instead of the whole window, so
   nothing can slide under the search bar or the player controls. (Windows'
   glass effect does not allow blurring page content, so hiding it is the only
   way to keep the see-through bars clean.) */
html,body{overflow:hidden !important;height:100% !important;}
ytmusic-app-layout > #content{
  position:fixed !important;left:0 !important;right:0 !important;
  top:64px !important;bottom:calc(var(--ytmd-bottom, var(--app-bar-h)) + var(--app-gap)) !important;
  /* The newer player bar's layout gives this a fixed height, which would win over the bottom above. */
  height:auto !important;
  overflow-x:hidden !important;overflow-y:auto !important;overscroll-behavior:contain;
  margin:0 !important;
  /* Cut to the panel's own rounded shape, just inside its border, and let the
     cards fade out over the last few pixels instead of touching the line. */
  --ytmd-panel-left:240px;
  clip-path:inset(2px 2px 2px calc(var(--ytmd-panel-left) + 2px) round 11px);
  -webkit-mask-image:linear-gradient(transparent, #000 18px, #000 calc(100% - 34px), transparent calc(100% - 4px));
  mask-image:linear-gradient(transparent, #000 18px, #000 calc(100% - 34px), transparent calc(100% - 4px));
}
/* The page normally leaves room for the top bar itself; inside the panel it is not needed. */
ytmusic-app-layout > #content > *{margin-top:-64px !important;}
ytmusic-app:has(ytmusic-app-layout[player-ui-state='INACTIVE']){--ytmd-bottom:0px;}
ytmusic-app:has(#guide:not([opened])) ytmusic-app-layout > #content{--ytmd-panel-left:72px !important;}
#nav-bar-background,#player-bar-background{background:${frost} !important;}
/* Tab bars that stick while scrolling (Library, Explore...): flush with the
   panel's top instead of a bar's height below it, and frosted, not black. */
ytmusic-tabs{top:0 !important;}
html ytmusic-tabs.stuck,html ytmusic-search-page.stuck ytmusic-header-renderer,html ytmusic-item-section-renderer.stuck #header{
  background:${frost} !important;-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);
}
ytmusic-player-bar,ytmusic-miniplayer{background:transparent !important;}
ytmusic-player-page{background:transparent !important;}
/* The now-playing page sits on top of the browse page; hide what is under it. */
ytmusic-app-layout[player-page-open] > #content{visibility:hidden !important;}`;
}

module.exports = { CD_STYLES, CD_MOTIONS, PRESETS, DEFAULT_COLORS, sanitize, palette, solidVars, variablesCss };
