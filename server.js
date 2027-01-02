// Las Vegas server, no dependencies. Moves come in by POST, state goes out as a stream of Server-Sent Events.
// Errors are codes; the page translates them.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { Game, checkRules, botMove, botPass } = require('./public/engine.js');

const PORT = process.env.PORT || 3000;
const TURN_MS = +process.env.TURN_MS || 45000, AWAY_MS = +process.env.AWAY_MS || 12000, REVEAL_MS = +process.env.REVEAL_MS || 1300, BOT_MS = +process.env.BOT_MS || 1200;
const EMPTY_ROOM_MS = 30 * 60000, MAX_ROOMS = +process.env.MAX_ROOMS || 500;
// A short drop does not cost the host their role, and whoever made the table gets it back on return.
const HOST_AWAY_MS = +process.env.HOST_AWAY_MS || 30000;
// At a table without a tournament, a seat is freed after this long away.
const SEAT_MS = +process.env.SEAT_MS || 10 * 60000;
// If the host does not deal, or leaves the game paused, after this long anyone can.
const LEAD_MS = +process.env.LEAD_MS || 20000;
const UNOPENED_MS = 2 * 60000; // a real page opens its table at once
// Each open page holds one stream. An old one may linger when a phone changes network, hence a few per seat.
const SEAT_STREAMS = 4, ADDRESS_STREAMS = 60, MAX_WAITING = 512 * 1024;
// Per address. Friends often share one Wi-Fi address, so only wrong codes are counted tightly.
const WINDOW_MS = 10 * 60000, LIMITS = { create: 20, join: 100, wrong: 20, request: 300 }, REQUEST_MS = 10000;
// Behind a proxy, the header it sets with the visitor's address. Never use one that visitors can set themselves.
const IP_HEADER = (process.env.CLIENT_IP_HEADER || '').toLowerCase();
const REACTIONS = ['clap', 'laugh', 'shock', 'angry', 'luck', 'money'], REACT_MS = 700, REACT_MAX = 5, REACT_WINDOW = 10000;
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
    this.tokens = new Map(); this.streams = new Map(); this.owner = this.host = null;
    this.away = new Map(); // player -> since when
    this.seen = new Set(); // players whose page has opened at least once
    this.missed = new Map(); // player -> turns in a row that ran out
    this.leaving = new Set(); // seats the computer plays only until the hand ends
    this.seenSeq = -1; this.paused = this.locked = false; this.emptySince = Date.now();
  }
  join(name) {
    const id = crypto.randomUUID(), token = crypto.randomBytes(24).toString('hex');
    this.game.add(id, name); this.away.set(id, Date.now());
    if (!this.tokens.size) this.owner = this.host = id;
    this.tokens.set(token, id); seats.set(token, this); this.streams.set(id, new Set());
    this.sync();
    return { code: this.code, token };
  }
  // Whoever goes away for good never leaves a hole: the computer plays their hand, or their tournament, to the end.
  leave(id) {
    const g = this.game, p = g.get(id), out = g.cup ? p.chips + (g.running ? p.total : 0) > 0 : g.running && p.inHand && !p.folded;
    if (out) { g.takeOver(id); if (!g.cup) this.leaving.add(id); } else g.leave(id);
    for (const m of [this.away, this.missed, this.seen]) m.delete(id);
    if (this.owner === id) this.owner = null;
    for (const [token, x] of this.tokens) if (x === id) { this.tokens.delete(token); seats.delete(token); }
    for (const r of this.streams.get(id) || []) r.end();
    this.streams.delete(id);
  }
  gone(id) { return Date.now() - (this.away.get(id) ?? Date.now()); }
  // While someone is missing, or lets two turns run out, the computer plays for them. They take over again at any time.
  idle(id) { return (this.missed.get(id) || 0) >= 2; }
  ranOut() {
    const g = this.game;
    for (const p of g.phase === 'bet' ? [g.get(g.turn)] : g.live.filter(p => !p.give)) this.missed.set(p.id, (this.missed.get(p.id) || 0) + 1);
    g.timeout();
  }
  // Call after every change: picks the host, schedules the next step and tells everyone.
  sync() {
    const g = this.game, now = Date.now();
    if (!g.running) { for (const id of this.leaving) g.leave(id); this.leaving.clear(); }
    const inside = () => g.players.filter(p => !p.bot && !p.left), here = inside().filter(p => p.connected);
    if (here.length && !g.running && !g.cup) for (const p of inside()) if (this.gone(p.id) >= (this.seen.has(p.id) ? SEAT_MS : UNOPENED_MS)) this.leave(p.id);
    const people = inside();
    for (const p of people) p.auto = this.seen.has(p.id) && (this.idle(p.id) || this.gone(p.id) >= AWAY_MS);
    for (const p of g.players) if (g.phase === 'pass' && (p.bot || p.auto) && p.inHand && !p.folded && !p.give) g.give(p.id, botPass(g.view(p.id)));
    const host = people.find(p => p.id === this.host);
    if (here.some(p => p.id === this.owner)) this.host = this.owner;
    else if (!host || !host.connected && this.gone(host.id) >= HOST_AWAY_MS) this.host = (here[0] || host || people[0] || {}).id || null;
    // Waiting for the host: dealing the next hand, or ending a break.
    const wait = this.paused ? 'pause' : g.phase === 'end' ? 'deal' + g.hand : null;
    if (wait !== this.wait) { this.wait = wait; this.waitSince = now; }
    this.anyone = !!wait && now - this.waitSince >= LEAD_MS;
    clearTimeout(this.awayTimer);
    const next = [...this.away.keys()].flatMap(id => [AWAY_MS, HOST_AWAY_MS, UNOPENED_MS, SEAT_MS].map(ms => ms - this.gone(id)));
    if (wait) next.push(LEAD_MS - (now - this.waitSince));
    const soon = next.filter(ms => ms > 0);
    if (soon.length && here.length) this.awayTimer = setTimeout(() => this.step(() => {}), Math.min(...soon) + 5);
    clearTimeout(this.timer);
    if (this.paused) this.seenSeq = -1; // a full turn again after the break
    else if (g.phase === 'reveal') this.timer = setTimeout(() => this.step(() => g.reveal()), REVEAL_MS);
    if (this.timed && !this.paused) {
      if (g.turnSeq !== this.seenSeq) { this.seenSeq = g.turnSeq; this.turnStart = now; }
      this.deadline = this.turnStart + TURN_MS;
      const p = g.phase === 'bet' && g.get(g.turn), bot = p && (p.bot || p.auto && 'normal');
      if (bot) this.timer = setTimeout(() => this.step(() => { const m = botMove(g.view(g.turn), bot); g.act(g.turn, m.type, m.to); }), Math.max(0, this.turnStart + BOT_MS - now));
      else this.timer = setTimeout(() => this.step(() => this.ranOut()), Math.max(0, this.deadline - now));
    }
    for (const [id, set] of this.streams) if (set.size) { const m = this.message(id); for (const r of set) push(r, m); }
  }
  get timed() { return this.game.phase === 'bet' || this.game.phase === 'pass'; }
  step(fn) { try { fn(); this.sync(); } catch (e) { console.error(e); } }
  message(id) {
    const g = this.game, left = this.timed && !this.paused ? Math.max(0, this.deadline - Date.now()) : null;
    return 'data: ' + JSON.stringify({ ...g.view(id), code: this.code, host: this.host, anyone: this.anyone, cup: g.cup, paused: this.paused, locked: this.locked, left, turnMs: TURN_MS }) + '\n\n';
  }
  connect(id, res) {
    const set = this.streams.get(id);
    if (set.size >= SEAT_STREAMS) { const [old] = set; set.delete(old); old.destroy(); }
    const back = this.game.get(id).auto && !this.idle(id);
    set.add(res); this.emptySince = null; this.opened = true; this.seen.add(id); this.away.delete(id); this.game.get(id).connected = true;
    this.sync();
    if (back) push(res, 'event: stood\ndata: 1\n\n');
    res.on('close', () => {
      set.delete(res);
      if (set.size || !this.streams.has(id)) return this.checkEmpty();
      this.game.get(id).connected = false; this.away.set(id, Date.now());
      this.sync(); this.checkEmpty();
    });
  }
  react(id, kind) {
    const now = Date.now(), past = ((this.reacted ??= new Map()).get(id) || []).filter(x => now - x < REACT_WINDOW);
    if (now - past.at(-1) < REACT_MS || past.length >= REACT_MAX) return;
    this.reacted.set(id, [...past, now]);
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

// What keeps the game going. After a while it no longer depends on the host.
function authLead(b) {
  const a = auth(b);
  return a.room.anyone || a.room.host === a.id ? a : fail(403, 'host_only');
}
function close(room) { clearTimeout(room.timer); clearTimeout(room.awayTimer); rooms.delete(room.code); for (const token of room.tokens.keys()) seats.delete(token); }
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
    if (room.missed.delete(id)) room.sync();
    if (b.seq !== room.game.turnSeq) fail(409, 'turn_passed');
    if (b.type === 'pass') room.game.give(id, b.pick); else room.game.act(id, b.type, b.to);
    room.sync(); return {};
  },
  // Back at the phone after the computer played for a while.
  back(b) { const { room, id } = auth(b); room.missed.delete(id); room.sync(); return {}; },
  restart(b) { const { room } = authLead(b); room.game.restart(); room.sync(); return {}; },
  start(b) {
    const { room } = authLead(b);
    if (room.paused) fail(409, 'paused');
    const g = room.game;
    if (g.rules.rebuy && !g.running) for (const p of g.players) if (p.bot && !p.chips) g.rebuy(p.id);
    g.start(); room.sync(); return {};
  },
  bot(b) { const { room } = authHost(b); room.game.addBot(crypto.randomUUID(), b.level); room.sync(); return {}; },
  // One break per hand, so it cannot be used to annoy.
  pause(b) {
    const { room } = b.on === true ? authHost(b) : authLead(b), { hand } = room.game;
    if (b.on === true && !room.paused) { if (room.broke === hand) fail(409, 'one_pause'); room.broke = hand; }
    if (b.on === true) room.pausedAt ??= Date.now();
    else if (room.pausedAt) { room.game.began += Date.now() - room.pausedAt; room.pausedAt = null; } // a break does not raise the ante
    room.paused = b.on === true; room.sync(); return {};
  },
  lock(b) { const { room } = authHost(b); room.locked = b.on === true; room.sync(); return {}; },
  // Everyone seated stays; the old code and its links stop working.
  recode(b) { const { room } = authHost(b), code = freeCode(); rooms.delete(room.code); room.code = code; rooms.set(code, room); room.sync(); return {}; },
  ante(b) { const { room } = authHost(b); room.game.setAnte(b.ante); room.sync(); return {}; },
  // Only computer players. Nobody can remove a person, and during a tournament nobody can remove a rival at all.
  unbot(b) {
    const { room } = authHost(b), g = room.game, p = g.get(b.id);
    if (!p?.bot || p.left || g.cup) fail(400, 'bad_request');
    if (g.running && p.inHand && !p.folded) room.leaving.add(p.id); else g.leave(p.id);
    room.sync(); return {};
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
