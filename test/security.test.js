// What someone trying to break the game would do. Its own server, with room for only 30 tables.
const test = require('node:test'), assert = require('node:assert'), { spawn } = require('node:child_process'), path = require('node:path'), net = require('node:net'), fs = require('node:fs');
const { Game, botMove, botPass } = require('../public/engine.js');
const PORT = 3912, URL_ = `http://127.0.0.1:${PORT}`, table = { name: 'Ann', ante: 10, stack: 1000 };
let child, errors = '';
test.before(async () => {
  child = spawn(process.execPath, [path.join(__dirname, '../server.js')], { env: { ...process.env, PORT, CLIENT_IP_HEADER: 'x-test-ip', BOT_MS: 5, REVEAL_MS: 5, MAX_ROOMS: 30, HOST_AWAY_MS: 300, AWAY_MS: 150, TURN_MS: 400, LEAD_MS: 500, SEAT_MS: 900 }, stdio: ['ignore', 'pipe', 'pipe'] });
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
  for (const name of ['create', 'join', 'stream', 'react', 'check', 'act', 'restart', 'start', 'bot', 'pause', 'lock', 'recode', 'ante', 'unbot', 'back', 'stats', 'rebuy'])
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
const open = async seat => {
  const stop = new AbortController(), r = await fetch(`${URL_}/api/stream`, { method: 'POST', body: JSON.stringify(seat), signal: stop.signal }), o = { text: '', cut: () => stop.abort() };
  (async () => { for await (const c of r.body) { const x = Buffer.from(c).toString(); o.text += x; for (const l of x.split('\n')) if (l.startsWith('data: {"rules')) o.s = JSON.parse(l.slice(6)); } })().catch(() => {});
  await wait(40); return o;
};
const until = async (f, ms = 4000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(10)) if (f()) return true; return false; };
const named = (o, name) => o.s.players.find(p => p.name === name), hostOf = o => o.s.players.find(p => p.id === o.s.host)?.name;
const move = (seat, o) => post('act', { ...seat, seq: o.s.turnSeq, type: o.s.options?.toCall ? 'call' : 'check' });

test('a locked table and a new code keep strangers out, and everyone seated in', async () => {
  const ann = await post('create', table, '8.0.0.1'), bob = await post('join', { name: 'Bob', code: ann.code }, '8.0.0.2'), a = await open(ann);
  assert.equal(a.s.paused, false); assert.equal(a.s.locked, false);
  for (const n of ['lock', 'recode']) assert.equal((await post(n, { ...bob, on: true })).status, 403);
  await post('lock', { ...ann, on: true });
  assert.deepEqual(await post('join', { name: 'Eve', code: ann.code }, '8.0.0.3'), { status: 403, error: 'locked' });
  await post('recode', ann); await post('lock', { ...ann, on: false });
  assert.equal((await post('join', { name: 'Eve', code: ann.code }, '8.0.0.3')).error, 'no_table');
  const b = await open(bob); // Bob still holds the old code
  assert.notEqual(b.s.code, ann.code); assert.deepEqual(b.s.players.map(p => p.name), ['Ann', 'Bob']);
  assert.equal((await post('join', { name: 'Dan', code: b.s.code }, '8.0.0.4')).status, 200); a.cut(); b.cut();
});
test('the host role survives a short drop, passes on after a long one, and returns to the maker', async () => {
  const ann = await post('create', table, '9.0.0.1'), bob = await post('join', { name: 'Bob', code: ann.code }, '9.0.0.2'), b = await open(bob);
  assert.equal(hostOf(b), 'Ann');
  let a = await open(ann); a.cut(); await wait(60); assert.equal(hostOf(b), 'Ann');
  a = await open(ann); a.cut(); await wait(420); assert.equal(hostOf(b), 'Bob');
  a = await open(ann); assert.equal(hostOf(b), 'Ann'); assert.equal((await post('pause', { ...bob, on: true })).status, 403);
  await post('leave', ann); await wait(30); assert.equal(hostOf(b), 'Bob'); b.cut();
});
test('the computer plays for a missing player, who takes over again on return', async () => {
  const ann = await post('create', { ...table, rules: { rebuy: false } }, '9.1.0.1'), bob = await post('join', { name: 'Bob', code: ann.code }, '9.1.0.2');
  const a = await open(ann); let b = await open(bob); await post('start', ann); await wait(30); b.cut();
  const play = async () => { for (const t = Date.now(); a.s.phase !== 'end' && Date.now() - t < 5000; await wait(8)) if (a.s.options) await move(ann, a); };
  await play(); assert.equal(a.s.phase, 'end'); assert.equal(named(a, 'Bob').auto, true);
  const hand = a.s.hand; assert.equal((await post('start', ann)).status, 200); assert.ok(await until(() => a.s.hand > hand)); // dealt in, though away
  assert.equal(named(a, 'Bob').inHand, true);
  b = await open(bob); assert.ok(await until(() => /event: stood/.test(b.text) && !named(a, 'Bob').auto)); a.cut(); b.cut();
});
test('someone who lets two turns run out is replaced until they say they are back', async () => {
  const ann = await post('create', { ...table, rules: { rebuy: false } }, '9.2.0.1'), bob = await post('join', { name: 'Bob', code: ann.code }, '9.2.0.2'), a = await open(ann), b = await open(bob);
  const t = Date.now(); await post('start', ann);
  while (!named(a, 'Bob').auto && Date.now() - t < 9000) { if (a.s.options) await move(ann, a); else if (a.s.phase === 'end') await post('start', ann); await wait(8); }
  assert.ok(await until(() => named(b, 'Bob').auto)); assert.equal(named(b, 'Bob').connected, true);
  await post('back', bob); assert.ok(await until(() => !named(a, 'Bob').auto)); a.cut(); b.cut();
});
test('leaving a tournament hands the seat to the computer, without touching the result of who left', async () => {
  const ann = await post('create', { ...table, rules: { rebuy: false } }, '9.3.0.1'), bob = await post('join', { name: 'Bob', code: ann.code }, '9.3.0.2'), a = await open(ann), b = await open(bob);
  await post('start', ann); await wait(30); await post('leave', bob);
  assert.ok(await until(() => named(a, 'Bob').bot === 'normal')); assert.equal(a.s.champion, null); assert.equal((await post('check', bob)).status, 404);
  assert.equal((await post('unbot', { ...ann, id: named(a, 'Bob').id })).status, 400); // a rival cannot be removed
  assert.equal((await post('ante', { ...ann, ante: 200 })).error, 'ante_fixed');
  for (const t = Date.now(); a.s.phase !== 'end' && Date.now() - t < 5000; await wait(8)) if (a.s.options) await move(ann, a);
  const { scores } = await post('stats', ann), left = scores.find(p => p.left);
  assert.equal(left.name, 'Bob'); assert.equal(left.net, -table.ante); // the ante is lost, what the computer wins is not theirs
  assert.equal(scores.reduce((x, p) => x + p.net, 0), 0); a.cut(); b.cut();
});
test('without a tournament the computer only finishes the hand, and long absences free the seat', async () => {
  const ann = await post('create', { ...table, rules: { rebuy: true } }, '9.4.0.1'), a = await open(ann), seats = [];
  for (const name of ['Bob', 'Cat']) { const s = await post('join', { name, code: ann.code }, '9.4.0.2'); seats.push([s, await open(s)]); }
  await post('start', ann); await wait(30); await post('leave', seats[0][0]); assert.ok(await until(() => named(a, 'Bob').bot === 'normal'));
  seats[1][1].cut();
  for (const t = Date.now(); a.s.phase !== 'end' && Date.now() - t < 5000; await wait(8)) if (a.s.options) await move(ann, a);
  assert.equal(named(a, 'Bob'), undefined); assert.ok(named(a, 'Cat'));
  assert.ok(await until(() => !named(a, 'Cat'), 1500)); a.cut();
});
test('a host who does nothing cannot hold the table up', async () => {
  const ann = await post('create', { ...table, rules: { rebuy: true } }, '9.5.0.1'), bob = await post('join', { name: 'Bob', code: ann.code }, '9.5.0.2'), a = await open(ann), b = await open(bob);
  await post('start', ann); await post('pause', { ...ann, on: true }); await wait(30);
  assert.equal((await post('pause', { ...bob, on: false })).status, 403); assert.ok(await until(() => b.s.anyone, 1500));
  assert.equal((await post('pause', { ...bob, on: false })).status, 200); await wait(20);
  for (const [s, o] of [[ann, a], [bob, b]]) await post('act', { ...s, seq: o.s.turnSeq, type: 'fold' });
  assert.ok(await until(() => b.s.phase === 'end')); assert.equal((await post('start', bob)).status, 403);
  assert.ok(await until(() => b.s.anyone, 1500)); assert.equal((await post('start', bob)).status, 200); a.cut(); b.cut();
});
