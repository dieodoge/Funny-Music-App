// Color presets and helpers. The user picks three colors (accent, background,
// text); every other shade used by the app is derived from those here. A preset
// also has a second colour (glow) for the soft light in its background.

const PRESETS = [
  { id: 'midnight', name: 'Midnight', accent: '#f6dc94', glow: '#8a6ee2', background: '#0d1637', text: '#f8f5ec' },
  { id: 'ocean', name: 'Ocean', accent: '#83e6f5', glow: '#397fdd', background: '#002134', text: '#ebf6f8' },
  { id: 'ember', name: 'Ember', accent: '#ff9f66', glow: '#d8452f', background: '#29110e', text: '#fbf1ea' },
  { id: 'moss', name: 'Moss', accent: '#dbe56c', glow: '#2b937d', background: '#0a240b', text: '#f1f3e7' },
  { id: 'rose', name: 'Rose', accent: '#ffbcc7', glow: '#b9579c', background: '#492230', text: '#fcf3f2' },
  { id: 'paper', name: 'Paper', accent: '#2559b0', glow: '#ffc2c5', background: '#fbf1e3', text: '#182232' },
  { id: 'raspberry-blush', name: 'Raspberry & Blush', accent: '#bc1a58', glow: '#ffbd98', background: '#fee6eb', text: '#411522' },
  { id: 'midnight-orchid', name: 'Midnight & Orchid', accent: '#f2a4db', glow: '#03999f', background: '#191735', text: '#f4edf6' },
  { id: 'denim-peach', name: 'Denim & Peach', accent: '#ffbe90', glow: '#d075ab', background: '#182e4c', text: '#faf4ee' },
  { id: 'aloe-pine', name: 'Aloe & Pine', accent: '#aff1ba', glow: '#009a9a', background: '#0e3625', text: '#f1f9f3' },
  { id: 'spruce-seaglass', name: 'Spruce & Sea Glass', accent: '#9ce9d9', glow: '#4087de', background: '#0f3031', text: '#ebf4f3' },
  { id: 'peacock-honeydew', name: 'Peacock & Honeydew', accent: '#d3f5b2', glow: '#6a5dde', background: '#003b48', text: '#f6fcf7' },
  { id: 'comet', name: 'Comet', accent: '#85f2b4', glow: '#328bd6', background: '#251333', text: '#eaf5f2' },
  { id: 'saturn', name: 'Saturn', accent: '#f8c877', glow: '#ad5a9c', background: '#281b3f', text: '#f8f3f4' },
  { id: 'orion', name: 'Orion', accent: '#8ae8e1', glow: '#d63f71', background: '#310d21', text: '#fbf0f1' },
  { id: 'mars', name: 'Mars', accent: '#8ed5fd', glow: '#e26a6e', background: '#4b1605', text: '#fcf1eb' },
  { id: 'europa', name: 'Europa', accent: '#af4529', glow: '#c0c5ff', background: '#e0f2fc', text: '#122636' },
  { id: 'wisteria', name: 'Wisteria', accent: '#017044', glow: '#f3b8e6', background: '#f1e9fb', text: '#2a2139' },
];

// What the first twelve looked like until December 2026: accent, background, text.
const OLD_PRESETS = {
  midnight: '#8b7cf6 #14141b #f2f2f7',
  ocean: '#38bdf8 #0e1826 #e6f1fa',
  ember: '#fb7a3c #1a1413 #f7ece6',
  moss: '#b4d455 #131812 #ecf2e6',
  rose: '#f472b6 #1b1218 #fae8f1',
  paper: '#4f46e5 #f4f2ec #1c1b22',
  'raspberry-blush': '#c2185b #fbe8ee #3a1424',
  'midnight-orchid': '#da70d6 #13142a #f3eafa',
  'denim-peach': '#ffb38a #1d304c #f3f6fb',
  'aloe-pine': '#93d4a2 #12271d #e8f4ec',
  'spruce-seaglass': '#a3dccf #14302d #eaf6f3',
  'peacock-honeydew': '#d8f5c6 #0e4a57 #f0fbf4',
};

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
  { id: 'spin', name: 'Spin' },
  { id: 'sway', name: 'Sway' },
  { id: 'float', name: 'Float' },
  { id: 'flip', name: 'Flip' },
  { id: 'tumble', name: 'Tumble' },
  { id: 'still', name: 'Still' },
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

// Settings keep a preset's colours, not its name: a saved old one becomes the new one.
function renew(colors) {
  const preset = PRESETS.find((item) => OLD_PRESETS[item.id] === `${colors.accent} ${colors.background} ${colors.text}`);
  return preset ? sanitize(preset) : colors;
}

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function palette(input) {
  const c = sanitize(input);
  const preset = PRESETS.find((item) => Object.keys(c).every((key) => item[key] === c[key]));
  const dark = luminance(c.background) < 0.4;
  return {
    accent: c.accent,
    bg: c.background,
    text: c.text,
    // Colours of your own: a hue past the middle between the two, on the side away from
    // yellow (110), which would be a muddy olive.
    glow: preset ? preset.glow : `oklch(from color-mix(in oklch, ${c.accent}, ${c.background}) ${dark ? '0.62 0.12' : '0.85 0.08'} calc(h + 35 * sign(h - 110)))`,
    dark,
    brightAccent: luminance(c.accent) > 0.3,
  };
}

// Turns the logo's white dark and leaves its red alone, for light backgrounds.
const DARK_WORDMARK = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><filter id="f" color-interpolation-filters="sRGB"><feColorMatrix values="1 -1 0 0 0  0 0 0 0 0  0 -1 1 0 0  0 0 0 1 0"/></filter></svg>')}#f")`;

// The colour variables both the settings panel and the music page use. Every shade is
// made in OKLCH / OKLab, where a darker or lighter one keeps its colour instead of
// turning grey. --app-window is what lies behind everything (painted by shell.css): the
// background with a soft light of the second colour in two corners (not of the accent,
// which turns grey over a background of the opposite hue). With `glass` it is a thin tint
// and the desktop shows through.
function colorVars(p, glass) {
  const { accent, bg, text, glow, dark } = p;
  const shade = (l, c) => `oklch(from ${bg} calc(l + ${l}) calc(c * ${c}) h)`;
  const see = (color, percent) => `color-mix(in oklab, ${color} ${percent}%, transparent)`;
  const light = (color, percent, size, at) => `radial-gradient(${size} at ${at} in oklab, ${see(color, percent)}, transparent)`;
  // What boxes, chips and lines are made of: the background's own hue, so they never look like grey film.
  const film = `oklch(from ${bg} ${dark ? '0.86 calc(c * 1.5)' : '0.5 calc(c * 3)'} h)`;
  const deep = dark ? shade(-0.03, 1.1) : shade(-0.03, 1.5);
  return {
    '--app-accent': accent,
    '--app-bg': bg,
    '--app-text': text,
    '--app-glow': glow,
    '--app-window': [light(glow, dark ? 34 : 30, '80% 95%', '100% 0%'), light(glow, dark ? 20 : 26, '65% 75%', '0% 100%'), glass ? (dark ? see(shade(0.12, 2.4), 22) : see(shade(-0.03, 2.6), 34)) : deep].join(', '),
    '--app-sheet': glass ? see(dark ? deep : '#ffffff', dark ? 20 : 26) : see(dark ? text : '#ffffff', dark ? 4 : 48),
    '--app-edge': see('#ffffff', dark ? (glass ? 28 : 10) : 80),
    '--app-surface': dark ? see(film, 11) : see('#ffffff', glass ? 45 : 60),
    '--app-surface2': see(film, dark ? 20 : 22),
    '--app-hover': see(glow, dark ? 16 : 30),
    '--app-border': see(film, dark ? 18 : 24),
    '--app-muted': glass ? see(text, 88) : see(text, dark ? 74 : 76),
    '--app-soft': see(glow, dark ? 34 : 60),
    '--app-on-accent': `oklch(from ${accent} ${p.brightAccent ? '0.2 0.04' : '0.99 0.01'} h)`,
    '--app-solid': dark ? shade(0.045, 1.2) : shade(0.02, 0.6),
    '--app-logo': dark ? 'none' : DARK_WORDMARK,
    'color-scheme': dark ? 'dark' : 'light',
  };
}

// CSS custom properties for the YouTube Music page.
function variablesCss(p, glass) {
  return `:root{${Object.entries(colorVars(p, glass)).map(([name, value]) => `${name}:${value};`).join('')}}`;
}

module.exports = { CD_STYLES, CD_MOTIONS, PRESETS, DEFAULT_COLORS, sanitize, renew, palette, colorVars, variablesCss };
