// Shared by the test scripts: waiting, PASS / FAIL lines, adverts, and starting
// the app from this folder on a throwaway profile.
const path = require('path');
const fs = require('fs');
const { _electron: electron } = require('playwright-core');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Retries fn until it returns something truthy (an error counts as "not yet").
// Gives up after `timeout` ms and returns null.
async function until(fn, timeout = 15000, step = 300) {
  const end = Date.now() + timeout;
  for (;;) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* not ready yet */
    }
    if (Date.now() > end) return null;
    await sleep(step);
  }
}

// PASS / FAIL lines; finish() prints the total and ends the run (exit code 1 if anything failed).
function report() {
  let failed = 0;
  return {
    check(name, ok, detail = '') {
      if (!ok) failed++;
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
    },
    finish() {
      console.log(failed ? `\n${failed} failed` : '\nall passed');
      process.exit(failed ? 1 : 0);
    },
  };
}

// Runs in the page: presses YouTube's "Skip" when an advert offers it.
function skipAdvert() {
  const skip = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button');
  if (skip && skip.offsetParent) skip.click();
}

// Waits (skipping adverts) until real music has been playing for a moment.
function waitForMusic(ytm, timeout = 240000) {
  let looks = 0; // in a row: two adverts can have a short gap between them
  return until(async () => {
    await ytm.evaluate(skipAdvert);
    const music = await ytm.evaluate(() => {
      const v = document.querySelector('ytmusic-player video') || document.querySelector('video');
      return !document.querySelector('ytmusic-player .ad-showing') && v && v.currentTime > 1;
    });
    looks = music ? looks + 1 : 0;
    return looks > 5;
  }, timeout);
}

// Starts the app on a fresh profile test/out/profile-<name> with the given saved
// settings, gives YouTube Music time to load, and reports a page crash if one happens.
// With { keep: true } the profile's earlier visits are kept (only the settings are new).
async function startApp(name, settings, { keep = false } = {}) {
  const profile = path.join(__dirname, 'out', `profile-${name}`);
  if (!keep) fs.rmSync(profile, { recursive: true, force: true });
  fs.mkdirSync(profile, { recursive: true });
  if (settings) fs.writeFileSync(path.join(profile, 'ytm-desktop.json'), JSON.stringify(settings));
  const app = await electron.launch({ args: [path.join(__dirname, '..')], env: { ...process.env, YTM_TEST: '1', YTM_USER_DATA: profile } });
  await sleep(9000);
  const ytm = app.windows().find((p) => !p.url().startsWith('file:'));
  const shell = app.windows().find((p) => p.url().startsWith('file:'));
  require('./crash-watch')(app, ytm);
  return { app, profile, ytm, shell };
}

// The spectrum's paint: accent pixels in each half of the line, the seek ball's
// colour (a darker shade of the accent) and, with the classic bar, its knob's colour.
function vizGlow(ytm) {
  return ytm.evaluate(() => {
    // A CSS colour as the page works it out (color-mix gives "color(srgb ...)"),
    // then as red, green and blue through a one-pixel canvas.
    const css = (value) => {
      const probe = document.createElement('i');
      probe.style.color = value;
      document.body.append(probe);
      const out = getComputedStyle(probe).color;
      probe.remove();
      return out;
    };
    const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgb = (value) => {
      dot.clearRect(0, 0, 1, 1);
      dot.fillStyle = value;
      dot.fillRect(0, 0, 1, 1);
      return [...dot.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    };
    const ballCss = css('var(--ytmd-ball)');
    const [ar, ag, ab] = rgb(css('var(--app-accent)'));
    const c = document.getElementById('ytmd-viz');
    const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const halves = [0, 0];
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] > 120 && Math.abs(px[i] - ar) + Math.abs(px[i + 1] - ag) + Math.abs(px[i + 2] - ab) < 40) halves[(i / 4) % c.width < c.width / 2 ? 0 : 1]++;
    }
    const knob = document.querySelector('ytmusic-player-bar #progress-bar .slider-knob-inner');
    return { halves, accent: [ar, ag, ab], ball: rgb(ballCss), ballCss, knob: knob && getComputedStyle(knob).backgroundColor };
  });
}

module.exports = { sleep, until, report, skipAdvert, waitForMusic, startApp, vizGlow };
