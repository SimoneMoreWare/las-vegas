// What someone trying to break the game would do. Its own server, with room for only 30 tables.
const test = require('node:test'), assert = require('node:assert'), { spawn } = require('node:child_process'), path = require('node:path'), net = require('node:net'), fs = require('node:fs');
const { Game, botMove, botPass } = require('../public/engine.js');
const PORT = 3912, URL_ = `http://127.0.0.1:${PORT}`, table = { name: 'Ann', ante: 10, stack: 1000 };
let child, errors = '';
test.before(async () => {
  child = spawn(process.execPath, [path.join(__dirname, '../server.js')], { env: { ...process.env, PORT, CLIENT_IP_HEADER: 'x-test-ip', BOT_MS: 5, REVEAL_MS: 5, MAX_ROOMS: 30, HOST_AWAY_MS: 300, OWNER_AWAY_MS: 900, GOODBYE_MS: 60 }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stderr.on('data', d => errors += d);
  await new Promise((ok, no) => { child.stdout.once('data', ok); child.once('exit', no); });
});
test.after(() => child.kill());
const call = (name, body, ip, headers) => fetch(`${URL_}/api/${name}`, { method: 'POST', headers: { ...headers, ...ip && { 'x-test-ip': ip } }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const post = async (...a) => { const r = await call(...a); return { status: r.status, ...await r.json() }; };
const wait = ms => new Promise(r => setTimeout(r, ms));

test('hidden cards never leave the game, in any phase or version of the rules', () => {
  const pick = a => a[Math.floor(Math.random() * a.length)], flag = () => Math.random() < .5, key = c => c.r + '-' + c.s;
  const cardsIn = (x, out = []) => { if (x && typeof x === 'object') { if ('r' in x && 's' in x) out.push(key(x)); for (const k in x) cardsIn(x[k], out); } return out; };
  let views = 0;
  for (let n = 0; n < 120; n++) {
    const hand = pick([3, 4, 5]), board = pick([3, 4, 5, 6]);
    const g = new Game({ ante: 10, stack: 500, randInt: m => Math.floor(Math.random() * m), rules: { hand, board, open: pick([0, 1, 2]), limit: pick(['none', 'pot', 'fixed']), pass: flag(), faces: flag(), unpaired: flag(), twoWinners: flag(), oneAce: flag(), rebuy: true } });
    for (const id of ['a', 'b', 'c', 'd']) g.add(id, id);
    const check = () => {
      for (const me of g.players) {
        const may = new Set([...me.cards, ...g.board.slice(0, g.shown)].map(key));
        for (const p of g.players) for (const c of p.cards) if (c.gone || g.phase === 'end' && g.result.showdown && !p.folded) may.add(key(c));
        for (const c of cardsIn(g.view(me.id))) assert.ok(may.has(c), `${c} shown to ${me.id} in ${g.phase}`);
        views++;
      }
      if (g.running) assert.deepEqual(cardsIn(g.stats()), []);
    };
    g.start(); check();
    while (g.running) {
      if (g.phase === 'pass') g.give(g.live.find(p => !p.give).id, botPass(g.view(g.live.find(p => !p.give).id)));
      else if (g.phase === 'reveal') g.reveal();
      else { const m = botMove(g.view(g.turn)); g.act(g.turn, m.type, m.to); }
      check();
    }
    const folded = g.players.filter(p => p.folded).flatMap(p => p.cards.filter(c => !c.gone).map(key));
    const seen = cardsIn(g.stats().history.map(h => h.hands)); for (const c of folded) assert.ok(!seen.includes(c), 'a folded hand in the history');
  }
  assert.ok(views > 1500);
});
test('hostile input gets a clean refusal and never breaks the server', async () => {
  const values = [null, true, -1, 1e99, '__proto__', 'constructor', [], {}, ['a'], { toString: 1 }, { length: 1e9 }, '<img src=x onerror=1>', 0.1, '1e3'];
  const keys = ['name', 'ante', 'stack', 'rules', 'code', 'token', 'kind', 'type', 'to', 'pick', 'seq', 'on', 'id', 'level'];
  const seat = await post('create', table, '1.0.0.1'), full = { ...table, ...seat, seq: 1 }; delete full.status;
  for (const name of ['create', 'join', 'stream', 'react', 'check', 'act', 'restart', 'start', 'bot', 'pause', 'lock', 'recode', 'ante', 'kick', 'stats', 'rebuy'])
    await Promise.all(keys.flatMap((k, i) => values.map(async (v, j) => {
      const r = await call(name, { ...full, [k]: v }, `2.${name.length}.${i}.${j}`); assert.notEqual(r.status, 500, `${name} ${k} ${JSON.stringify(v)}`); await r.body.cancel();
    })));
  for (const raw of ['', 'null', '[]', '1', '{']) assert.equal((await call('join', raw, '1.0.0.2')).status, 400);
  const ask = line => new Promise(ok => { const s = net.connect(PORT, '127.0.0.1', () => s.end(`${line} HTTP/1.1\r\nhost: x\r\nconnection: close\r\n\r\n`)); let o = ''; s.on('data', d => o += d); s.on('close', () => ok(o.split(' ')[1])); });
  for (const p of ['//', 'http://[', '/../server.js', '/%2e%2e/server.js', '/api/__proto__', '/__proto__', '/fonts/../../server.js']) assert.equal(await ask('GET ' + p), '404', p);
  assert.equal(errors, '');
});
test('pages say what browsers may load, and load nothing from elsewhere', async () => {
  const r = await fetch(URL_), h = r.headers, page = await r.text(), csp = h.get('content-security-policy');
  assert.match(csp, /default-src 'none'; script-src 'self';/); assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(h.get('x-frame-options'), 'DENY'); assert.ok(h.get('strict-transport-security'));
  assert.doesNotMatch(page, /<script>|\son\w+=|(src|<link[^>]*href)="https?:/);
  const css = fs.readFileSync(path.join(__dirname, '../public/style.css'), 'utf8');
  for (const [, u] of css.matchAll(/url\(["']?([^)"']+)/g)) if (!/^(data:|#)/.test(u)) assert.equal((await fetch(`${URL_}/${u}`)).status, 200, u);
  assert.equal((await fetch(URL_, { method: 'HEAD' })).status, 200);
});
test('another site cannot make a visitor create tables', async () => {
  assert.equal((await call('create', table, '3.0.0.1', { 'sec-fetch-site': 'cross-site' })).status, 403);
});
test('one seat holds few streams, and the newest one works', async () => {
  const seat = await post('create', table, '4.0.0.1'), stop = new AbortController(); let ended = 0, last = '';
  for (let i = 0; i < 12; i++) { const r = await fetch(`${URL_}/api/stream`, { method: 'POST', headers: { 'x-test-ip': '4.0.0.1' }, body: JSON.stringify(seat), signal: stop.signal }); (async () => { for await (const c of r.body) if (i === 11) last += Buffer.from(c); })().catch(() => {}).finally(() => ended++); }
  await wait(150);
  assert.equal(ended, 8); assert.match(last, /^data: /); stop.abort();
});
test('too many requests from one address are stopped, others go on', async () => {
  const all = await Promise.all(Array.from({ length: 320 }, () => post('check', {}, '5.0.0.1')));
  assert.equal(all.filter(r => r.status === 429).length, 20);
  assert.equal((await post('check', {}, '5.0.0.2')).status, 404);
});
test('empty tables cannot fill the server, and open ones are not pushed out', async () => {
  const seat = await post('create', table, '6.0.0.1'), stop = new AbortController();
  const r = await fetch(`${URL_}/api/stream`, { method: 'POST', body: JSON.stringify(seat), signal: stop.signal }); r.body.pipeTo(new WritableStream()).catch(() => {});
  for (let i = 0; i < 80; i++) assert.equal((await post('create', table, `7.0.${i}.1`)).status, 200);
  assert.equal((await post('check', seat)).status, 200); stop.abort();
});
test('a removed player cannot come back to a locked table or with the old code', async () => {
  const host = await post('create', table, '8.0.0.1'), bob = await post('join', { name: 'Bob', code: host.code }, '8.0.0.2'), eve = await post('join', { name: 'Eve', code: host.code }, '8.0.0.3');
  const last = async seat => { const from = (await call('stream', seat, '8.0.0.9')).body.getReader(), { value } = await from.read(); await from.cancel(); return JSON.parse(Buffer.from(value).toString().split('\n')[0].slice(6)); };
  const hostKeeps = await call('stream', host, '8.0.0.1'); hostKeeps.body.pipeTo(new WritableStream()).catch(() => {});
  for (const n of ['lock', 'recode']) assert.equal((await post(n, { ...bob, on: true })).status, 403);
  await post('kick', { ...host, id: (await last(host)).players.find(p => p.name === 'Eve').id });
  assert.equal((await post('check', eve)).status, 404);
  await post('lock', { ...host, on: true });
  assert.deepEqual(await post('join', { name: 'Eve', code: host.code }, '8.0.0.3'), { status: 403, error: 'locked' });
  assert.equal((await post('check', bob)).status, 200);
  await post('recode', host); await post('lock', { ...host, on: false });
  assert.equal((await post('join', { name: 'Eve', code: host.code }, '8.0.0.3')).error, 'no_table');
  const s = await last(bob); // Bob still holds the old code
  assert.notEqual(s.code, host.code); assert.equal(s.locked, false); assert.deepEqual(s.players.map(p => p.name), ['Ann', 'Bob']);
  assert.equal((await post('join', { name: 'Dan', code: s.code }, '8.0.0.4')).status, 200);
});
test('the host role survives a short drop, passes on after a long one, and returns to the maker', async () => {
  const open = async seat => { const stop = new AbortController(), r = await fetch(`${URL_}/api/stream`, { method: 'POST', body: JSON.stringify(seat), signal: stop.signal }), o = { cut: () => stop.abort() }; (async () => { for await (const c of r.body) for (const l of Buffer.from(c).toString().split('\n')) if (l.startsWith('data: {')) o.s = JSON.parse(l.slice(6)); })().catch(() => {}); await wait(60); return o; };
  const ann = await post('create', table, '9.0.0.1'), bob = await post('join', { name: 'Bob', code: ann.code }, '9.0.0.2');
  const b = await open(bob), host = () => b.s.players.find(p => p.id === b.s.host).name;
  assert.equal(host(), 'Ann'); // just made, page still opening
  let a = await open(ann); const id = a.s.me;
  a.cut(); await wait(80); assert.equal(host(), 'Ann');
  a = await open(ann); a.cut(); await wait(450); assert.equal(host(), 'Bob');
  assert.equal((await post('kick', { ...bob, id })).status, 400);
  a = await open(ann); assert.equal(host(), 'Ann'); assert.equal((await post('pause', { ...bob, on: true })).status, 403);
  a.cut(); await wait(1000); assert.deepEqual(b.s.keep, []); assert.equal((await post('kick', { ...bob, id })).status, 200); await wait(30); assert.equal(host(), 'Bob');
  b.cut();
  const cat = await post('create', table, '9.0.0.3'), dan = await post('join', { name: 'Dan', code: cat.code }, '9.0.0.4'), d = await open(dan);
  await post('leave', cat); await wait(30); assert.equal(d.s.players.find(p => p.id === d.s.host).name, 'Dan'); d.cut();
});
test('removing a player never wins the host a pot or a tournament', async () => {
  const open = async seat => { const stop = new AbortController(), r = await fetch(`${URL_}/api/stream`, { method: 'POST', body: JSON.stringify(seat), signal: stop.signal }), o = { cut: () => stop.abort() }; (async () => { for await (const c of r.body) { o.text = (o.text || '') + Buffer.from(c); for (const l of Buffer.from(c).toString().split('\n')) if (l.startsWith('data: {')) o.s = JSON.parse(l.slice(6)); } })().catch(() => {}); await wait(60); return o; };
  for (const rebuy of [true, false]) {
    const ann = await post('create', { ...table, rules: { rebuy } }, '9.1.0.1'), bob = await post('join', { name: 'Bob', code: ann.code }, '9.1.0.2');
    const a = await open(ann), b = await open(bob), id = b.s.me, play = async () => { for (let i = 0; i < 60 && a.s.phase !== 'end'; i++) { const who = a.s.turn === a.s.me ? [ann, a] : [bob, b]; if (a.s.phase === 'bet') await post('act', { ...who[0], seq: a.s.turnSeq, type: who[1].s.options?.toCall ? 'call' : 'check' }); await wait(12); } };
    await post('start', ann); await wait(30);
    const r = await post('kick', { ...ann, id });
    if (!rebuy) { assert.equal(r.status, 400); b.cut(); await wait(1000); assert.equal((await post('kick', { ...ann, id })).status, 200); a.cut(); continue; }
    assert.equal(r.status, 200); await wait(30);
    assert.equal(a.s.phase, 'bet'); assert.deepEqual(b.s.leaving, [id]); assert.equal(a.s.players.find(p => p.id === id).folded, false);
    await play(); assert.equal(b.s.phase, 'end'); await wait(120);
    assert.equal(a.s.phase, 'end'); assert.match(b.text, /event: kicked/); assert.equal((await post('check', bob)).status, 404);
    assert.ok(a.s.result.showdown, 'the hand was played to the end'); a.cut();
  }
});
test('in a tournament a troublemaker can be removed, the last rival cannot', async () => {
  const ann = await post('create', { ...table, rules: { rebuy: false } }, '9.2.0.1'), seats = [ann], ids = [];
  for (const name of ['Bob', 'Cat']) seats.push(await post('join', { name, code: ann.code }, '9.2.0.2'));
  const stops = [];
  for (const s of seats) { const stop = new AbortController(), r = await fetch(`${URL_}/api/stream`, { method: 'POST', body: JSON.stringify(s), signal: stop.signal }), from = r.body.getReader(); ids.push(JSON.parse(Buffer.from((await from.read()).value).toString().split('\n')[0].slice(6)).me); (async () => { while (!(await from.read()).done); })().catch(() => {}); stops.push(stop); }
  assert.equal((await post('start', ann)).status, 200);
  assert.equal((await post('kick', { ...ann, id: ids[1] })).status, 200);
  assert.equal((await post('kick', { ...ann, id: ids[2] })).status, 400);
  stops.forEach(s => s.abort());
});
