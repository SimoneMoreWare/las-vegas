const test = require('node:test'), assert = require('node:assert');
const { Game, winners, low, high, botMove } = require('../public/engine.js');
const C = (...r) => r.map((r, i) => ({ r, s: i % 4, gone: false }));
function table(hands, board, chips = []) {
  const g = new Game({ ante: 10, stack: 1000 });
  hands.forEach((_, i) => { g.add('p' + i, 'P' + i); if (chips[i]) g.get('p' + i).chips = chips[i]; });
  g.start();
  hands.forEach((h, i) => g.get('p' + i).cards = C(...h));
  g.board = C(...board);
  return g;
}
const checks = g => { while (g.running) g.phase === 'bet' ? g.act(g.turn, 'check') : g.reveal(); };

test('scores: face cards 10, ace 1 or 11', () => {
  assert.equal(low(C(1, 12, 13)), 21); assert.equal(high(C(1, 12, 13)), 31); assert.equal(high(C(1, 1, 1)), 33);
});
test('high and low split the pot', () => {
  const g = table([[13, 12, 11], [2, 3, 4], [5, 6, 7]], [8, 8, 8, 9, 9]);
  checks(g);
  assert.deepEqual(g.players.map(p => p.chips), [1005, 1005, 990]);
});
test('only the same rank is discarded: a King does not remove a Queen', () => {
  const g = table([[13, 12, 5], [2, 3, 4]], [13, 8, 8, 8, 9]);
  checks(g);
  assert.deepEqual(g.get('p0').cards.map(c => c.gone), [true, false, false]);
});
test('Las Vegas ends the hand at once and takes everything', () => {
  const g = table([[7, 7, 2], [13, 12, 11], [3, 4, 5]], [7, 2, 9, 9, 9]);
  checks(g);
  assert.equal(g.shown, 2); assert.equal(g.get('p0').chips, 1020); assert.deepEqual(g.result.wins[0].tags, ['vegas']);
});
test('two Las Vegas at once split; folded players do not count', () => {
  assert.deepEqual(winners([[], [], C(2)]).vegas, [0, 1]);
  const g = table([[7, 7, 7], [13, 12, 11], [3, 4, 5]], [7, 8, 9, 9, 9]);
  while (g.turn !== 'p0') g.act(g.turn, 'check');
  g.act('p0', 'fold'); checks(g);
  assert.equal(g.get('p0').chips, 990); assert.equal(g.shown, 5);
});
test('an ace can win both high and low', () => {
  const g = table([[1, 13, 7], [5, 6, 8]], [7, 3, 3, 3, 2]);
  checks(g);
  assert.deepEqual(g.result.wins.map(w => [w.id, w.amount]), [['p0', 20]]);
});
test('the last player standing wins without showing cards', () => {
  const g = table([[2, 3, 4], [5, 6, 7]], [8, 8, 8, 9, 9]), a = g.turn, b = a === 'p0' ? 'p1' : 'p0';
  g.act(a, 'raise', 50); g.act(b, 'fold');
  assert.equal(g.get(a).chips, 1010); assert.equal(g.result.pot, 20);
  assert.deepEqual(g.view(b).players.find(p => p.id === a).cards, [null, null, null]);
});
test('a short all-in only wins its own pot', () => {
  const g = table([[7, 7, 7], [13, 12, 11], [2, 3, 4]], [7, 8, 8, 9, 9], [50, 1000, 1000]);
  while (g.phase === 'bet') {
    const o = g.options(g.turn);
    if (!g.curBet) g.act(g.turn, 'raise', Math.min(200, o.maxTo)); else if (g.curBet < 200) g.act(g.turn, 'raise', 200);
    else g.act(g.turn, 'call');
  }
  g.reveal();
  assert.equal(g.get('p0').chips, 150);
  assert.deepEqual([g.get('p1').chips, g.get('p2').chips], [950, 950]);
});
test('invalid bets are rejected', () => {
  const g = table([[2, 3, 4], [5, 6, 7]], [8, 8, 8, 9, 9]);
  for (const to of [5, -1, 10.5, 5000, '50', NaN, undefined]) assert.throws(() => g.act(g.turn, 'raise', to));
  assert.throws(() => g.act(g.turn, 'call'));
  assert.throws(() => g.act(g.turn === 'p0' ? 'p1' : 'p0', 'check'));
});
test('the view hides other hands and the face-down board', () => {
  const g = table([[2, 3, 4], [5, 6, 7]], [8, 8, 8, 9, 9]), v = g.view('p0');
  assert.deepEqual(v.board, [null, null, null, null, null]);
  assert.deepEqual(v.players[1].cards, [null, null, null]); assert.equal(v.players[0].cards[0].r, 2);
});
test('3000 random hands: chips are never created or lost', () => {
  const ri = n => Math.floor(Math.random() * n);
  for (let t = 0; t < 300; t++) {
    const g = new Game(), n = 2 + ri(9);
    for (let i = 0; i < n; i++) g.add('p' + i, 'P').chips = 1 + ri(300);
    for (let h = 0; h < 10 && g.ready().length > 1; h++) {
      const sum = g.players.filter(p => !p.left).reduce((s, p) => s + p.chips, 0);
      g.start();
      let k = 0;
      while (g.running) {
        assert.ok(++k < 2000);
        if (g.phase === 'reveal') { g.reveal(); continue; }
        if (ri(60) === 0) { const l = g.live[ri(g.live.length)]; g.leave(l.id); continue; }
        const o = g.options(g.turn), x = ri(10);
        if (x === 0) g.act(g.turn, 'fold');
        else if (x < 3 && o.canRaise) g.act(g.turn, 'raise', o.minTo + ri(o.maxTo - o.minTo + 1));
        else g.act(g.turn, o.toCall ? 'call' : 'check');
      }
      assert.equal(g.players.reduce((s, p) => s + p.chips, 0), sum);
      assert.ok(g.history.length <= 20);
      assert.ok(g.players.every(p => p.chips >= 0 && Number.isInteger(p.chips)));
    }
  }
});
test('the computer always makes valid moves', () => {
  for (let t = 0; t < 25; t++) {
    const g = new Game(); for (let i = 0; i < 4; i++) g.add('p' + i, 'P');
    while (g.ready().length > 1 && g.hand < 6) { g.start(); while (g.running) { if (g.phase === 'reveal') g.reveal(); else { const m = botMove(g.view(g.turn)); g.act(g.turn, m.type, m.to); } } }
  }
});
test('scores are net of rebuys, add up to zero and keep those who left', () => {
  const ri = n => Math.floor(Math.random() * n);
  for (let t = 0; t < 100; t++) {
    const g = new Game(); for (let i = 0; i < 5; i++) g.add('p' + i, 'P');
    for (let h = 0; h < 8 && g.ready().length > 1; h++) {
      g.start();
      while (g.running) {
        if (g.phase === 'reveal') { g.reveal(); continue; }
        if (ri(80) === 0) { g.leave(g.turn); continue; }
        const o = g.options(g.turn);
        if (ri(4) === 0 && o.canRaise) g.act(g.turn, 'raise', o.maxTo); else g.act(g.turn, o.toCall ? 'call' : 'check');
      }
      assert.equal(g.stats().scores.reduce((s, p) => s + p.net, 0), 0);
      for (const p of g.players) if (!p.left && !p.chips) g.rebuy(p.id);
    }
  }
});
test('history shows only hands that were shown', () => {
  const g = table([[2, 3, 4], [5, 6, 7], [9, 9, 1]], [8, 8, 8, 10, 10]), f = g.turn;
  g.act(f, 'fold'); checks(g);
  assert.ok(!g.stats().history[0].hands.some(h => h.id === f)); assert.equal(g.stats().history[0].hands.length, 2);
  g.start(); g.act(g.turn, 'fold'); g.act(g.turn, 'fold');
  assert.deepEqual([g.stats().history[0].hands, g.stats().history[0].board], [[], []]);
});
test('Las Vegas is counted; a new ante waits for the next hand', () => {
  const g = table([[7, 7, 7], [13, 12, 11]], [7, 8, 9, 9, 9]);
  g.setAnte(50); assert.equal(g.ante, 10); checks(g);
  assert.equal(g.stats().scores[0].vegas, 1);
  g.start(); assert.equal(g.pot, 100);
  for (const n of [0, -5, 1.5, 201, '20', NaN]) assert.throws(() => g.setAnte(n));
});
