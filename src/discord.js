// "Listening to ..." on the user's Discord profile while music plays. It talks to
// the Discord app on this computer through its local connection (a named pipe, as
// described in Discord's RPC docs); nothing is sent anywhere else. Does nothing
// while Discord is closed, and connects by itself once it opens.
const net = require('net');

const PIPES = Array.from({ length: 10 }, (_, i) => `\\\\?\\pipe\\discord-ipc-${i}`);
const RETRY_MS = 20000;

// Discord's message frame: what kind of message, its length, then the JSON.
function frame(op, data) {
  const body = Buffer.from(JSON.stringify(data));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

// Discord turns down text shorter than 2 or longer than 128 characters.
const fit = (text) => (text ? String(text).slice(0, 128).padEnd(2, '⠀') : undefined);

// The status for a track { title, artist, album, art, duration, startedAt }.
function activityFor(track) {
  const start = Math.round(track.startedAt);
  const art = track.art && track.art.length <= 256 ? track.art : '';
  return {
    type: 2, // "Listening to"
    details: fit(track.title),
    state: fit(track.artist),
    timestamps: track.duration ? { start, end: start + Math.round(track.duration * 1000) } : { start },
    ...(art && { assets: { large_image: art, large_text: fit(track.album || track.title) } }),
  };
}

// clientId: the Application ID of the Discord app the status is shown as.
function presence(clientId, pipes = PIPES) {
  let socket = null; // connected and greeted by Discord
  let connecting = false;
  let wanted = null; // the status to show, or null for none
  let shown; // what was last sent
  let sendTimer = null;
  let retryTimer = null;
  let nonce = 0;

  function send() {
    sendTimer = null;
    if (!socket) {
      if (wanted) connect();
      return;
    }
    const key = JSON.stringify(wanted);
    if (key === shown) return;
    shown = key;
    const args = wanted ? { pid: process.pid, activity: wanted } : { pid: process.pid };
    socket.write(frame(1, { cmd: 'SET_ACTIVITY', args, nonce: String(++nonce) }));
  }

  // Tries Discord's pipes in turn (Discord, PTB and Canary each take the next free one).
  function connect(i = 0) {
    if (!clientId || socket || connecting || retryTimer) return;
    connecting = true;
    const pipe = net.connect(pipes[i]);
    let pending = Buffer.alloc(0);
    pipe.on('error', () => {}); // followed by 'close'
    pipe.on('connect', () => pipe.write(frame(0, { v: 1, client_id: clientId })));
    pipe.on('data', (chunk) => {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= 8 && pending.length >= 8 + pending.readInt32LE(4)) {
        const op = pending.readInt32LE(0);
        let message = {};
        try {
          message = JSON.parse(pending.subarray(8, 8 + pending.readInt32LE(4)));
        } catch {
          /* not JSON: ignored */
        }
        pending = pending.subarray(8 + pending.readInt32LE(4));
        if (op === 3) pipe.write(frame(4, message)); // ping: answer pong
        else if (op === 1 && message.evt === 'READY') {
          socket = pipe;
          connecting = false;
          shown = undefined;
          send();
        } else if (op === 1 && message.evt === 'ERROR') console.warn('Discord status:', message.data && message.data.message);
      }
    });
    pipe.on('close', () => {
      if (socket === pipe) socket = null;
      else if (connecting && i + 1 < pipes.length) {
        connecting = false;
        return connect(i + 1);
      }
      connecting = false;
      if (wanted) retryTimer = setTimeout(() => {
        retryTimer = null;
        connect();
      }, RETRY_MS);
    });
  }

  return {
    // Shows this track, or clears the status for null.
    show(track) {
      wanted = track ? activityFor(track) : null;
      clearTimeout(sendTimer);
      sendTimer = setTimeout(send, 1000); // Discord takes about 5 changes every 20 seconds
    },
  };
}

module.exports = presence;
