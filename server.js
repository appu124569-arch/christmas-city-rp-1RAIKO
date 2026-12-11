// CHRISTMAS CITY RP - authoritative multiplayer server
const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, pingInterval: 10000, pingTimeout: 15000 });
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (q, s) => s.send('ok'));

// ---- FOUR PERMANENT ROOMS (hard-coded: never generated, never added) ----
const ROOM_CODES = Object.freeze(['1234', '0987', '9544', '9447']);
const MAX_PLAYERS = 10;
const GIFT_RESPAWN_MS = 45000;
const MISSION_POINTS = { gifts: 100, santa: 50, tree: 50, market: 50, snowmen: 75, race: 150 };

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Gift spots are fixed (same after every restart): inside buildings, park, plaza, along roads.
function giftSpots() {
  const r = rng(2024);
  const s = [[-30, -28], [-38, -32], [-34, -26], [34, -28], [38, -33], [-38, 36], [-34, 40],
    [40, 40], [58, 40], [40, 58], [58, 58], [12, 12], [-12, 12], [12, -12], [-12, -12]];
  while (s.length < 40) {
    const a = r() * 190 - 95, b = (r() - 0.5) * 7;
    if (Math.abs(a) < 20) continue;
    s.push(r() < 0.5 ? [a, b] : [b, a]);
  }
  return s;
}
const SPOTS = giftSpots();

const rooms = {};
for (const code of ROOM_CODES) {
  rooms[code] = {
    code, key: 'room:' + code, players: new Map(), treeMode: 1,
    gifts: SPOTS.map((p, i) => ({ id: i, x: p[0], z: p[1], on: true })),
  };
}

const counts = () => ROOM_CODES.map(c => ({ code: c, count: rooms[c].players.size, max: MAX_PLAYERS }));
const broadcastCounts = () => io.emit('rooms', counts());
const pub = p => ({ id: p.id, name: p.name, color: p.color, score: p.score });
const num = (v, lim) => (Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0);

function leave(sock) {
  const code = sock.data.room;
  if (!code) return;
  const room = rooms[code];
  room.players.delete(sock.id);
  sock.leave(room.key);
  sock.data.room = null;
  io.to(room.key).emit('pleave', sock.id);
  broadcastCounts();
}

io.on('connection', sock => {
  sock.data.room = null;
  sock.emit('rooms', counts());

  sock.on('rooms', () => sock.emit('rooms', counts()));

  sock.on('join', (d, ack) => {
    if (typeof ack !== 'function') ack = () => {};
    if (sock.data.room) return ack({ ok: false, error: 'ALREADY IN A ROOM' });
    const code = String((d && d.code) || '').trim();
    if (!ROOM_CODES.includes(code)) return ack({ ok: false, error: 'INVALID ROOM CODE' });
    const room = rooms[code];
    if (room.players.size >= MAX_PLAYERS) return ack({ ok: false, error: 'ROOM IS FULL' });
    let name = String((d && d.name) || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 14);
    if (!name) name = 'Player' + Math.floor(1000 + Math.random() * 9000);
    const p = {
      id: sock.id, name, color: Math.floor(Math.random() * 360), score: 0,
      x: 0, y: 0, z: 24, ry: 0, a: 0, s: 0, last: 0, done: new Set(), lastTree: 0,
    };
    room.players.set(sock.id, p);   // size check + insert happen in one synchronous step
    sock.data.room = code;
    sock.join(room.key);
    ack({
      ok: true, id: sock.id, code, max: MAX_PLAYERS, treeMode: room.treeMode,
      players: [...room.players.values()].map(pub),
      gifts: room.gifts.map(g => [g.x, g.z, g.on]),
    });
    sock.to(room.key).emit('pjoin', pub(p));
    broadcastCounts();
  });

  sock.on('st', d => {
    const room = rooms[sock.data.room]; if (!room || !d) return;
    const p = room.players.get(sock.id); if (!p) return;
    const now = Date.now(); if (now - p.last < 30) return; p.last = now;
    p.x = num(d.x, 120); p.y = num(d.y, 50); p.z = num(d.z, 120);
    p.ry = num(d.r, 7); p.a = num(d.a, 30); p.s = d.s ? 1 : 0;
  });

  sock.on('collect', i => {
    const room = rooms[sock.data.room]; if (!room) return;
    const p = room.players.get(sock.id); if (!p) return;
    const g = room.gifts[i | 0]; if (!g || !g.on) return;
    if (Math.hypot(p.x - g.x, p.z - g.z) > 7) return;      // anti-cheat distance check
    g.on = false; p.score += 10;
    io.to(room.key).emit('gift', { i: g.id, by: p.id, s: p.score });
    setTimeout(() => { g.on = true; io.to(room.key).emit('giftBack', g.id); }, GIFT_RESPAWN_MS);
  });

  sock.on('mission', d => {
    const room = rooms[sock.data.room]; if (!room || !d) return;
    const p = room.players.get(sock.id); if (!p) return;
    const pts = MISSION_POINTS[d.id];
    if (!pts || p.done.has(d.id)) return;
    p.done.add(d.id); p.score += pts;
    io.to(room.key).emit('scores', { [p.id]: p.score });
  });

  sock.on('tree', () => {
    const room = rooms[sock.data.room]; if (!room) return;
    const p = room.players.get(sock.id); if (!p) return;
    const now = Date.now(); if (now - p.lastTree < 800) return; p.lastTree = now;
    room.treeMode = (room.treeMode + 1) % 4;
    io.to(room.key).emit('tree', room.treeMode);
  });

  sock.on('leave', () => leave(sock));
  sock.on('disconnect', () => leave(sock));    // frees the slot automatically
});

// 10 snapshots per second per room, only to that room
setInterval(() => {
  for (const code of ROOM_CODES) {
    const room = rooms[code];
    if (room.players.size < 2) continue;
    const snap = [...room.players.values()].map(p => [p.id,
      +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.ry.toFixed(2), +p.a.toFixed(1), p.s]);
    io.to(room.key).volatile.emit('snap', snap);
  }
}, 100);

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log('Christmas City RP running on port ' + PORT));
