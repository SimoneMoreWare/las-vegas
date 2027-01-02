// Las Vegas rules. No dependencies: the same file runs on the server and in the browser.
// Errors and player actions are codes; the page translates them.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.LasVegas = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_PLAYERS = 10, MAX_RAISES = 4, KEEP_HANDS = 20, KEEP_PAST = 30;
  const err = m => { throw Object.assign(new Error(m), { user: true }); };

  // hand: cards each; board: cards in the middle; open: how many of those start face up
  // faces: any face card discards any other; pass: one card to each neighbour before betting
  // unpaired: no repeated rank in the middle; twoWinners: high and low go to different players
  // oneAce: an ace counts 1 or 11, never both, so it cannot win high and low together
  // limit: none, pot or fixed; rebuy: false means out when the chips run out; rise: in a tournament the ante goes up every N minutes
  const RULES = { hand: 3, board: 5, open: 0, faces: false, pass: false, unpaired: true, twoWinners: false, oneAce: false, limit: 'none', rebuy: true, rise: 3 };
  const PRESETS = {
    classic: {},
    light: { board: 4, open: 2 },
    four: { hand: 4 },
    pips: { hand: 5, pass: true }
  };
  function checkRules(x) {
    const r = { ...RULES };
    for (const k in RULES) if (x && Object.hasOwn(x, k)) r[k] = x[k];
    const int = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
    const ok = int(r.hand, 3, 5) && int(r.board, 3, 6) && int(r.open, 0, 3) && r.open < r.board && int(r.rise, 0, 60)
      && ['none', 'pot', 'fixed'].includes(r.limit) && ['faces', 'pass', 'unpaired', 'twoWinners', 'oneAce', 'rebuy'].every(k => typeof r[k] === 'boolean');
    return ok ? r : err('bad_rules');
  }
  // Each step is about half as much again. A fixed amount each time would matter less and less, just when it is needed.
  const STEPS = [1, 2, 3, 5, 8, 12, 20, 30, 50, 80, 120, 200, 300, 500, 800];
  const LEVELS = ['easy', 'normal'];
  const BOT_NAMES = ['Carmela', 'Totò', 'Nonna Pina', 'Don Gennaro', 'Zia Rosa', 'Peppino', 'Assunta', 'Ciccio', 'Donna Sofia'];

  const seats = r => Math.min(MAX_PLAYERS, Math.floor((52 - r.board - (r.unpaired ? 2 : 0)) / r.hand));
  const same = (a, b, rules) => a.r === b.r || (rules.faces && a.r > 10 && b.r > 10);

  // Card: {r: 1..13, s: 0..3}
  const deck = () => Array.from({ length: 52 }, (_, i) => ({ r: i % 13 + 1, s: Math.floor(i / 13) }));
  function shuffle(a, randInt) {
    for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const low = h => h.reduce((t, c) => t + Math.min(c.r, 10), 0);              // ace = 1
  const high = h => h.reduce((t, c) => t + (c.r === 1 ? 11 : Math.min(c.r, 10)), 0); // ace = 11

  // Hands (remaining cards only) -> who wins what. Indexes refer to `hands`.
  function winners(hands, rules = RULES) {
    const all = hands.map((_, i) => i);
    return rules.oneAce ? oneAce([{ amount: 2, in: all }], hands, rules)[0] : compare(hands, all, rules);
  }
  // `ace` holds the players whose ace already has a value, 1 or 11. The others still use both.
  function compare(hands, idx, rules, ace = {}) {
    const vegas = idx.filter(i => !hands[i].length);
    if (vegas.length) return { vegas };
    const lo = i => (ace[i] === 11 ? high : low)(hands[i]), hi = i => (ace[i] === 1 ? low : high)(hands[i]);
    const H = Math.max(...idx.map(hi)), max = idx.filter(i => hi(i) === H);
    const rest = rules.twoWinners && max.length < idx.length ? idx.filter(i => !max.includes(i)) : idx;
    const L = Math.min(...rest.map(lo));
    return { max, min: rest.filter(i => lo(i) === L) };
  }
  // Whoever would win both ways with an ace keeps the value that pays more, across all the pots they are in.
  // Players with equal scores share both halves anyway, as if each took one: nothing to choose.
  function oneAce(pots, hands, rules) {
    const ace = {}, play = use => pots.map(p => compare(hands, p.in, rules, use));
    const pay = (i, res) => res.reduce((t, w, k) => t + (w.vegas ? (w.vegas.includes(i) ? pots[k].amount / w.vegas.length : 0)
      : ['max', 'min'].reduce((x, m) => x + (w[m].includes(i) ? pots[k].amount / 2 / w[m].length : 0), 0)), 0);
    const twin = (i, j) => i !== j && !ace[j] && low(hands[i]) === low(hands[j]) && high(hands[i]) === high(hands[j]);
    const both = (i, res) => {
      const won = res.filter(w => !w.vegas && !(w.max.includes(i) && w.min.includes(i) && w.max.some(j => twin(i, j))));
      return won.some(w => w.max.includes(i)) && won.some(w => w.min.includes(i));
    };
    for (;;) {
      const res = play(ace), i = hands.findIndex((h, i) => !ace[i] && h.some(c => c.r === 1) && both(i, res));
      if (i < 0) return res;
      ace[i] = pay(i, play({ ...ace, [i]: 11 })) >= pay(i, play({ ...ace, [i]: 1 })) ? 11 : 1;
    }
  }
  const split = (amount, n) => Array.from({ length: n }, (_, i) => Math.floor(amount / n) + (i < amount % n ? 1 : 0));

  class Game {
    constructor({ ante = 10, stack = 1000, rules, randInt = n => Math.floor(Math.random() * n), clock = Date.now } = {}) {
      Object.assign(this, { ante, stack, randInt, clock, began: 0, step: 0, players: [], phase: 'lobby', hand: 0, board: [], shown: 0,
        turn: null, turnSeq: 0, curBet: 0, minRaise: ante, dealer: null, result: null,
        nextAnte: null, history: [], past: [],
        rules: checkRules(rules), baseAnte: ante, from: 0, someoneOut: false, champion: null, raises: 0,
        dealt: 0, final: false, lastBet: false });
    }
    get(id) { return this.players.find(p => p.id === id); }
    get running() { return ['pass', 'bet', 'reveal'].includes(this.phase); }
    get live() { return this.players.filter(p => p.inHand && !p.folded); }
    get pot() { return this.players.reduce((t, p) => t + p.total, 0); }

    // Computer players have a level in `bot`; whoever runs the game makes their moves.
    addBot(id, level) {
      if (!LEVELS.includes(level)) err('bad_request');
      const taken = new Set(this.players.map(p => p.name));
      return this.add(id, BOT_NAMES.find(n => !taken.has(n)) || 'Bot', level);
    }
    add(id, name, bot = null) {
      this.players = this.players.filter(p => !p.left || (this.running && p.total));
      if (this.players.length >= seats(this.rules)) err('table_full');
      // Late arrivals are welcome until someone has been knocked out.
      if (this.someoneOut && !this.champion) err('tournament_running');
      const p = { id, name, bot, chips: this.stack, rebuys: 0, hands: 0, vegas: 0, titles: 0, connected: true, left: false,
        cards: [], inHand: false, folded: false, bet: 0, total: 0, acted: false, last: '' };
      this.players.push(p);
      return p;
    }
    leave(id) {
      const p = this.get(id);
      if (!p) return;
      p.left = true; p.connected = false;
      if (this.running && p.inHand) { if (!p.folded) this.fold(p); }
      else if (!this.running || !p.total) this.players = this.players.filter(x => x !== p);
      this.crown();
      if (p.hands) this.past = [...this.past, { ...this.score(p), chips: 0, left: true }].slice(-KEEP_PAST);
    }
    // Everyone in a tournament stays in it to the end, or losing a rival would be worth chips.
    get cup() { return !this.rules.rebuy && !this.champion && this.hand !== this.from; }
    // The computer takes the seat of someone who left. Their own result stops here, with what they already bet counted as lost;
    // whatever the computer wins or loses next is its own.
    takeOver(id) {
      const p = this.get(id), now = this.score(p);
      this.past = [...this.past, { ...now, net: now.net - (now.chips - p.chips), chips: 0, left: true }].slice(-KEEP_PAST);
      Object.assign(p, { bot: 'normal', auto: false, connected: true, base: p.chips, rebuys: 0, hands: 0, vegas: 0, titles: 0 });
    }
    rebuy(id) {
      const p = this.get(id);
      if (!this.rules.rebuy) err('no_rebuy');
      if (!p || p.chips > 0 || (this.running && p.inHand)) err('cannot_rebuy');
      p.chips = this.stack; p.rebuys++;
    }
    win(p) { p.titles++; this.champion = { id: p.id, name: p.name }; }
    // Never more than one step per hand, however long it took.
    get dueStep() {
      const { rise, rebuy } = this.rules;
      if (!rise || rebuy || this.hand === this.from) return this.step;
      return Math.min(this.step + 1, STEPS.length - 1, Math.max(this.step, Math.floor((this.clock() - this.began) / (rise * 60000))));
    }
    get dueAnte() { const s = this.dueStep; return s ? Math.min(this.baseAnte * STEPS[s], this.stack) : this.ante; }
    // With two players most hands just split the pot, so a tournament that is down to two ends with one last hand.
    get finalNext() { return this.cup && this.someoneOut && !this.running && this.players.filter(p => !p.left && p.chips > 0).length === 2; }
    // The same inside a hand that started with more players: when two are left, betting stops.
    get duel() { return this.final || this.dealt > 2 && this.live.length === 2; }
    // Without rebuys, the last player with chips wins.
    crown() {
      if (this.rules.rebuy || this.running || this.champion || this.hand === this.from) return;
      const alive = this.players.filter(p => !p.left && p.chips > 0);
      if (this.players.some(p => !p.chips)) this.someoneOut = true;
      if (alive.length === 1) this.win(alive[0]);
    }
    restart() {
      if (!this.champion) err('bad_move');
      for (const p of this.players) Object.assign(p, { chips: this.stack, base: null, rebuys: 0, hands: 0, vegas: 0, cards: [], inHand: false, folded: false, total: 0, last: '' });
      this.past = []; this.history = []; this.champion = null; this.someoneOut = false; this.from = this.hand; this.final = false; this.step = 0;
      this.ante = this.baseAnte; this.nextAnte = null; this.board = []; this.shown = 0; this.result = null; this.phase = 'lobby'; this.turnSeq++;
    }
    // Mid-hand the new ante waits for the next deal.
    setAnte(n) {
      if (this.cup) err('ante_fixed'); // a higher ante would hurt whoever is behind
      if (!Number.isInteger(n) || n < 1 || n * 5 > this.stack) err('bad_stakes');
      this.baseAnte = n;
      if (this.running) this.nextAnte = n; else { this.ante = n; this.nextAnte = null; }
    }
    // Net of rebuys: chips bet in a running hand are not lost yet.
    score(p) {
      const chips = p.chips + (this.running && !p.left ? p.total : 0);
      return { id: p.id, name: p.name, chips, net: chips - (p.base ?? this.stack) - this.stack * p.rebuys, rebuys: p.rebuys, vegas: p.vegas, titles: p.titles, hands: p.hands, left: false };
    }
    // Everything here has already been shown to the whole table.
    stats() {
      const scores = [...this.players.filter(p => !p.left).map(p => this.score(p)), ...this.past];
      return { scores: scores.sort((a, b) => b.net - a.net), history: [...this.history].reverse() };
    }
    ready() { return this.players.filter(p => (p.connected || p.auto) && !p.left && p.chips > 0); }

    start() {
      if (this.running) err('hand_running');
      if (this.champion) err('bad_move');
      if (this.ready().length < 2) err('need_two');
      // The deal moves clockwise, even if the previous dealer has left.
      const order = this.after(this.dealer);
      this.players = this.players.filter(p => !p.left);
      const inHand = this.ready();
      this.dealer = order.find(p => inHand.includes(p)).id;
      this.final = this.finalNext; this.dealt = inHand.length; this.lastBet = false;
      if (this.nextAnte) { this.ante = this.nextAnte; this.nextAnte = null; }
      const { rules } = this;
      if (this.hand === this.from) this.began = this.clock();
      this.ante = this.dueAnte; this.step = this.dueStep;
      let d = shuffle(deck(), this.randInt);
      this.board = [];
      // Ranks must differ: choose the middle first, so a full table never runs out of cards.
      if (rules.unpaired) {
        for (const c of d) if (this.board.length < rules.board && !this.board.some(x => x.r === c.r)) this.board.push(c);
        d = shuffle(d.filter(c => !this.board.includes(c)), this.randInt);
      }
      for (const p of this.players) {
        const on = inHand.includes(p);
        Object.assign(p, { inHand: on, folded: false, bet: 0, total: 0, acted: false, last: '', cards: [] });
        if (on) {
          p.cards = d.splice(0, rules.hand).map(c => ({ ...c, gone: false }));
          const a = this.final ? p.chips : Math.min(this.ante, p.chips);
          p.chips -= a; p.total = a; p.hands++;
        }
      }
      while (this.board.length < rules.board) this.board.push(d.pop());
      this.shown = 0; this.result = null; this.hand++;
      if (!rules.pass) return this.openBoard();
      for (const p of this.players) p.give = null;
      this.phase = 'pass'; this.turn = null; this.turnSeq++;
    }

    /* Passing: everyone picks two cards at once, [for the next player, for the previous one]. */
    neighbours(id) { const o = this.after(id).filter(p => this.live.includes(p) && p.id !== id); return { next: o[0]?.id, prev: o[o.length - 1]?.id }; }
    give(id, pick) {
      const p = this.get(id);
      if (this.phase !== 'pass' || !p?.inHand || p.folded || p.give) err('bad_move');
      if (!Array.isArray(pick) || pick.length !== 2 || pick[0] === pick[1] || !pick.every(i => Number.isInteger(i) && p.cards[i])) err('bad_move');
      p.give = pick;
      this.swap();
    }
    swap() {
      const live = this.live, n = live.length;
      if (live.some(p => !p.give)) return;
      const out = live.map(p => p.give.map(i => p.cards[i]));
      live.forEach((p, i) => {
        const from = [(i - 1 + n) % n, (i + 1) % n];
        p.cards = [...p.cards.filter((_, k) => !p.give.includes(k)), { ...out[from[0]][0], from: live[from[0]].name }, { ...out[from[1]][1], from: live[from[1]].name }];
      });
      this.openBoard();
    }

    // Cards that start face up already discard matching ones.
    openBoard() {
      while (this.shown < this.rules.open) this.flip();
      if (this.live.some(p => p.cards.every(h => h.gone))) return this.settle();
      this.round();
    }
    flip() {
      const c = this.board[this.shown++];
      for (const p of this.live) for (const h of p.cards) if (same(h, c, this.rules)) h.gone = true;
    }

    // Players in seat order, starting after `id`.
    after(id) {
      const i = this.players.findIndex(p => p.id === id);
      return [...this.players.slice(i + 1), ...this.players.slice(0, i + 1)];
    }
    canAct(p) { return p.inHand && !p.folded && p.chips > 0; }

    round() {
      this.curBet = 0; this.raises = 0; this.minRaise = this.ante;
      for (const p of this.players) { p.bet = 0; p.acted = false; if (p.inHand && !p.folded) p.last = p.chips ? '' : 'allin'; }
      if (this.players.filter(p => this.canAct(p)).length < 2) return this.close();
      // Two left: no more betting, except once, when someone is a single card away from Las Vegas.
      if (this.duel) {
        if (this.lastBet || !this.live.some(p => p.cards.filter(c => !c.gone).length === 1)) return this.close();
        this.lastBet = true;
      }
      this.phase = 'bet';
      this.next(this.dealer);
    }
    next(from) {
      const p = this.after(from).find(p => this.canAct(p) && (!p.acted || p.bet < this.curBet));
      if (!p) return this.close();
      this.turn = p.id; this.turnSeq++;
    }
    close() {
      this.turn = null; this.turnSeq++;
      if (this.shown < this.board.length) this.phase = 'reveal'; else this.settle();
    }

    options(id) {
      if (this.phase !== 'bet' || this.turn !== id) return null;
      const p = this.get(id), all = p.bet + p.chips;
      const owed = this.curBet - p.bet, { limit } = this.rules;
      let minTo = Math.min(this.curBet + this.minRaise, all), maxTo = all;
      if (limit === 'pot') maxTo = Math.max(minTo, Math.min(all, this.curBet + this.pot + owed));
      if (limit === 'fixed') minTo = maxTo = Math.min(this.curBet + this.ante, all);
      return { toCall: Math.min(owed, p.chips), canRaise: all > this.curBet && (limit !== 'fixed' || this.raises < MAX_RAISES), minTo, maxTo, all };
    }
    pay(p, to) { const d = to - p.bet; p.chips -= d; p.bet = to; p.total += d; }

    act(id, type, to) {
      const o = this.options(id), p = this.get(id);
      if (!o) err('not_your_turn');
      if (type === 'fold') return this.fold(p);
      if (type === 'check') {
        if (o.toCall) err('must_call');
        p.last = 'check';
      } else if (type === 'call') {
        if (!o.toCall) err('nothing_to_call');
        this.pay(p, p.bet + o.toCall);
        p.last = p.chips ? 'call' : 'allin';
      } else if (type === 'raise') {
        if (!Number.isInteger(to) || !o.canRaise || to < o.minTo || to > o.maxTo) err('bad_bet');
        const was = this.curBet;
        this.pay(p, to);
        this.minRaise = Math.max(this.minRaise, to - was);
        this.curBet = to; this.raises++;
        for (const q of this.players) if (q !== p) q.acted = false;
        p.last = p.chips ? (was ? 'raise' : 'bet') : 'allin';
      } else err('bad_move');
      p.acted = true;
      this.next(id);
    }
    fold(p) {
      p.folded = true; p.last = 'fold';
      if (this.live.length === 1) return this.settle();
      if (this.phase === 'pass') this.swap();
      else if (this.turn === p.id) this.next(p.id);
    }
    // Out of time: check if free, otherwise fold.
    timeout() {
      if (this.phase === 'pass') { for (const p of this.live) if (this.phase === 'pass' && !p.give) this.give(p.id, [0, 1]); return; }
      const o = this.options(this.turn);
      if (o) this.act(this.turn, o.toCall ? 'fold' : 'check');
    }

    // Turns the next card over and discards matching ranks.
    reveal() {
      if (this.phase !== 'reveal') return;
      this.flip();
      if (this.live.some(p => p.cards.every(h => h.gone))) return this.settle();
      this.round();
    }

    settle() {
      const won = {}, tags = {}, live = this.live;
      if (this.final && live.length === 2) return this.settleFinal(live);
      const give = (ids, amount, tag) => split(amount, ids.length).forEach((a, i) => {
        won[ids[i]] = (won[ids[i]] || 0) + a;
        if (tag) (tags[ids[i]] = tags[ids[i]] || new Set()).add(tag);
      });
      // The uncalled part of a bet goes back.
      const top = [...this.players].sort((a, b) => b.total - a.total);
      if (top.length > 1 && !top[0].folded) { const x = top[0].total - top[1].total; top[0].total -= x; top[0].chips += x; }
      const pot = this.pot, ace = {};
      if (live.length === 1) give([live[0].id], pot, 'solo');
      else {
        // One pot per all-in level.
        const levels = [...new Set(live.map(p => p.total))].sort((a, b) => a - b);
        const left = live.map(p => p.cards.filter(c => !c.gone));
        let prev = 0;
        const pots = levels.map((lv, k) => {
          const cap = k === levels.length - 1 ? Infinity : lv;
          const amount = this.players.reduce((t, p) => t + Math.max(0, Math.min(p.total, cap) - prev), 0);
          prev = lv;
          return { amount, in: this.after(this.dealer).filter(p => live.includes(p) && p.total >= lv).map(p => live.indexOf(p)) };
        });
        const ids = a => a.map(i => live[i].id), shared = pots.filter(p => p.in.length > 1);
        const res = this.rules.oneAce ? oneAce(shared, left, this.rules) : shared.map(p => compare(left, p.in, this.rules));
        pots.forEach(({ amount, in: el }) => {
          if (el.length === 1) return give(ids(el), amount);
          const w = res.shift();
          if (w.vegas) give(ids(w.vegas), amount, 'vegas');
          else { give(ids(w.max), Math.ceil(amount / 2), 'max'); give(ids(w.min), Math.floor(amount / 2), 'min'); }
        });
      }
      for (const id in won) this.get(id).chips += won[id];
      // The value each winning ace was used for, to show it.
      if (this.rules.oneAce) for (const p of live) if (p.cards.some(c => c.r === 1 && !c.gone)) { const t = tags[p.id]; if (t?.has('max') !== t?.has('min')) ace[p.id] = t.has('max') ? 11 : 1; }
      this.result = { pot, ace, showdown: live.length > 1,
        wins: Object.keys(won).filter(id => won[id]).map(id => ({ id, name: this.get(id).name, amount: won[id], tags: [...(tags[id] || [])] })) };
      for (const p of live) if (p.cards.every(c => c.gone)) p.vegas++;
      this.finish(live);
      this.crown();
    }
    finish(live) {
      const { pot } = this.result;
      this.history = [...this.history, {
        hand: this.hand, pot, board: this.board.slice(0, this.shown), wins: this.result.wins, final: this.result.final,
        hands: live.length > 1 ? live.map(p => ({ id: p.id, name: p.name, cards: p.cards.map(c => ({ r: c.r, s: c.s, gone: c.gone })) })) : []
      }].slice(-KEEP_HANDS);
      for (const p of this.players) p.bet = 0;
      this.turn = null; this.turnSeq++; this.phase = 'end';
    }

    // The last hand of a tournament: whoever takes the whole pot wins. If it is split, whoever has more chips does.
    settleFinal(live) {
      const left = live.map(p => p.cards.filter(c => !c.gone)), pot = this.pot;
      const w = (this.rules.oneAce ? oneAce([{ amount: pot, in: [0, 1] }], left, this.rules) : [compare(left, [0, 1], this.rules)])[0];
      const all = w.vegas ? w.vegas : w.max.length === 1 && w.min.length === 1 && w.max[0] === w.min[0] ? w.max : [], p = all.length === 1 ? live[all[0]] : null;
      if (p) p.chips += pot; else for (const q of live) q.chips += q.total;
      const [a, b] = live, champ = p || (a.chips === b.chips ? null : a.chips > b.chips ? a : b);
      this.result = { pot, ace: {}, showdown: true, final: p ? 'all' : champ ? 'chips' : 'level',
        wins: p ? [{ id: p.id, name: p.name, amount: pot, tags: w.vegas ? ['vegas'] : ['max', 'min'] }] : [] };
      for (const q of live) if (q.cards.every(c => c.gone)) q.vegas++;
      this.finish(live);
      if (champ) { this.someoneOut = true; this.win(champ); }
    }

    // What `me` is allowed to see: other players' hidden cards and face-down board cards are null.
    view(me) {
      const open = this.phase === 'end' && this.result.showdown, mine = this.get(me);
      return {
        rules: this.rules, champion: this.champion, seats: seats(this.rules),
        passing: this.phase === 'pass' && mine?.inHand && !mine.folded && !mine.give ? this.neighbours(me) : null,
        me, phase: this.phase, hand: this.hand, ante: this.ante, nextAnte: this.nextAnte, dueAnte: this.phase === 'end' ? this.dueAnte : null, stack: this.stack, dealer: this.dealer,
        final: this.final, finalNext: this.finalNext, duel: this.running && this.duel, lastBet: this.lastBet,
        pot: this.phase === 'end' ? this.result.pot : this.pot,
        turn: this.turn, turnSeq: this.turnSeq, curBet: this.curBet, options: this.options(me), result: this.result,
        board: this.board.map((c, i) => i < this.shown ? c : null),
        players: this.players.filter(p => !p.left || (this.running && p.inHand)).map(p => ({
          id: p.id, name: p.name, bot: p.bot, chips: p.chips, rebuys: p.rebuys, connected: p.connected, auto: !!p.auto,
          inHand: p.inHand, folded: p.folded, bet: p.bet, last: p.last,
          cards: p.cards.map(c => p.id === me ? c : c.gone || (open && !p.folded) ? { r: c.r, s: c.s, gone: c.gone } : null),
          chose: this.phase === 'pass' && !!p.give
        }))
      };
    }
  }

  // Practice opponent: it only uses the view a real player would get.
  function botMove(v, level = 'normal', rand = Math.random) {
    const o = v.options, me = v.players.find(p => p.id === v.me);
    const key = c => c.r * 4 + c.s, up = v.board.filter(Boolean), { rules } = v;
    const seen = new Set([...up, ...v.players.flatMap(p => p.cards.filter(Boolean))].map(key));
    const rest = deck().filter(c => !seen.has(key(c)));
    const mine = me.cards.filter(c => !c.gone);
    const foes = v.players.filter(p => p.inHand && !p.folded && p !== me).map(p => p.cards.filter(c => !c).length);
    const N = 250;
    let share = 0;
    for (let t = 0; t < N; t++) {
      const d = shuffle(rest.slice(), n => Math.floor(rand() * n));
      // A card still in hand cannot match a rank already turned over.
      const draw = () => d.splice(d.findIndex(c => !up.some(u => same(c, u, rules))), 1)[0];
      let hands = [mine, ...foes.map(n => Array.from({ length: n }, draw))];
      const middle = new Set(up.map(c => c.r));
      for (let k = up.length; k < v.board.length && d.length && hands.every(h => h.length); k++) {
        const c = d.pop();
        if (rules.unpaired && middle.has(c.r)) { k--; continue; }
        middle.add(c.r);
        hands = hands.map(h => h.filter(x => !same(x, c, rules)));
      }
      const w = winners(hands, rules), part = a => a.includes(0) ? 1 / a.length : 0;
      share += w.vegas ? part(w.vegas) : (part(w.max) + part(w.min)) / 2;
    }
    share /= N;
    const fair = 1 / (foes.length + 1), easy = level === 'easy';
    // An easy opponent misjudges its hand, seldom raises and calls too much.
    if (easy) share += (rand() - .5) * fair * 1.2;
    const mood = rand() * (easy ? 2.5 : 1);
    const wantsRaise = o.canRaise && ((share > fair * 1.3 && mood < .45) || mood < .05) && v.curBet < v.pot;
    if (wantsRaise) {
      const to = v.curBet + Math.round(v.pot * (.3 + rand() * .4) / v.ante) * v.ante;
      return { type: 'raise', to: Math.max(o.minTo, Math.min(o.maxTo, to)) };
    }
    if (!o.toCall) return { type: 'check' };
    return { type: share * (v.pot + o.toCall) > o.toCall * (easy ? .6 : 1.05) ? 'call' : 'fold' };
  }

  // Keeps the three cards furthest from an average hand, and pairs when it can.
  function botPass(v) {
    const cards = v.players.find(p => p.id === v.me).cards;
    let best = [0, 1], top = -1;
    for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
      const keep = cards.filter((_, k) => k !== i && k !== j), mean = keep.length * 6.5;
      const score = Math.max(high(keep) - mean, mean - low(keep)) + 3 * (keep.length - new Set(keep.map(c => c.r)).size);
      if (score > top) { top = score; best = [i, j]; }
    }
    return best;
  }

  /* ---- Odds, for the curiosities after a hand ---- */
  const choose = (n, k) => { let x = 1; for (let i = 0; i < k; i++) x = x * (n - i) / (i + 1); return x; };
  // Same-rank groups, largest first: [2, 1] is a pair and another card.
  function groups(cards) {
    const n = {};
    for (const c of cards) n[c.r] = (n[c.r] || 0) + 1;
    return Object.values(n).sort((a, b) => b - a);
  }
  // How often a dealt hand has these groups.
  function groupOdds(g) {
    let ways = 1, ranks = 13, size = 0;
    for (const n of new Set(g)) {
      const k = g.filter(x => x === n).length;
      ways *= choose(ranks, k) * choose(4, n) ** k; ranks -= k; size += n * k;
    }
    return ways / choose(52, size);
  }
  // Exact chance that the cards still to come discard the whole hand, if nobody ends it first.
  function vegasOdds(cards, up, rules = RULES) {
    const left = Array(14).fill(4), memo = new Map(); left[0] = 0;
    for (const c of [...cards, ...up]) left[c.r]--;
    if (rules.unpaired) for (const c of up) left[c.r] = 0;
    // Counts the ways the rest of the middle can be dealt: [that empty the hand, in all].
    const count = (need, left, n) => {
      if (!n) return [need.length ? 0 : 1, 1];
      const key = need + '|' + left + '|' + n;
      if (memo.has(key)) return memo.get(key);
      const sum = [0, 0];
      for (let r = 1; r < 14; r++) if (left[r] > 0) {
        const then = left.slice(); then[r] = rules.unpaired ? 0 : left[r] - 1;
        const x = count(need.filter(q => !same({ r: q }, { r }, rules)), then, n - 1);
        sum[0] += left[r] * x[0]; sum[1] += left[r] * x[1];
      }
      memo.set(key, sum);
      return sum;
    };
    const need = [...new Set(cards.filter(c => !up.some(u => same(c, u, rules))).map(c => c.r))];
    const [good, all] = count(need, left, rules.board - up.length);
    return good / all;
  }
  // Estimated chances against `foes` random hands, if nobody folds. Ties count as wins.
  function odds(cards, up, foes, rules = RULES, N = 3000, rand = Math.random) {
    const seen = new Set([...cards, ...up].map(c => c.r * 4 + c.s)), d = deck().filter(c => !seen.has(c.r * 4 + c.s));
    const keep = (h, c) => h.filter(x => !same(x, c, rules)), more = rules.board - up.length, used = more + foes * rules.hand;
    const mine = up.reduce(keep, cards), sum = { max: 0, min: 0, any: 0, lose: 0 };
    let n = 0;
    for (let tries = 0; n < N && tries < N * 20; tries++) {
      for (let i = 0; i < used; i++) { const j = i + Math.floor(rand() * (d.length - i)); [d[i], d[j]] = [d[j], d[i]]; }
      const next = d.slice(0, more);
      if (rules.unpaired && new Set([...up, ...next].map(c => c.r)).size < rules.board) continue;
      let hands = [mine];
      for (let i = 0; i < foes; i++) hands.push(up.reduce(keep, d.slice(more + i * rules.hand, more + (i + 1) * rules.hand)));
      // Someone with no cards would have ended the hand already.
      if (hands.some(h => !h.length)) continue;
      n++;
      if (next.some(c => mine.some(x => same(x, c, rules)))) sum.lose++;
      for (const c of next) { hands = hands.map(h => keep(h, c)); if (hands.some(h => !h.length)) break; }
      const w = winners(hands, rules), v = !!w.vegas?.includes(0), hi = v || !!w.max?.includes(0), lo = v || !!w.min?.includes(0);
      sum.max += hi; sum.min += lo; sum.any += hi || lo;
    }
    for (const k in sum) sum[k] /= n || 1;
    return sum;
  }

  return { Game, same, groups, groupOdds, vegasOdds, odds, botPass, RULES, PRESETS, LEVELS, BOT_NAMES, checkRules, seats, botMove, winners, low, high, deck, MAX_PLAYERS };
});
