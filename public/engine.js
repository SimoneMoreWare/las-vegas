// Las Vegas rules. No dependencies: the same file runs on the server and in the browser.
// Errors and player actions are codes; the page translates them.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.LasVegas = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const HAND = 3, BOARD = 5, MAX_PLAYERS = 10, KEEP_HANDS = 20, KEEP_PAST = 30;
  const err = m => { throw Object.assign(new Error(m), { user: true }); };

  // Card: {r: 1..13, s: 0..3}
  const deck = () => Array.from({ length: 52 }, (_, i) => ({ r: i % 13 + 1, s: Math.floor(i / 13) }));
  function shuffle(a, randInt) {
    for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const low = h => h.reduce((t, c) => t + Math.min(c.r, 10), 0);              // ace = 1
  const high = h => h.reduce((t, c) => t + (c.r === 1 ? 11 : Math.min(c.r, 10)), 0); // ace = 11

  // Hands (remaining cards only) -> who wins what. Indexes refer to `hands`.
  function winners(hands) {
    const idx = hands.map((_, i) => i);
    const vegas = idx.filter(i => !hands[i].length);
    if (vegas.length) return { vegas };
    const H = Math.max(...hands.map(high)), L = Math.min(...hands.map(low));
    return { max: idx.filter(i => high(hands[i]) === H), min: idx.filter(i => low(hands[i]) === L) };
  }
  const split = (amount, n) => Array.from({ length: n }, (_, i) => Math.floor(amount / n) + (i < amount % n ? 1 : 0));

  class Game {
    constructor({ ante = 10, stack = 1000, randInt = n => Math.floor(Math.random() * n) } = {}) {
      Object.assign(this, { ante, stack, randInt, players: [], phase: 'lobby', hand: 0, board: [], shown: 0,
        turn: null, turnSeq: 0, curBet: 0, minRaise: ante, dealer: null, result: null,
        nextAnte: null, history: [], past: [] });
    }
    get(id) { return this.players.find(p => p.id === id); }
    get running() { return this.phase === 'bet' || this.phase === 'reveal'; }
    get live() { return this.players.filter(p => p.inHand && !p.folded); }
    get pot() { return this.players.reduce((t, p) => t + p.total, 0); }

    add(id, name) {
      this.players = this.players.filter(p => !p.left || (this.running && p.total));
      if (this.players.length >= MAX_PLAYERS) err('table_full');
      const p = { id, name, chips: this.stack, rebuys: 0, hands: 0, vegas: 0, connected: true, left: false,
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
      if (p.hands) this.past = [...this.past, { ...this.score(p), chips: 0, left: true }].slice(-KEEP_PAST);
    }
    rebuy(id) {
      const p = this.get(id);
      if (!p || p.chips > 0 || (this.running && p.inHand)) err('cannot_rebuy');
      p.chips = this.stack; p.rebuys++;
    }
    // Mid-hand the new ante waits for the next deal.
    setAnte(n) {
      if (!Number.isInteger(n) || n < 1 || n * 5 > this.stack) err('bad_stakes');
      if (this.running) this.nextAnte = n; else { this.ante = n; this.nextAnte = null; }
    }
    // Net of rebuys: chips bet in a running hand are not lost yet.
    score(p) {
      const chips = p.chips + (this.running && !p.left ? p.total : 0);
      return { id: p.id, name: p.name, chips, net: chips - this.stack * (1 + p.rebuys), rebuys: p.rebuys, vegas: p.vegas, hands: p.hands, left: false };
    }
    // Everything here has already been shown to the whole table.
    stats() {
      const scores = [...this.players.filter(p => !p.left).map(p => this.score(p)), ...this.past];
      return { scores: scores.sort((a, b) => b.net - a.net), history: [...this.history].reverse() };
    }
    ready() { return this.players.filter(p => p.connected && !p.left && p.chips > 0); }

    start() {
      if (this.running) err('hand_running');
      if (this.ready().length < 2) err('need_two');
      // The deal moves clockwise, even if the previous dealer has left.
      const order = this.after(this.dealer);
      this.players = this.players.filter(p => !p.left);
      const inHand = this.ready();
      this.dealer = order.find(p => inHand.includes(p)).id;
      if (this.nextAnte) { this.ante = this.nextAnte; this.nextAnte = null; }
      const d = shuffle(deck(), this.randInt);
      for (const p of this.players) {
        const on = inHand.includes(p);
        Object.assign(p, { inHand: on, folded: false, bet: 0, total: 0, acted: false, last: '', cards: [] });
        if (on) {
          p.cards = d.splice(0, HAND).map(c => ({ ...c, gone: false }));
          const a = Math.min(this.ante, p.chips);
          p.chips -= a; p.total = a; p.hands++;
        }
      }
      this.board = d.splice(0, BOARD);
      this.shown = 0; this.result = null; this.hand++;
      this.round();
    }

    // Players in seat order, starting after `id`.
    after(id) {
      const i = this.players.findIndex(p => p.id === id);
      return [...this.players.slice(i + 1), ...this.players.slice(0, i + 1)];
    }
    canAct(p) { return p.inHand && !p.folded && p.chips > 0; }

    round() {
      this.curBet = 0; this.minRaise = this.ante;
      for (const p of this.players) { p.bet = 0; p.acted = false; if (p.inHand && !p.folded) p.last = p.chips ? '' : 'allin'; }
      if (this.players.filter(p => this.canAct(p)).length < 2) return this.close();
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
      if (this.shown < BOARD) this.phase = 'reveal'; else this.settle();
    }

    options(id) {
      if (this.phase !== 'bet' || this.turn !== id) return null;
      const p = this.get(id), all = p.bet + p.chips;
      return { toCall: Math.min(this.curBet - p.bet, p.chips), canRaise: all > this.curBet,
        minTo: Math.min(this.curBet + this.minRaise, all), maxTo: all };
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
        this.curBet = to;
        for (const q of this.players) if (q !== p) q.acted = false;
        p.last = p.chips ? (was ? 'raise' : 'bet') : 'allin';
      } else err('bad_move');
      p.acted = true;
      this.next(id);
    }
    fold(p) {
      p.folded = true; p.last = 'fold';
      if (this.live.length === 1) return this.settle();
      if (this.turn === p.id) this.next(p.id);
    }
    // Out of time: check if free, otherwise fold.
    timeout() {
      const o = this.options(this.turn);
      if (o) this.act(this.turn, o.toCall ? 'fold' : 'check');
    }

    // Turns the next card over and discards matching ranks.
    reveal() {
      if (this.phase !== 'reveal') return;
      const c = this.board[this.shown++];
      for (const p of this.live) for (const h of p.cards) if (h.r === c.r) h.gone = true;
      if (this.live.some(p => p.cards.every(h => h.gone))) return this.settle();
      this.round();
    }

    settle() {
      const won = {}, tags = {}, live = this.live;
      const give = (ids, amount, tag) => split(amount, ids.length).forEach((a, i) => {
        won[ids[i]] = (won[ids[i]] || 0) + a;
        if (tag) (tags[ids[i]] = tags[ids[i]] || new Set()).add(tag);
      });
      // The uncalled part of a bet goes back.
      const top = [...this.players].sort((a, b) => b.total - a.total);
      if (top.length > 1 && !top[0].folded) { const x = top[0].total - top[1].total; top[0].total -= x; top[0].chips += x; }
      const pot = this.pot;
      if (live.length === 1) give([live[0].id], pot, 'solo');
      else {
        // One pot per all-in level.
        const levels = [...new Set(live.map(p => p.total))].sort((a, b) => a - b);
        let prev = 0;
        levels.forEach((lv, k) => {
          const cap = k === levels.length - 1 ? Infinity : lv;
          const amount = this.players.reduce((t, p) => t + Math.max(0, Math.min(p.total, cap) - prev), 0);
          prev = lv;
          const el = this.after(this.dealer).filter(p => live.includes(p) && p.total >= lv);
          if (el.length === 1) return give([el[0].id], amount);
          const w = winners(el.map(p => p.cards.filter(c => !c.gone))), ids = a => a.map(i => el[i].id);
          if (w.vegas) give(ids(w.vegas), amount, 'vegas');
          else { give(ids(w.max), Math.ceil(amount / 2), 'max'); give(ids(w.min), Math.floor(amount / 2), 'min'); }
        });
      }
      for (const id in won) this.get(id).chips += won[id];
      this.result = { pot, showdown: live.length > 1,
        wins: Object.keys(won).filter(id => won[id]).map(id => ({ id, name: this.get(id).name, amount: won[id], tags: [...(tags[id] || [])] })) };
      for (const p of live) if (p.cards.every(c => c.gone)) p.vegas++;
      this.history = [...this.history, {
        hand: this.hand, pot, board: this.board.slice(0, this.shown), wins: this.result.wins,
        hands: live.length > 1 ? live.map(p => ({ id: p.id, name: p.name, cards: p.cards.map(c => ({ ...c })) })) : []
      }].slice(-KEEP_HANDS);
      for (const p of this.players) p.bet = 0;
      this.turn = null; this.turnSeq++; this.phase = 'end';
    }

    // What `me` is allowed to see: other players' hidden cards and face-down board cards are null.
    view(me) {
      const open = this.phase === 'end' && this.result.showdown;
      return {
        me, phase: this.phase, hand: this.hand, ante: this.ante, nextAnte: this.nextAnte, stack: this.stack, dealer: this.dealer,
        pot: this.phase === 'end' ? this.result.pot : this.pot,
        turn: this.turn, turnSeq: this.turnSeq, curBet: this.curBet, options: this.options(me), result: this.result,
        board: this.board.map((c, i) => i < this.shown ? c : null),
        players: this.players.filter(p => !p.left || (this.running && p.inHand)).map(p => ({
          id: p.id, name: p.name, chips: p.chips, rebuys: p.rebuys, connected: p.connected,
          inHand: p.inHand, folded: p.folded, bet: p.bet, last: p.last,
          cards: p.cards.map(c => p.id === me || c.gone || (open && !p.folded) ? c : null)
        }))
      };
    }
  }

  // Practice opponent: it only uses the view a real player would get.
  function botMove(v, rand = Math.random) {
    const o = v.options, me = v.players.find(p => p.id === v.me);
    const key = c => c.r * 4 + c.s, up = v.board.filter(Boolean), ranks = new Set(up.map(c => c.r));
    const seen = new Set([...up, ...v.players.flatMap(p => p.cards.filter(Boolean))].map(key));
    const rest = deck().filter(c => !seen.has(key(c)));
    const mine = me.cards.filter(c => !c.gone);
    const foes = v.players.filter(p => p.inHand && !p.folded && p !== me).map(p => p.cards.filter(c => !c).length);
    const N = 250;
    let share = 0;
    for (let t = 0; t < N; t++) {
      const d = shuffle(rest.slice(), n => Math.floor(rand() * n));
      // A card still in hand cannot match a rank already turned over.
      const draw = () => d.splice(d.findIndex(c => !ranks.has(c.r)), 1)[0];
      let hands = [mine, ...foes.map(n => Array.from({ length: n }, draw))];
      for (let k = up.length; k < BOARD && hands.every(h => h.length); k++) {
        const c = d.pop();
        hands = hands.map(h => h.filter(x => x.r !== c.r));
      }
      const w = winners(hands), part = a => a.includes(0) ? 1 / a.length : 0;
      share += w.vegas ? part(w.vegas) : (part(w.max) + part(w.min)) / 2;
    }
    share /= N;
    const fair = 1 / (foes.length + 1), mood = rand();
    const wantsRaise = o.canRaise && ((share > fair * 1.3 && mood < .45) || mood < .05) && v.curBet < v.pot;
    if (wantsRaise) {
      const to = v.curBet + Math.round(v.pot * (.3 + rand() * .4) / v.ante) * v.ante;
      return { type: 'raise', to: Math.max(o.minTo, Math.min(o.maxTo, to)) };
    }
    if (!o.toCall) return { type: 'check' };
    return { type: share * (v.pot + o.toCall) > o.toCall * 1.05 ? 'call' : 'fold' };
  }

  return { Game, botMove, winners, low, high, deck, MAX_PLAYERS };
});
