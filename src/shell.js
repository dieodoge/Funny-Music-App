const api = window.ytmd;
const $ = (id) => document.getElementById(id);

const KEYS = ['accent', 'background', 'text'];
let presets = [];
// The on/off switches, and the setting each one controls.
const SWITCHES = { 'toggle-glass': 'glass', 'toggle-case3d': 'case3d', 'toggle-seek-viz': 'seekViz', 'toggle-karaoke': 'karaoke', 'toggle-discord': 'discord' };

// (Hidden behind the page's bar: with the glass background it would show through.)
api.onPageBar((has) => {
  $('topbar').hidden = has;
});
$('btn-back').addEventListener('click', () => api.back());
$('btn-reload').addEventListener('click', () => api.reload());
$('btn-home').addEventListener('click', () => api.home());

// ---------- settings panel ----------

api.onDrawer((open) => {
  $('drawer').hidden = !open;
});
$('btn-drawer-close').addEventListener('click', () => api.toggleDrawer());
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('drawer').hidden) api.toggleDrawer();
});

function render(theme) {
  // The same colour variables as the music page (made in theme.js).
  for (const [name, value] of Object.entries(theme.vars)) document.documentElement.style.setProperty(name, value);
  for (const [id, key] of Object.entries(SWITCHES)) $(id).checked = Boolean(theme[key]);
  $('cd-motion').value = theme.cdMotion;
  for (const button of document.querySelectorAll('.cd-style')) {
    const on = button.dataset.id === theme.cdStyle;
    button.classList.toggle('active', on);
    button.setAttribute('aria-checked', String(on));
  }
  for (const key of KEYS) {
    const input = $('color-' + key);
    // Don't fight the picker while the user is dragging inside it.
    if (input.value !== theme.colors[key]) input.value = theme.colors[key];
    $('hex-' + key).textContent = theme.colors[key];
  }
  for (const button of document.querySelectorAll('.preset')) {
    const preset = presets.find((item) => item.id === button.dataset.id);
    const active = KEYS.every((key) => preset[key] === theme.colors[key]);
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
}

function buildPresets() {
  for (const { id, name, ...colors } of presets) {
    const button = document.createElement('button');
    button.className = 'preset';
    button.dataset.id = id;
    button.title = name;
    button.setAttribute('aria-label', name);
    for (const [key, value] of Object.entries(colors)) button.style.setProperty('--' + key, value);
    button.addEventListener('click', () => api.setColors(colors));
    $('presets').append(button);
  }
}

function buildCdStyles(styles) {
  for (const style of styles) {
    const button = document.createElement('button');
    button.className = `cd-style cd-${style.id}`;
    button.dataset.id = style.id;
    button.setAttribute('role', 'radio');
    const label = document.createElement('span');
    label.textContent = style.name;
    button.append(document.createElement('i'), label);
    button.addEventListener('click', () => api.setOption('cdStyle', style.id));
    $('cd-styles').append(button);
  }
}

for (const key of KEYS) {
  $('color-' + key).addEventListener('input', (event) => api.setColors({ [key]: event.target.value }));
}
$('btn-reset').addEventListener('click', () => api.resetColors());
for (const [id, key] of Object.entries(SWITCHES)) {
  $(id).addEventListener('change', (event) => api.setOption(key, event.target.checked));
}
$('cd-motion').addEventListener('change', (event) => api.setOption('cdMotion', event.target.value));

// Sleep timer: the app pauses the music at the chosen time (endsAt; 0 when off or done).
$('sleep-timer').addEventListener('change', (event) => api.setSleep(Number(event.target.value)));
api.onSleep((endsAt) => {
  if (!endsAt) $('sleep-timer').value = '0';
  const at = new Date(endsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  $('sleep-note').textContent = endsAt ? `The music pauses at ${at}` : '';
});

api.getSettings().then((settings) => {
  presets = settings.presets;
  buildPresets();
  buildCdStyles(settings.cdStyles);
  for (const motion of settings.cdMotions) $('cd-motion').append(new Option(motion.name, motion.id));
  render(settings);
  api.onTheme(render);
});
