// Las Vegas server, no dependencies. Moves come in by POST, state goes out as a stream of Server-Sent Events.
// Errors are codes; the page translates them.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { Game, checkRules, botMove, botPass } = require('./public/engine.js');

const PORT = process.env.PORT || 3000;
const TURN_MS = +process.env.TURN_MS || 45000, AWAY_MS = +process.env.AWAY_MS || 12000, REVEAL_MS = +process.env.REVEAL_MS || 1300, BOT_MS = +process.env.BOT_MS || 1200, GOODBYE_MS = +process.env.GOODBYE_MS || 6000;
const EMPTY_ROOM_MS = 30 * 60000, MAX_ROOMS = +process.env.MAX_ROOMS || 500;
// A short drop does not cost the host their role, and whoever made the table gets it back on return.
const HOST_AWAY_MS = +process.env.HOST_AWAY_MS || 30000, OWNER_AWAY_MS = +process.env.OWNER_AWAY_MS || 5 * 60000;
const UNOPENED_MS = 2 * 60000; // a real page opens its table at once
// Each open page holds one stream. An old one may linger when a phone changes network, hence a few per seat.
const SEAT_STREAMS = 4, ADDRESS_STREAMS = 60, MAX_WAITING = 512 * 1024;
// Per address. Friends often share one Wi-Fi address, so only wrong codes are counted tightly.
const WINDOW_MS = 10 * 60000, LIMITS = { create: 20, join: 100, wrong: 20, request: 300 }, REQUEST_MS = 10000;
// Behind a proxy, the header it sets with the visitor's address. Never use one that visitors can set themselves.
const IP_HEADER = (process.env.CLIENT_IP_HEADER || '').toLowerCase();
const REACTIONS = ['clap', 'laugh', 'shock', 'angry', 'luck', 'money'], REACT_MS = 700;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const rooms = new Map(), seats = new Map(); // code -> table, seat key -> table
const fail = (status, m) => { throw Object.assign(new Error(m), { user: true, status }); };
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'], '/engine.js': ['engine.js', 'text/javascript; charset=utf-8'],
  '/text.js': ['text.js', 'text/javascript; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon-180.png': ['icon-180.png', 'image/png'], '/icon-192.png': ['icon-192.png', 'image/png'], '/icon-512.png': ['icon-512.png', 'image/png'],
  '/preview.jpg': ['preview.jpg', 'image/jpeg']
};
for (const f of ['lilita-one', 'lilita-one-ext', 'rubik', 'rubik-ext', 'yellowtail']) FILES[`/fonts/${f}.woff2`] = [`fonts/${f}.woff2`, 'font/woff2', 'public, max-age=31536000'];
// Only our own files may load or run, and no other site may show the game inside its page.
// The styles written in the page (a player's colour, a position on the scale) need 'unsafe-inline'; scripts never do.
const SAFE = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin',
  'strict-transport-security': 'max-age=31536000' // browsers ignore it on plain http, so home networks still work
};

const hits = new Map(); // "kind address" -> {n, until}
function address(req) {
  const ip = IP_HEADER ? req.headers[IP_HEADER] : req.socket.remoteAddress;
  if (!ip) return null; // better no limit than one limit shared by every visitor
  if (!ip.includes(':') || ip.startsWith('::ffff:')) return ip;
  // One IPv6 home owns a whole /64, so count that.
  const [head, tail] = ip.split('::'), a = head.split(':'), b = tail ? tail.split(':') : [];
  return (tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]).slice(0, 4).join(':');
}
const count = (kind, ip) => { const h = hits.get(kind + ' ' + ip); return h && h.until > Date.now() ? h.n : 0; };
const full = (kind, ip) => ip && count(kind, ip) >= LIMITS[kind];
function hit(kind, ip) {
  if (!ip) return;
  const n = count(kind, ip), key = kind + ' ' + ip;
  hits.set(key, { n: n + 1, until: n ? hits.get(key).until : Date.now() + (kind === 'request' ? REQUEST_MS : WINDOW_MS) });
}
const streams = new Map(); // address -> open streams
// A page that stops reading must not fill the memory.
const push = (r, m) => { if (r.writableLength > MAX_WAITING) r.destroy(); else r.write(m); };

class Room {
  constructor(code, ante, stack, rules) {
    this.code = code; this.game = new Game({ ante, stack, rules, randInt: n => crypto.randomInt(n) });
    this.tokens = new Map(); this.streams = new Map(); this.away = new Map(); this.leaving = new Set(); this.owner = this.host = null; // away: player -> since when this.seenSeq = -1; this.paused = this.locked = false; this.emptySince = Date.now();
  }
  join(name) {
    const id = crypto.randomUUID(), token = crypto.randomBytes(24).toString('hex');
    this.game.add(id, name); this.away.set(id, Date.now());
    if (!this.tokens.size) this.owner = this.host = id;
    this.tokens.set(token, id); seats.set(token, this); this.streams.set(id, new Set());
    this.sync();
    return { code: this.code, token };
  }
  leave(id, kicked) {
    this.game.leave(id); this.away.delete(id); this.leaving.delete(id);
    if (this.owner === id) this.owner = null;
    for (const [token, x] of this.tokens) if (x === id) { this.tokens.delete(token); seats.delete(token); }
    for (const r of this.streams.get(id) || []) r.end(kicked ? 'event: kicked\ndata: 1\n\n' : undefined);
    this.streams.delete(id);
  }
  // Removing a player must never win the host a pot or a tournament: a hand in progress is played to its end,
  // and the last two in a tournament can only be removed after being away for a while.
  kick(id) {
    const g = this.game, p = g.get(id);
    if (g.running && p.inHand && !p.folded) this.leaving.add(id); else this.leave(id, true);
  }
  sendOff() { clearTimeout(this.leaveTimer); this.leaveTimer = null; for (const id of this.leaving) this.leave(id, true); }
  awayLong(id) { return Date.now() - (this.away.get(id) ?? Date.now()) >= OWNER_AWAY_MS; }
  get keep() {
    const g = this.game, cup = !g.rules.rebuy && g.hand !== g.from && !g.champion;
    const racing = g.players.filter(p => !p.left && !this.leaving.has(p.id) && p.chips + (g.running ? p.total : 0) > 0);
    return g.players.filter(p => !p.left && (cup && racing.length < 3 && racing.includes(p) || p.id === this.owner) && !this.awayLong(p.id)).map(p => p.id);
  }
  // Call after every change: picks the host, schedules the next step and tells everyone.
  sync() {
    // Time to see how the hand ended, then goodbye.
    if (this.leaving.size && !this.game.running) this.leaveTimer ??= setTimeout(() => { this.sendOff(); this.sync(); }, GOODBYE_MS);
    const g = this.game, now = Date.now(), people = g.players.filter(p => !p.bot && !p.left), here = people.filter(p => p.connected);
    for (const p of g.players) if (g.phase === 'pass' && p.bot && p.inHand && !p.folded && !p.give) g.give(p.id, botPass(g.view(p.id)));
    const gone = id => now - (this.away.get(id) ?? now), host = people.find(p => p.id === this.host);
    if (here.some(p => p.id === this.owner)) this.host = this.owner;
    else if (!host || !host.connected && gone(host.id) >= HOST_AWAY_MS) this.host = (here[0] || host || people[0] || {}).id || null;
    clearTimeout(this.awayTimer);
    const next = [[this.host, HOST_AWAY_MS], ...[...this.away.keys()].map(id => [id, OWNER_AWAY_MS])].filter(([id]) => this.away.has(id)).map(([id, ms]) => ms - gone(id)).filter(ms => ms > 0);
    if (next.length && here.length) this.awayTimer = setTimeout(() => this.sync(), Math.min(...next) + 5);
    clearTimeout(this.timer);
    if (this.paused) this.seenSeq = -1; // a full turn again after the break
    else if (g.phase === 'reveal') this.timer = setTimeout(() => this.step(() => g.reveal()), REVEAL_MS);
    if (this.timed && !this.paused) {
      if (g.turnSeq !== this.seenSeq) { this.seenSeq = g.turnSeq; this.turnStart = now; }
      this.deadline = this.turnStart + TURN_MS;
      const wanted = g.phase === 'bet' ? [g.get(g.turn)] : g.live.filter(p => !p.give);
      if (!wanted.some(p => p.connected)) this.deadline = Math.min(this.deadline, now + AWAY_MS);
      const bot = g.phase === 'bet' && g.get(g.turn).bot;
      if (bot) this.timer = setTimeout(() => this.step(() => { const m = botMove(g.view(g.turn), bot); g.act(g.turn, m.type, m.to); }), Math.max(0, this.turnStart + BOT_MS - now));
      else this.timer = setTimeout(() => this.step(() => g.timeout()), Math.max(0, this.deadline - now));
    }
    for (const [id, set] of this.streams) if (set.size) { const m = this.message(id); for (const r of set) push(r, m); }
  }
  get timed() { return this.game.phase === 'bet' || this.game.phase === 'pass'; }
  step(fn) { try { fn(); this.sync(); } catch (e) { console.error(e); } }
  message(id) {
    const g = this.game, left = this.timed && !this.paused ? Math.max(0, this.deadline - Date.now()) : null;
    return 'data: ' + JSON.stringify({ ...g.view(id), code: this.code, host: this.host, owner: this.owner, keep: this.keep, leaving: [...this.leaving], paused: this.paused, locked: this.locked, left, turnMs: TURN_MS }) + '\n\n';
  }
  connect(id, res) {
    const set = this.streams.get(id);
    if (set.size >= SEAT_STREAMS) { const [old] = set; set.delete(old); old.destroy(); }
    set.add(res); this.emptySince = null; this.opened = true; this.away.delete(id); this.game.get(id).connected = true;
    this.sync();
    res.on('close', () => {
      set.delete(res);
      if (set.size || !this.streams.has(id)) return this.checkEmpty();
      this.game.get(id).connected = false; this.away.set(id, Date.now());
      this.sync(); this.checkEmpty();
    });
  }
  react(id, kind) {
    const now = Date.now(), last = (this.reacted ??= new Map()).get(id) || 0;
    if (now - last < REACT_MS) return;
    this.reacted.set(id, now);
    const m = `event: react\ndata: ${JSON.stringify({ id, kind })}\n\n`;
    for (const set of this.streams.values()) for (const r of set) push(r, m);
  }
  checkEmpty() { if (![...this.streams.values()].some(s => s.size)) this.emptySince = Date.now(); }
}

const text = x => typeof x === 'string' ? x : '';
const cleanName = n => {
  n = text(n).replace(/[\p{C}]/gu, '').trim().slice(0, 14);
  return n || fail(400, 'need_name');
};
const findRoom = code => rooms.get(text(code).toUpperCase()) || fail(404, 'no_table');
function auth(b) {
  // Found by the seat's key alone: the code may have changed while this phone was away.
  const room = seats.get(b.token), id = room?.tokens.get(b.token);
  return id ? { room, id } : fail(404, 'not_seated');
}
function authHost(b) {
  const a = auth(b);
  return a.room.host === a.id ? a : fail(403, 'host_only');
}

function close(room) { clearTimeout(room.timer); clearTimeout(room.awayTimer); clearTimeout(room.leaveTimer); rooms.delete(room.code); for (const token of room.tokens.keys()) seats.delete(token); }
function freeCode() {
  let code;
  do code = Array.from({ length: 4 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join(''); while (rooms.has(code));
  return code;
}

const api = {
  create(b, ip) {
    if (full('create', ip)) fail(429, 'slow_down');
    const { ante, stack } = b, name = cleanName(b.name);
    if (!Number.isInteger(ante) || !Number.isInteger(stack) || ante < 1 || stack < ante * 5 || stack > 1e6) fail(400, 'bad_stakes');
    const rules = checkRules(b.rules);
    // When full, tables that nobody ever opened make room for real ones.
    if (rooms.size >= MAX_ROOMS) { const idle = [...rooms.values()].find(r => !r.opened); if (!idle) fail(503, 'too_many_tables'); close(idle); }
    const code = freeCode(), room = new Room(code, ante, stack, rules);
    rooms.set(code, room); hit('create', ip);
    return room.join(name);
  },
  join(b, ip) {
    if (full('wrong', ip) || full('join', ip)) fail(429, 'slow_down');
    const name = cleanName(b.name);
    if (!rooms.has(text(b.code).toUpperCase())) hit('wrong', ip);
    const room = findRoom(b.code);
    hit('join', ip);
    if (room.locked) fail(403, 'locked');
    const seat = room.join(name);
    return seat;
  },
  react(b) {
    const { room, id } = auth(b);
    if (!REACTIONS.includes(b.kind)) fail(400, 'bad_request');
    room.react(id, b.kind); return {};
  },
  check(b) { auth(b); return {}; },
  act(b) {
    const { room, id } = auth(b);
    if (room.paused) fail(409, 'paused');
    if (b.seq !== room.game.turnSeq) fail(409, 'turn_passed');
    if (b.type === 'pass') room.game.give(id, b.pick); else room.game.act(id, b.type, b.to);
    room.sync(); return {};
  },
  restart(b) { const { room } = authHost(b); room.game.restart(); room.sync(); return {}; },
  start(b) {
    const { room } = authHost(b);
    if (room.paused) fail(409, 'paused');
    const g = room.game;
    if (!g.running) room.sendOff();
    if (g.rules.rebuy && !g.running) for (const p of g.players) if (p.bot && !p.chips) g.rebuy(p.id);
    g.start(); room.sync(); return {};
  },
  bot(b) { const { room } = authHost(b); room.game.addBot(crypto.randomUUID(), b.level); room.sync(); return {}; },
  pause(b) { const { room } = authHost(b); room.paused = b.on === true; room.sync(); return {}; },
  lock(b) { const { room } = authHost(b); room.locked = b.on === true; room.sync(); return {}; },
  // Everyone seated stays; the old code and its links stop working.
  recode(b) { const { room } = authHost(b), code = freeCode(); rooms.delete(room.code); room.code = code; rooms.set(code, room); room.sync(); return {}; },
  ante(b) { const { room } = authHost(b); room.game.setAnte(b.ante); room.sync(); return {}; },
  kick(b) {
    const { room, id } = authHost(b);
    if (b.id === id || room.keep.includes(b.id) || !room.game.players.some(p => p.id === b.id && !p.left)) fail(400, 'bad_request');
    room.kick(b.id); room.sync(); return {};
  },
  stats(b) { return auth(b).room.game.stats(); },
  rebuy(b) { const { room, id } = auth(b); room.game.rebuy(id); room.sync(); return {}; },
  leave(b) {
    const { room, id } = auth(b);
    room.leave(id);
    if (room.tokens.size) { room.sync(); room.checkEmpty(); } else close(room);
    return {};
  }
};

const json = (res, status, o) => { res.writeHead(status, { ...SAFE, 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };

function openStream(b, ip, res) {
  const { room, id } = auth(b), n = streams.get(ip) || 0;
  if (ip) {
    if (n >= ADDRESS_STREAMS) fail(429, 'slow_down');
    streams.set(ip, n + 1);
    res.on('close', () => { const left = streams.get(ip) - 1; if (left) streams.set(ip, left); else streams.delete(ip); });
  }
  res.writeHead(200, { ...SAFE, 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
  room.connect(id, res);
}

// Short times to send a request, so that slow ones cannot pile up. Open streams are not affected.
const server = http.createServer({ headersTimeout: 8000, requestTimeout: 10000, connectionsCheckingInterval: 5000 }, async (req, res) => {
  try {
    const where = req.url.split('?')[0];
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (where === '/api/ping') return json(res, 200, { lasvegas: true });
      const f = Object.hasOwn(FILES, where) && FILES[where];
      if (!f) return json(res, 404, { error: 'not_found' });
      res.writeHead(200, { ...SAFE, 'content-type': f[1], 'cache-control': f[2] || 'no-cache' });
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(path.join(__dirname, 'public', f[0])).pipe(res);
    }
    const name = where.replace('/api/', ''), ip = address(req);
    if (req.method !== 'POST' || name !== 'stream' && !Object.hasOwn(api, name)) return json(res, 404, { error: 'not_found' });
    if (req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'bad_request'); // another site's page is asking
    if (full('request', ip)) fail(429, 'slow_down');
    hit('request', ip);
    let body = ''; req.setEncoding('utf8');
    for await (const chunk of req) { body += chunk; if (body.length > 2000) fail(413, 'too_large'); }
    let b; try { b = JSON.parse(body); } catch { fail(400, 'bad_request'); }
    if (!b || typeof b !== 'object') b = {};
    if (name === 'stream') return openStream(b, ip, res);
    json(res, 200, api[name](b, ip));
  } catch (e) {
    if (!e.user) console.error(e);
    if (!res.headersSent) json(res, e.user ? e.status || 400 : 500, { error: e.user ? e.message : 'server_error' });
  }
});

setInterval(() => {
  for (const [k, h] of hits) if (h.until <= Date.now()) hits.delete(k);
  for (const r of rooms.values()) {
    if (r.emptySince && Date.now() - r.emptySince > (r.opened ? EMPTY_ROOM_MS : UNOPENED_MS)) { close(r); continue; }
    for (const set of r.streams.values()) for (const s of set) push(s, ': ping\n\n');
  }
}, 20000).unref();

server.maxConnections = 5000;
server.listen(PORT, () => {
  console.log(`Las Vegas is open at http://localhost:${PORT}`);
  for (const a of Object.values(require('os').networkInterfaces()).flat())
    if (a.family === 'IPv4' && !a.internal) console.log(`From phones on the same Wi-Fi: http://${a.address}:${PORT}`);
});
