// Checks the Discord "Listening to" status (src/discord.js) against a stand-in for
// the Discord app on a private pipe, so the real Discord is never touched.
// Run with:  node test/discord.js   (no app needed)
const net = require('net');
const presence = require('../src/discord');
const { until, report } = require('./helpers');
const { check, finish } = report();

const PIPE = `\\\\?\\pipe\\ytmd-test-discord-${process.pid}`;
const frame = (op, data) => {
  const body = Buffer.from(JSON.stringify(data));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
};

(async () => {
  const got = []; // [op, message] from the app, in order
  let client = null;
  const server = net.createServer((socket) => {
    client = socket;
    let pending = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= 8 && pending.length >= 8 + pending.readInt32LE(4)) {
        const size = pending.readInt32LE(4);
        const message = JSON.parse(pending.subarray(8, 8 + size));
        got.push([pending.readInt32LE(0), message]);
        if (pending.readInt32LE(0) === 0) socket.write(frame(1, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1 } }));
        pending = pending.subarray(8 + size);
      }
    });
  });
  await new Promise((resolve) => server.listen(PIPE, resolve));
  const last = (cmd) => [...got].reverse().find(([op, m]) => op === 1 && m.cmd === cmd);

  // The first pipe does not exist (Discord closed there): the next one is tried.
  const status = presence('1234567890', [`\\\\?\\pipe\\ytmd-test-missing-${process.pid}`, PIPE]);
  const startedAt = Date.now() - 30000;
  status.show({ title: 'Song name', artist: 'U', album: 'The album', art: 'https://lh3.googleusercontent.com/abc=w544-h544', duration: 200, startedAt });
  const shown = await until(() => last('SET_ACTIVITY'), 8000, 100);
  const hello = got.find(([op]) => op === 0);
  check('Greets Discord with the app ID (after skipping a missing pipe)', hello && hello[1].client_id === '1234567890' && hello[1].v === 1, JSON.stringify(hello && hello[1]));
  const a = shown && shown[1].args.activity;
  check(
    'Shows the song as "Listening to", with artist, album art and the time bar',
    a && a.type === 2 && a.details === 'Song name' && a.state === 'U⠀' && a.assets.large_image.startsWith('https://lh3') && a.assets.large_text === 'The album' && a.timestamps.start === Math.round(startedAt) && a.timestamps.end === Math.round(startedAt) + 200000 && shown[1].args.pid === process.pid,
    JSON.stringify(a),
  );

  // Quick changes are gathered into one (Discord takes only a few a minute).
  const before = got.length;
  status.show({ title: 'Skipped song', artist: 'Someone', duration: 100, startedAt });
  status.show({ title: 'Kept song', artist: 'Someone', art: 'https://x/' + 'y'.repeat(300), duration: 100, startedAt });
  await until(() => got.length > before, 5000, 100);
  await new Promise((r) => setTimeout(r, 1500));
  const sent = got.slice(before).filter(([op, m]) => op === 1 && m.cmd === 'SET_ACTIVITY');
  const kept = sent[0] && sent[0][1].args.activity;
  check('Quick changes are sent once, as the latest song (an over-long picture address is left out)', sent.length === 1 && kept.details === 'Kept song' && !kept.assets, JSON.stringify(sent.map(([, m]) => m.args.activity)));

  client.write(frame(3, { hi: 1 }));
  const pong = await until(() => got.find(([op]) => op === 4), 3000, 100);
  check('Answers Discord\'s ping', pong && pong[1].hi === 1);

  status.show(null);
  const cleared = await until(() => { const c = last('SET_ACTIVITY'); return c && !c[1].args.activity && c; }, 4000, 100);
  check('Pausing clears the status', Boolean(cleared));

  // Discord not running at all: nothing breaks.
  const none = presence('1234567890', [`\\\\?\\pipe\\ytmd-test-missing-${process.pid}`]);
  none.show({ title: 'Song', artist: 'Artist', duration: 10, startedAt });
  await new Promise((r) => setTimeout(r, 1500));
  check('With Discord closed nothing breaks', true);

  server.close();
  finish();
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
