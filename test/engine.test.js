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
const { checkRules, botPass, seats, PRESETS } = require('../public/engine.js');
const ri = n => Math.floor(Math.random() * n);
const make = (rules, n, chips = 1000) => { const g = new Game({ rules, stack: chips }); for (let i = 0; i < n; i++) g.add('p' + i, 'P' + i); return g; };
test('light version: two of four cards start face up, three betting rounds', () => {
  const g = make(PRESETS.light, 4); let rounds = 0, seen = -1;
  do { g.phase = 'end'; g.start(); } while (!g.running);
  assert.equal(g.shown, 2);
  for (const p of g.live) for (const c of p.cards) assert.equal(c.gone, g.board.slice(0, 2).some(b => b.r === c.r));
  while (g.running) { if (g.phase === 'bet' && g.shown !== seen) { seen = g.shown; rounds++; } g.phase === 'bet' ? g.act(g.turn, 'check') : g.reveal(); }
  assert.ok(rounds <= 3); assert.ok(g.shown <= 4);
});
test('any face card removes any other when chosen', () => {
  const g = make({ faces: true }, 2); g.start(); g.get('p0').cards = C(13, 12, 5); g.get('p1').cards = C(10, 2, 3); g.board = C(11, 8, 8, 8, 9); checks(g);
  assert.deepEqual(g.get('p0').cards.map(c => c.gone), [true, true, false]); assert.ok(!g.get('p1').cards[0].gone);
});
test('two winners: the low goes to someone else', () => {
  const h = [C(1, 13, 7), C(13, 9), C(13, 8)];
  assert.deepEqual(winners(h, { twoWinners: true }), { max: [0], min: [2] });
  assert.deepEqual(winners([C(5), C(5)], { twoWinners: true }), { max: [0, 1], min: [0, 1] });
});
test('passing: one card to each neighbour, nothing lost, hidden from others', () => {
  const g = make(PRESETS.pips, 3); g.start();
  const before = g.players.map(p => p.cards.map(c => ({ r: c.r, s: c.s })));
  assert.equal(g.phase, 'pass'); assert.deepEqual(g.view('p0').passing, { next: 'p1', prev: 'p2' });
  for (const bad of [[0, 0], [0], [0, 9], ['0', 1], null]) assert.throws(() => g.give('p0', bad));
  g.give('p0', [0, 1]); assert.throws(() => g.give('p0', [2, 3]));
  assert.ok(g.view('p1').players[0].cards.every(c => c === null)); assert.equal(g.view('p1').players[0].chose, true);
  g.give('p1', [0, 1]); g.give('p2', [0, 1]);
  const has = (i, c) => g.players[i].cards.some(x => x.r === c.r && x.s === c.s);
  assert.ok(has(1, before[0][0]) && has(2, before[0][1]) && has(2, before[1][0]) && has(0, before[1][1]));
  assert.ok(g.players.every(p => p.cards.length === 5)); assert.equal(new Set(g.board.map(c => c.r)).size, 5);
});
test('tournament: out without chips, last one wins, then a new one starts', () => {
  const g = make({ rebuy: false }, 2, 100); g.start(); g.get('p0').cards = C(1, 13, 7); g.get('p1').cards = C(5, 6, 8); g.board = C(7, 3, 3, 3, 2);
  g.act(g.turn, 'raise', 90); g.act(g.turn, 'call'); while (g.running) g.reveal();
  assert.deepEqual(g.champion, { id: 'p0', name: 'P0' }); assert.throws(() => g.rebuy('p1')); assert.throws(() => g.start());
  g.restart(); assert.deepEqual(g.players.map(p => p.chips), [100, 100]); assert.equal(g.stats().scores[0].titles, 1); g.start(); assert.ok(g.running);
});
test('tournament: nobody joins after the first knock-out; leaving can decide it', () => {
  const g = make({ rebuy: false }, 3); g.start(); g.add('late', 'Late'); g.act(g.turn, 'fold'); g.act(g.turn, 'fold');
  g.get('p2').chips = 0; g.crown(); assert.throws(() => g.add('x', 'X')); g.leave('late'); assert.equal(g.champion, null); g.leave('p0'); assert.equal(g.champion.id, 'p1');
});
test('in a tournament the ante goes up with time, one step per hand at most', () => {
  let now = 0; const min = 60000, play = g => { g.start(); const a = g.ante; while (g.live.length > 1 && g.running) g.act(g.turn, 'fold'); return a; };
  const game = rules => { const g = new Game({ rules, clock: () => now }); for (let i = 0; i < 3; i++) g.add('p' + i, 'P' + i); return g; };
  now = 5e9; let g = game({ rebuy: false, rise: 3 }); const a = [play(g)]; assert.equal(g.view('p0').dueAnte, 10);
  now += 2 * min; a.push(play(g)); now += min; assert.equal(g.view('p0').dueAnte, 20); a.push(play(g)); now += 3 * min; a.push(play(g)); now += 60 * min; a.push(play(g), play(g));
  assert.deepEqual(a, [10, 10, 20, 30, 50, 80]);
  for (const rules of [{ rebuy: true, rise: 3 }, { rebuy: false, rise: 0 }]) { g = game(rules); play(g); now += 60 * min; assert.equal(play(g), 10); }
});
test('bet limits', () => {
  let g = make({ limit: 'pot' }, 3); g.start(); assert.equal(g.options(g.turn).maxTo, 30);
  g.act(g.turn, 'raise', 30); assert.equal(g.options(g.turn).maxTo, 120);
  g = make({ limit: 'fixed' }, 2); g.start();
  for (let i = 1; i <= 4; i++) { assert.throws(() => g.act(g.turn, 'raise', i * 10 + 10)); g.act(g.turn, 'raise', i * 10); }
  assert.equal(g.options(g.turn).canRaise, false);
});
test('invalid rules are rejected', () => {
  for (const r of [{ hand: 2 }, { hand: 6 }, { board: 7 }, { board: 3, open: 3 }, { limit: 'x' }, { faces: 1 }, { rebuy: 'no' }, { rise: -1 }, { hand: '3' }]) assert.throws(() => checkRules(r));
  assert.deepEqual(checkRules({ evil: 1 }), checkRules()); assert.equal(seats(checkRules({ hand: 5 })), 9);
});
test('random rules: hands always end, chips and cards add up', () => {
  for (let t = 0; t < 400; t++) {
    const board = 3 + ri(4), b = () => ri(2) === 0;
    const rules = checkRules({ hand: 3 + ri(3), board, open: ri(Math.min(4, board)), faces: b(), pass: b(), unpaired: b(), twoWinners: b(), oneAce: b(), rebuy: b(), limit: ['none', 'pot', 'fixed'][ri(3)], rise: ri(3) });
    const g = make(rules, 2 + ri(seats(rules) - 1), 200);
    for (let h = 0; h < 6 && g.ready().length > 1 && !g.champion; h++) {
      const sum = g.players.filter(p => !p.left).reduce((s, p) => s + p.chips, 0); let k = 0;
      g.start();
      const all = [...g.board, ...g.players.flatMap(p => p.cards)].map(c => c.r * 4 + c.s); assert.equal(new Set(all).size, all.length);
      while (g.running) {
        assert.ok(++k < 3000);
        if (ri(70) === 0) { g.leave(g.live[ri(g.live.length)].id); continue; }
        if (g.phase === 'reveal') { g.reveal(); continue; }
        if (g.phase === 'pass') { const w = g.live.find(p => !p.give); if (ri(9)) g.give(w.id, botPass(g.view(w.id))); else g.timeout(); continue; }
        const o = g.options(g.turn), x = ri(10);
        if (!x) g.act(g.turn, 'fold'); else if (x < 3 && o.canRaise) g.act(g.turn, 'raise', o.minTo + ri(o.maxTo - o.minTo + 1)); else g.act(g.turn, o.toCall ? 'call' : 'check');
      }
      assert.equal(g.players.reduce((s, p) => s + p.chips, 0), sum);
    }
  }
});
test('the computer plays every preset', () => {
  for (const name in PRESETS) for (let t = 0; t < 3; t++) {
    const g = make({ ...PRESETS[name], rebuy: false, faces: t === 1 }, 4), level = t === 2 ? 'easy' : 'normal';
    while (!g.champion && g.hand < 5) { g.start(); while (g.running) { if (g.phase === 'reveal') g.reveal(); else if (g.phase === 'pass') { const p = g.live.find(p => !p.give); g.give(p.id, botPass(g.view(p.id))); } else { const m = botMove(g.view(g.turn), level); g.act(g.turn, m.type, m.to); } } }
  }
});

test('odds: exact figures, estimates and the unpaired middle agree', () => {
  const c = (r, s = 0) => ({ r, s }), near = (a, b, d = .0005) => assert.ok(Math.abs(a - b) < d, `${a} is not near ${b}`);
  const E = require('../public/engine.js'), R = { ...E.RULES, unpaired: false };
  near(E.vegasOdds([c(2), c(7), c(9)], [], R), .0128); near(E.vegasOdds([c(2), c(2, 1), c(9)], [], R), .04625); near(E.vegasOdds([c(2), c(2, 1), c(2, 2)], [], R), 5 / 49);
  assert.equal(E.vegasOdds([c(2), c(7), c(9)], [c(3), c(4), c(5)], R), 0); assert.equal(E.vegasOdds([c(2)], [c(2, 1)]), 1);
  near([[1, 1, 1], [2, 1], [3]].reduce((t, g) => t + E.groupOdds(g), 0), 1, 1e-9);
  near([[1, 1, 1, 1, 1], [2, 1, 1, 1], [2, 2, 1], [3, 1, 1], [3, 2], [4, 1]].reduce((t, g) => t + E.groupOdds(g), 0), 1, 1e-9);
  const x = E.odds([c(13), c(12), c(11)], [], 1, R, 4000); assert.ok(x.max > .55 && x.min < .4 && x.any >= x.max);
  near(x.lose, .658, .04);
  // The unpaired middle, against plain simulation through real deals.
  const rules = E.checkRules({ unpaired: true }), hand = [c(2), c(7), c(9)], p = E.vegasOdds(hand, [], rules); let hit = 0; const N = 60000;
  for (let i = 0; i < N; i++) { const d = E.deck().filter(k => !hand.some(h => h.r === k.r && h.s === k.s)), b = []; while (b.length < 5) { const k = d[Math.floor(Math.random() * d.length)]; b.push(k); if (new Set(b.map(q => q.r)).size < b.length) b.length = 0; } if (hand.every(h => b.some(k => k.r === h.r))) hit++; }
  near(hit / N, p, .004);
});
test('a full table never runs out of cards, even without repeated ranks in the middle', () => {
  for (let i = 0; i < 1500; i++) {
    const g = new Game({ rules: PRESETS.pips }); for (let k = 0; k < 9; k++) g.add('p' + k, 'n' + k);
    g.start(); assert.equal(new Set(g.board.map(c => c.r)).size, 5);
    assert.equal(new Set([...g.board, ...g.players.flatMap(p => p.cards)].map(c => c.r * 4 + c.s)).size, 50);
  }
});

test('the scripts of the page parse, and both languages have the same texts', () => {
  const fs = require('node:fs'), vm = require('node:vm'), read = f => fs.readFileSync(require('node:path').join(__dirname, '../public', f), 'utf8');
  for (const f of ['engine.js', 'text.js', 'app.js']) new vm.Script(read(f), { filename: f });
  const T = vm.runInNewContext(read('text.js') + ';TEXT');
  assert.equal(Object.keys(T.en).sort().join(), Object.keys(T.it).sort().join());
});

test('with the one ace rule an ace wins the high or the low, never both', () => {
  const one = { oneAce: true };
  const h = [C(1, 9), C(13, 5), C(8, 4)];
  assert.deepEqual(winners(h), { max: [0], min: [0] });
  assert.deepEqual(winners(h, one), { max: [0], min: [2] });
  // Sharing the high is worth less than the whole low.
  assert.deepEqual(winners([C(1, 9), C(13, 10), C(9, 6)], one), { max: [1], min: [0] });
  // Equal scores split everything, as before; without an ace nothing changes.
  assert.deepEqual(winners([C(1, 5), C(1, 5), C(7, 3)], one), { max: [0, 1], min: [0, 1] });
  assert.deepEqual(winners([C(5), C(5)], one), { max: [0, 1], min: [0, 1] });
  assert.deepEqual(winners([[], C(1)], one), { vegas: [0] });
});

test('the ace keeps one value across side pots', () => {
  const g = new Game({ stack: 1000, rules: { oneAce: true } });
  for (const id of ['a', 'b', 'c']) g.add(id, id);
  const set = (id, total, cards) => Object.assign(g.get(id), { inHand: true, total, chips: 1000 - total, cards: cards.map(r => ({ r, s: 0, gone: false })) });
  // Main pot 300: b has the high, the ace has the low. Side pot 400 between a and c: the ace could win it all.
  set('a', 300, [1, 2]); set('b', 100, [13, 9]); set('c', 300, [7, 5]);
  g.dealer = 'a'; g.phase = 'bet'; g.settle();
  assert.deepEqual(g.result.ace, { a: 1 });
  assert.deepEqual(g.players.map(p => p.chips), [700 + 150 + 200, 900 + 150, 700 + 200]);
});

test('by default no rank appears twice in the middle', () => {
  for (let i = 0; i < 500; i++) { const g = make({}, 10); g.start(); assert.equal(new Set(g.board.map(c => c.r)).size, 5); }
});
const upTo = (g, type) => { while (g.running && g.phase !== type) g.phase === 'bet' ? g.act(g.turn, g.options(g.turn).toCall ? 'call' : 'check') : g.reveal(); };
test('down to two inside a hand: no more betting, except once when someone has one card left', () => {
  let g = table([[2, 3, 4], [13, 12, 11], [5, 6, 7]], [8, 9, 10, 1, 1]);
  g.act(g.turn, 'fold'); g.act(g.turn, 'check'); g.act(g.turn, 'check');
  while (g.running) { assert.equal(g.phase, 'reveal'); g.reveal(); }
  assert.equal(g.shown, 5);
  // p0 folds; p1 loses two cards at once, so there is one last bet, and then none.
  g = table([[2, 3, 4], [13, 13, 5], [5, 6, 7]], [13, 9, 10, 1, 8]); let bets = 0;
  while (g.turn !== 'p0') g.act(g.turn, 'check'); g.act('p0', 'fold'); upTo(g, 'reveal');
  while (g.running) { if (g.phase === 'bet') { bets++; assert.equal(g.shown, 1); assert.ok(g.view('p1').lastBet); g.act(g.turn, 'check'); } else g.reveal(); }
  assert.equal(bets, 2); assert.equal(g.shown, 5);
});
test('a hand dealt to two keeps its bets', () => {
  const g = table([[2, 3, 4], [13, 12, 11]], [8, 9, 10, 1, 7]); upTo(g, 'reveal'); g.reveal(); assert.equal(g.phase, 'bet');
});
const finalists = (chips, hands, board) => {
  const g = make({ rebuy: false }, 3); g.start(); g.act(g.turn, 'fold'); g.act(g.turn, 'fold');
  g.players.forEach((p, i) => p.chips = [...chips, 0][i]); g.crown(); assert.ok(g.view('p0').finalNext);
  g.start(); assert.equal(g.phase, 'reveal'); assert.ok(g.final);
  g.get('p0').cards = C(...hands[0]); g.get('p1').cards = C(...hands[1]); g.board = C(...board);
  while (g.running) g.reveal(); return g;
};
test('final: whoever takes the whole pot wins, even with fewer chips', () => {
  const g = finalists([200, 2800], [[7, 7, 2], [13, 12, 11]], [7, 2, 9, 10, 8]);
  assert.equal(g.champion.id, 'p0'); assert.deepEqual(g.players.slice(0, 2).map(p => p.chips), [3000, 0]); assert.equal(g.result.final, 'all');
});
test('final: with a split pot more chips wins, and equal chips play again', () => {
  let g = finalists([200, 2800], [[2, 3, 4], [13, 12, 11]], [7, 1, 9, 10, 8]);
  assert.equal(g.champion.id, 'p1'); assert.deepEqual(g.players.slice(0, 2).map(p => p.chips), [200, 2800]); assert.equal(g.get('p1').titles, 1);
  g = finalists([1500, 1500], [[2, 3, 4], [13, 12, 11]], [7, 1, 9, 10, 8]);
  assert.equal(g.champion, null); assert.equal(g.result.final, 'level'); assert.ok(g.finalNext); g.start(); assert.ok(g.final);
});
