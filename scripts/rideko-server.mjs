// The host laptop's half of the LAN session. It keeps the one booking that is
// on offer and relays state to both phones; nothing touches the internet.
//
//   npm run server
//
// Dependency-free on purpose: a take should not need a package install or a
// network. Clients are two Expo apps; this speaks just enough WebSocket for
// their small JSON frames.
// shortcut: plain ws://, no auth or compression — trusted shoot LAN only.

import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';

const PORT = Number(process.env.PORT || 8787);
const MAX_FRAME = 1 << 20;
const RIDE = ['toPickup', 'atPickup', 'inTrip', 'complete'];

const empty = () => ({ booking: null, status: 'idle', driver: null, from: null, ride: null });
let state = empty();
const clients = new Set();

const server = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ ...state, clients: clients.size }));
});

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }

  const accept = createHash('sha1')
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );
  socket.setNoDelay(true);
  socket.setKeepAlive(true, 30_000);

  const client = { socket, buffer: Buffer.alloc(0), fragment: null };
  clients.add(client);
  socket.on('data', (chunk) => feed(client, chunk));
  socket.on('close', () => clients.delete(client));
  socket.on('error', () => clients.delete(client));

  send(client, state);
  console.log(`${new Date().toISOString()} connect (${clients.size} online)`);
});

function onMessage(client, text) {
  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    return;
  }
  if (!msg || typeof msg.t !== 'string') return;

  switch (msg.t) {
    case 'hello':
      client.role = msg.role;
      send(client, state);
      break;

    case 'book':
      if (!msg.booking?.pickup || !msg.booking?.dropoff) return;
      // A new confirmation replaces whatever was on the table; between takes
      // the crew resets the phone rather than the laptop.
      state = { booking: msg.booking, status: 'pending', driver: null, from: null, ride: null };
      broadcast();
      break;

    case 'cancel':
    case 'decline':
      if (state.status !== 'pending') return;
      state = empty();
      broadcast();
      break;

    case 'accept':
      if (state.status !== 'pending' || !msg.driver?.name) {
        send(client, state);
        return;
      }
      state = {
        ...state,
        status: 'accepted',
        driver: msg.driver,
        from: validPlace(msg.from) ? msg.from : null,
        ride: 'toPickup',
      };
      broadcast();
      break;

    case 'ride': {
      if (state.status !== 'accepted' || !RIDE.includes(msg.phase)) return;
      // The ride only moves forward, so a dusty reconnect cannot rewind it.
      if (RIDE.indexOf(msg.phase) <= RIDE.indexOf(state.ride)) return;
      state = { ...state, ride: msg.phase };
      broadcast();
      break;
    }

    case 'end':
      if (state.status !== 'accepted' || state.ride !== 'complete') return;
      state = empty();
      broadcast();
      break;

    default:
      return;
  }

  console.log(`${new Date().toISOString()} ${msg.t} -> ${state.status}${state.ride ? ` ${state.ride}` : ''}`);
}

// --- minimal server-side WebSocket -----------------------------------------

const validPlace = (place) =>
  Number.isFinite(place?.lat) &&
  Number.isFinite(place?.lon) &&
  place.lat > -90 &&
  place.lat < 90 &&
  place.lon > -180 &&
  place.lon < 180;

function feed(client, chunk) {
  client.buffer = Buffer.concat([client.buffer, chunk]);

  for (;;) {
    const buf = client.buffer;
    if (buf.length < 2) return;

    const fin = (buf[0] & 0x80) !== 0;
    const opcode = buf[0] & 0x0f;
    const masked = (buf[1] & 0x80) !== 0;
    let length = buf[1] & 0x7f;
    let offset = 2;

    if (length === 126) {
      if (buf.length < 4) return;
      length = buf.readUInt16BE(2);
      offset = 4;
    } else if (length === 127) {
      if (buf.length < 10) return;
      const big = buf.readBigUInt64BE(2);
      if (big > BigInt(MAX_FRAME)) {
        client.socket.destroy();
        return;
      }
      length = Number(big);
      offset = 10;
    }
    if (length > MAX_FRAME) {
      client.socket.destroy();
      return;
    }

    const maskAt = offset;
    if (masked) offset += 4;
    if (buf.length < offset + length) return;

    const payload = Buffer.from(buf.subarray(offset, offset + length));
    if (masked) {
      for (let i = 0; i < payload.length; i++) payload[i] ^= buf[maskAt + (i & 3)];
    }
    client.buffer = buf.subarray(offset + length);

    if (opcode === 0x8) {
      frame(client, 0x8, payload);
      client.socket.end();
      clients.delete(client);
      return;
    }
    if (opcode === 0x9) {
      frame(client, 0xa, payload);
      continue;
    }
    if (opcode === 0xa) continue;

    if (opcode === 0x0 && client.fragment) {
      client.fragment.parts.push(payload);
      if (!fin) continue;
      onMessage(client, Buffer.concat(client.fragment.parts).toString('utf8'));
      client.fragment = null;
      continue;
    }
    if (opcode === 0x1 || opcode === 0x2) {
      if (!fin) {
        client.fragment = { parts: [payload] };
        continue;
      }
      if (opcode === 0x1) onMessage(client, payload.toString('utf8'));
      continue;
    }

    // Anything else is not part of this prop's protocol.
  }
}

function frame(client, opcode, payload) {
  if (client.socket.destroyed) return;
  let header;
  if (payload.length < 126) {
    header = Buffer.from([0x80 | opcode, payload.length]);
  } else if (payload.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(payload.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(payload.length), 2);
  }
  try {
    client.socket.write(Buffer.concat([header, payload]));
  } catch {
    clients.delete(client);
  }
}

function send(client, data) {
  frame(client, 0x1, Buffer.from(JSON.stringify({ t: 'state', ...data })));
}

function broadcast() {
  for (const client of clients) send(client, state);
}

setInterval(() => {
  for (const client of clients) frame(client, 0x9, Buffer.alloc(0));
}, 25_000).unref();

server.listen(PORT, '0.0.0.0', () => {
  console.log(`RideKo LAN server on port ${PORT}`);
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) console.log(`  ws://${net.address}:${PORT}`);
    }
  }
  console.log('Leave this terminal open. Ctrl-C stops the session.');
});
