const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (callback) => {
  ipcRenderer.on(channel, (_event, payload) => callback(payload));
};

contextBridge.exposeInMainWorld('ytmd', {
  back: () => ipcRenderer.send('nav:back'),
  reload: () => ipcRenderer.send('nav:reload'),
  home: () => ipcRenderer.send('nav:home'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setColors: (colors) => ipcRenderer.send('settings:set-colors', colors),
  resetColors: () => ipcRenderer.send('settings:reset'),
  // One of the simple settings (glass, case3d, seekViz, karaoke, cdStyle, cdMotion, discord).
  setOption: (key, value) => ipcRenderer.send('settings:set', key, value),
  toggleDrawer: () => ipcRenderer.send('drawer:toggle'),
  setSleep: (minutes) => ipcRenderer.send('sleep:set', minutes),
  onPageBar: on('page-bar'),
  onDrawer: on('drawer'),
  onTheme: on('theme'),
  onSleep: on('sleep'),
});
