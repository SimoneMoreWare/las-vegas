// Las Vegas server, no dependencies. Moves come in by POST, state goes out by Server-Sent Events.
// Errors are codes; the page translates them.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { Game } = require('./public/engine.js');

const PORT = process.env.PORT || 3000;
const TURN_MS = +process.env.TURN_MS || 45000, AWAY_MS = +process.env.AWAY_MS || 12000, REVEAL_MS = +process.env.REVEAL_MS || 1300;
const EMPTY_ROOM_MS = 30 * 60000, MAX_ROOMS = 500;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const rooms = new Map();
const fail = (status, m) => { throw Object.assign(new Error(m), { user: true, status }); };
const FILES = { '/': ['index.html', 'text/html'], '/engine.js': ['engine.js', 'text/javascript'] };

class Room {
  constructor(code, ante, stack) {
    this.code = code; this.game = new Game({ ante, stack, randInt: n => crypto.randomInt(n) });
    this.tokens = new Map(); this.streams = new Map(); this.host = null; this.seenSeq = -1; this.emptySince = Date.now();
  }
  join(name) {
    const id = crypto.randomUUID(), token = crypto.randomBytes(24).toString('hex');
    this.game.add(id, name);
    this.tokens.set(token, id); this.streams.set(id, new Set());
    this.sync();
    return { code: this.code, token };
  }
  leave(token, id) {
    this.game.leave(id); this.tokens.delete(token);
    for (const r of this.streams.get(id) || []) r.end();
    this.streams.delete(id);
  }
  // Call after every change: picks the host, schedules the next step and tells everyone.
  sync() {
    const g = this.game, now = Date.now(), here = g.players.filter(p => p.connected && !p.left);
    if (!here.some(p => p.id === this.host)) this.host = (here[0] || g.players[0] || {}).id || null;
    clearTimeout(this.timer);
    if (g.phase === 'reveal') this.timer = setTimeout(() => this.step(() => g.reveal()), REVEAL_MS);
    if (g.phase === 'bet') {
      if (g.turnSeq !== this.seenSeq) { this.seenSeq = g.turnSeq; this.turnStart = now; }
      this.deadline = this.turnStart + TURN_MS;
      if (!g.get(g.turn).connected) this.deadline = Math.min(this.deadline, now + AWAY_MS);
      this.timer = setTimeout(() => this.step(() => g.timeout()), Math.max(0, this.deadline - now));
    }
    for (const [id, set] of this.streams) if (set.size) { const m = this.message(id); for (const r of set) r.write(m); }
  }
  step(fn) { try { fn(); this.sync(); } catch (e) { console.error(e); } }
  message(id) {
    const g = this.game, left = g.phase === 'bet' ? Math.max(0, this.deadline - Date.now()) : null;
    return 'data: ' + JSON.stringify({ ...g.view(id), code: this.code, host: this.host, left, turnMs: TURN_MS }) + '\n\n';
  }
  connect(id, res) {
    const set = this.streams.get(id);
    set.add(res); this.emptySince = null; this.game.get(id).connected = true;
    this.sync();
    res.on('close', () => {
      set.delete(res);
      if (set.size || !this.streams.has(id)) return this.checkEmpty();
      this.game.get(id).connected = false;
      this.sync(); this.checkEmpty();
    });
  }
  checkEmpty() { if (![...this.streams.values()].some(s => s.size)) this.emptySince = Date.now(); }
}

const cleanName = n => {
  n = String(n ?? '').replace(/[\p{C}]/gu, '').trim().slice(0, 14);
  return n || fail(400, 'need_name');
};
const findRoom = code => rooms.get(String(code ?? '').toUpperCase()) || fail(404, 'no_table');
function auth(b) {
  const room = findRoom(b.code), id = room.tokens.get(b.token);
  return id ? { room, id } : fail(404, 'not_seated');
}

const api = {
  create(b) {
    if (rooms.size >= MAX_ROOMS) fail(503, 'too_many_tables');
    const ante = Number(b.ante), stack = Number(b.stack), name = cleanName(b.name);
    if (!Number.isInteger(ante) || !Number.isInteger(stack) || ante < 1 || stack < ante * 5 || stack > 1e6) fail(400, 'bad_stakes');
    let code;
    do code = Array.from({ length: 4 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join(''); while (rooms.has(code));
    const room = new Room(code, ante, stack);
    rooms.set(code, room);
    return room.join(name);
  },
  join(b) { return findRoom(b.code).join(cleanName(b.name)); },
  check(b) { auth(b); return {}; },
  act(b) {
    const { room, id } = auth(b);
    if (b.seq !== room.game.turnSeq) fail(409, 'turn_passed');
    room.game.act(id, b.type, b.to); room.sync(); return {};
  },
  start(b) {
    const { room, id } = auth(b);
    if (room.host !== id) fail(403, 'host_only');
    room.game.start(); room.sync(); return {};
  },
  rebuy(b) { const { room, id } = auth(b); room.game.rebuy(id); room.sync(); return {}; },
  leave(b) {
    const { room, id } = auth(b);
    room.leave(b.token, id);
    if (room.tokens.size) { room.sync(); room.checkEmpty(); } else { clearTimeout(room.timer); rooms.delete(room.code); }
    return {};
  }
};

const json = (res, status, o) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET') {
      if (url.pathname === '/api/ping') return json(res, 200, { lasvegas: true });
      if (url.pathname === '/api/stream') {
        const { room, id } = auth({ code: url.searchParams.get('code'), token: url.searchParams.get('token') });
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
        return room.connect(id, res);
      }
      const f = Object.hasOwn(FILES, url.pathname) && FILES[url.pathname];
      if (!f) return json(res, 404, { error: 'not_found' });
      res.writeHead(200, { 'content-type': f[1] + '; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
      return fs.createReadStream(path.join(__dirname, 'public', f[0])).pipe(res);
    }
    const name = url.pathname.replace('/api/', '');
    if (req.method !== 'POST' || !Object.hasOwn(api, name)) return json(res, 404, { error: 'not_found' });
    let body = '';
    for await (const chunk of req) { body += chunk; if (body.length > 2000) fail(413, 'too_large'); }
    let b; try { b = JSON.parse(body); } catch { fail(400, 'bad_request'); }
    json(res, 200, api[name](b && typeof b === 'object' ? b : {}));
  } catch (e) {
    if (!e.user) console.error(e);
    if (!res.headersSent) json(res, e.user ? e.status || 400 : 500, { error: e.user ? e.message : 'server_error' });
  }
});

setInterval(() => {
  for (const [code, r] of rooms) {
    if (r.emptySince && Date.now() - r.emptySince > EMPTY_ROOM_MS) { clearTimeout(r.timer); rooms.delete(code); continue; }
    for (const set of r.streams.values()) for (const s of set) s.write(': ping\n\n');
  }
}, 20000).unref();

server.listen(PORT, () => {
  console.log(`Las Vegas is open at http://localhost:${PORT}`);
  for (const a of Object.values(require('os').networkInterfaces()).flat())
    if (a.family === 'IPv4' && !a.internal) console.log(`From phones on the same Wi-Fi: http://${a.address}:${PORT}`);
});
