// Checks automatic updates on a built copy of the app. Build it first into
// test\out\build (leaves dist alone):
//   node_modules\.bin\electron-builder.cmd --win dir nsis --publish never -c.directories.output=test/out/build
// Then: node test/update.js
// A pretend "version 99" (the same installer) is offered from this computer. The
// test checks it is downloaded and "Restart to update" appears, then ends the app
// without letting it install anything.
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const { execSync } = require('child_process');
const { _electron: electron } = require('playwright-core');
const { sleep, until, report } = require('./helpers');
const { check, finish } = report();

const build = path.join(__dirname, 'out', 'build');
const copy = path.join(__dirname, 'out', 'update-app');
const cacheName = 'ytm-desktop-updater-test';
const cacheDir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), cacheName);

(async () => {
  // What a release needs: the build writes latest.yml, and the app knows where to look.
  const latest = fs.readFileSync(path.join(build, 'latest.yml'), 'utf8');
  const installer = fs.readdirSync(build).find((f) => /^YTM-Desktop-Setup-.+\.exe$/.test(f));
  check('The build writes latest.yml for the installer (upload both to each release)', latest.includes(`path: ${installer}`) && /sha512: \S+/.test(latest), installer);
  const feed = fs.readFileSync(path.join(build, 'win-unpacked', 'resources', 'app-update.yml'), 'utf8');
  check('The built app looks for updates in the GitHub releases', /provider: github/.test(feed) && /owner: dieodoge/.test(feed) && /repo: Funny-Music-App/.test(feed), feed.replace(/\s+/g, ' '));

  // The pretend newer version, served from this computer.
  const bytes = fs.readFileSync(path.join(build, installer));
  const sha512 = crypto.createHash('sha512').update(bytes).digest('base64');
  const name = 'YTM-Desktop-Setup-99.0.0.exe';
  const yml = `version: 99.0.0\nfiles:\n  - url: ${name}\n    sha512: ${sha512}\n    size: ${bytes.length}\npath: ${name}\nsha512: ${sha512}\nreleaseDate: '2026-01-01T00:00:00.000Z'\n`;
  const asked = [];
  const server = http.createServer((req, res) => {
    const file = req.url.split('?')[0];
    asked.push(file);
    if (file === '/latest.yml') return res.end(yml);
    if (file === `/${name}`) return res.end(bytes);
    res.statusCode = 404;
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  fs.rmSync(copy, { recursive: true, force: true });
  fs.rmSync(cacheDir, { recursive: true, force: true });
  fs.cpSync(path.join(build, 'win-unpacked'), copy, { recursive: true });
  fs.writeFileSync(path.join(copy, 'resources', 'app-update.yml'), `provider: generic\nurl: http://127.0.0.1:${server.address().port}/\nupdaterCacheDirName: ${cacheName}\n`);
  const start = () =>
    electron.launch({ executablePath: path.join(copy, 'YTM Desktop.exe'), args: [], env: { ...process.env, YTM_TEST: '1', YTM_USER_DATA: path.join(__dirname, 'out', 'profile-update') } });
  // Ended hard (with its helper processes), so nothing that runs on a normal
  // close, like installing the update, happens.
  const end = async (app) => {
    execSync(`taskkill /pid ${app.process().pid} /t /f`, { stdio: 'ignore' });
    await sleep(1500);
  };

  // Run from a build folder (no uninstaller beside it): no update checks.
  let app = await start();
  await sleep(12000);
  check('A copy run from the build folder does not update itself', asked.length === 0, JSON.stringify(asked));
  await end(app);

  // Installed (the installer puts its uninstaller beside the app).
  fs.writeFileSync(path.join(copy, 'Uninstall YTM Desktop.exe'), '');
  app = await start();
  const ytm = await until(() => app.windows().find((p) => p.url().startsWith('https://music.youtube.com')), 20000);
  const ready = await until(() => ytm.evaluate(() => { const b = document.getElementById('ytmd-update'); return !b.hidden && b.title; }), 120000, 500);
  check('An installed copy finds the newer version, downloads it and offers "Restart to update"', Boolean(ready) && ready.includes('99.0.0') && asked.includes('/latest.yml') && asked.includes(`/${name}`), `${ready} — asked ${JSON.stringify(asked)}`);
  const pending = fs.existsSync(cacheDir) ? fs.readdirSync(path.join(cacheDir, 'pending')) : [];
  check('The download is kept ready to install', pending.includes(name), JSON.stringify(pending));
  await end(app);

  server.close();
  fs.rmSync(cacheDir, { recursive: true, force: true });
  fs.rmSync(copy, { recursive: true, force: true });
  finish();
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
