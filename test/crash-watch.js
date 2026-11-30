// Reports why the music page crashed, if it does, so a crash in a test run
// says more than "Target page closed".
module.exports = async function crashWatch(app, page) {
  await app.evaluate(({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows()[0].contentView.children[0].webContents;
    global.__ytmdGone = null;
    wc.on('render-process-gone', (_event, details) => {
      global.__ytmdGone = { ...details, at: new Date().toISOString() };
    });
  });
  page.on('crash', () => console.log(`CRASHED at ${new Date().toISOString()}`));
  const timer = setInterval(async () => {
    try {
      const gone = await app.evaluate(() => global.__ytmdGone);
      if (gone) {
        console.log(`[crash reason] ${JSON.stringify(gone)}`);
        clearInterval(timer);
      }
    } catch {
      clearInterval(timer);
    }
  }, 1000);
  timer.unref();
};
