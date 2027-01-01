const test = require('node:test'), assert = require('node:assert'), { spawn } = require('node:child_process'), path = require('node:path');
const PORT = 3911, URL_ = `http://127.0.0.1:${PORT}`;
let child;
test.before(async () => {
  child = spawn(process.execPath, [path.join(__dirname, '../server.js')], { env: { ...process.env, PORT, CLIENT_IP_HEADER: 'x-test-ip' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => { child.stdout.once('data', ok); child.once('exit', no); });
});
test.after(() => child.kill());
const post = async (name, body, ip) => {
  const r = await fetch(`${URL_}/api/${name}`, { method: 'POST', headers: ip ? { 'x-test-ip': ip } : {}, body: JSON.stringify(body) });
  return { status: r.status, ...await r.json() };
};
const table = { name: 'Ann', ante: 10, stack: 1000 };

test('wrong codes are limited per address, even for a code that exists', async () => {
  const { code } = await post('create', table, '1.1.1.1');
  for (let i = 0; i < 20; i++) assert.equal((await post('join', { name: 'Bob', code: '0000' }, '2.2.2.2')).status, 404);
  assert.deepEqual(await post('join', { name: 'Bob', code }, '2.2.2.2'), { status: 429, error: 'slow_down' });
  assert.equal((await post('join', { name: 'Bob', code }, '3.3.3.3')).status, 200);
});
test('creating tables is limited per address', async () => {
  for (let i = 0; i < 20; i++) assert.equal((await post('create', table, '4.4.4.4')).status, 200);
  assert.equal((await post('create', table, '4.4.4.4')).status, 429);
});
test('IPv6 addresses in one /64 count together', async () => {
  for (let i = 1; i <= 20; i++) await post('join', { name: 'Bob', code: '0000' }, `2001:db8::${i}`);
  assert.equal((await post('join', { name: 'Bob', code: '0000' }, '2001:db8:0:0:9:9:9:9')).status, 429);
  assert.equal((await post('join', { name: 'Bob', code: '0000' }, '2001:db8:0:1::1')).status, 404);
});
test('without an address nobody is locked out', async () => {
  for (let i = 0; i < 25; i++) assert.equal((await post('join', { name: 'Bob', code: '0000' })).status, 404);
});
test('a bad token does not reveal whether a table exists', async () => {
  const { code } = await post('create', table, '5.5.5.5');
  assert.deepEqual(await post('check', { code, token: 'x' }), await post('check', { code: '0000', token: 'x' }));
});
test('reactions reach the table, unknown and rapid ones do not', async () => {
  const seat = await post('create', table, '6.6.6.6'), stop = new AbortController();
  const res = await fetch(`${URL_}/api/stream?code=${seat.code}&token=${seat.token}`, { signal: stop.signal });
  let got = ''; const reading = (async () => { for await (const c of res.body) got += Buffer.from(c); })().catch(() => {});
  assert.equal((await post('react', { ...seat, kind: '<b>' })).status, 400);
  await post('react', { ...seat, kind: 'clap' }); await post('react', { ...seat, kind: 'laugh' });
  await new Promise(r => setTimeout(r, 100)); stop.abort(); await reading;
  assert.match(got, /event: react\ndata: \{"id":"[^"]+","kind":"clap"\}/); assert.doesNotMatch(got, /laugh/);
});
test('manifest and icons are served, other files are not', async () => {
  for (const f of ['manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png']) assert.equal((await fetch(`${URL_}/${f}`)).status, 200);
  for (const f of ['server.js', '../server.js', 'package.json']) assert.equal((await fetch(`${URL_}/${f}`)).status, 404);
});
test('only the host can pause, change the ante and remove players', async () => {
  const host = await post('create', table, '7.7.7.7'), bob = await post('join', { name: 'Bob', code: host.code }, '7.7.7.8');
  const open = async seat => { const stop = new AbortController(), r = await fetch(`${URL_}/api/stream?code=${seat.code}&token=${seat.token}`, { signal: stop.signal }), s = { text: '', stop }; (async () => { for await (const c of r.body) s.text += Buffer.from(c); s.ended = true; })().catch(() => {}); return s; };
  const wait = () => new Promise(r => setTimeout(r, 80));
  const a = await open(host), b = await open(bob); await wait();
  const last = s => JSON.parse(s.text.trim().split('\n\n').filter(x => x.startsWith('data: ')).at(-1).slice(6));
  const ids = last(a).players.map(p => p.id);
  for (const [n, x] of [['pause', { on: true }], ['ante', { ante: 20 }], ['kick', { id: ids[0] }], ['start', {}]]) assert.equal((await post(n, { ...bob, ...x })).status, 403);
  await post('start', host); await post('pause', { ...host, on: true }); await wait();
  const v = last(a), turn = v.turn === ids[0] ? host : bob;
  assert.equal(v.paused, true); assert.equal(v.left, null);
  assert.equal((await post('act', { ...turn, type: 'check', seq: v.turnSeq })).error, 'paused');
  await post('pause', { ...host, on: false }); await wait(); assert.ok(last(a).left > 44000);
  assert.equal((await post('act', { ...turn, type: 'check', seq: v.turnSeq })).status, 200);
  assert.equal((await post('kick', { ...host, id: ids[0] })).status, 400);
  assert.equal((await post('kick', { ...host, id: ids[1] })).status, 200); await wait();
  assert.match(b.text, /event: kicked/); assert.ok(b.ended); assert.equal((await post('check', bob)).status, 404);
  assert.equal(last(a).phase, 'end'); assert.equal((await post('stats', host)).scores.length, 2);
  a.stop.abort();
});
