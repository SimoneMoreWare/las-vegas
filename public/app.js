'use strict';
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('lv-' + k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem('lv-' + k) : localStorage.setItem('lv-' + k, JSON.stringify(v)); } catch {} }
};
const { same, groups, groupOdds, vegasOdds, odds, Game, botMove, botPass, low, high, RULES, PRESETS, LEVELS, BOT_NAMES, checkRules, seats } = LasVegas;
const RANK = ['', 'A', 2, 3, 4, 5, 6, 7, 8, 9, 10, 'J', 'Q', 'K'], SUIT = ['♥', '♦', '♣', '♠'].map(s => s + '\uFE0E');
const num = n => n.toLocaleString(lang);
const red = c => c.s < 2 ? ' red' : '';
let picks = [], pickSeq = -1;
let v = null, link = null, raiseSeq = -1, lastTurn = -1, lastHand = null, toastT;

{ // bulbs along the edge of the sign
  const P = [[200, 69], [401, 158], [200, 267], [-1, 158]], out = [];
  P.forEach(([x, y], i) => { const [a, b] = P[(i + 1) % 4]; for (let k = 0; k < 10; k++) out.push(`<circle class="bulb" r="4.5" cx="${x + (a - x) * k / 10}" cy="${y + (b - y) * k / 10}"/>`); });
  $('bulbs').innerHTML = out.join('');
}

/* ---- Languages: English by default, the choice is remembered ---- */
let lang = store.get('lang') === 'it' ? 'it' : 'en';
// `$` is replaced through a function, so a name containing "$&" stays as typed.
const t = (k, x) => TEXT[lang][k].replaceAll(';
const tErr = e => TEXT[lang]['err_' + e.message] || t('err_generic');

/* ---- Table options: remembered for next time ---- */
const SHAPE = ['hand', 'board', 'open', 'faces', 'pass', 'unpaired', 'twoWinners'];
const CHOICES = { rebuy: [false, true], hand: [3, 4, 5], board: [3, 4, 5, 6], open: [0, 1, 2, 3], limit: ['none', 'pot', 'fixed'], faces: [false, true], twoWinners: [false, true], pass: [false, true], unpaired: [false, true], grow: [0, 5, 10, 20] };
let setup;
try { setup = checkRules(store.get('rules') || { rebuy: false }); } catch { setup = checkRules({ rebuy: false }); }
const shapeOf = name => ({ ...RULES, ...PRESETS[name] });
const presetOf = r => Object.keys(PRESETS).find(n => SHAPE.every(k => shapeOf(n)[k] === r[k])) || 'custom';
const choiceText = (k, x) => k === 'rebuy' ? t('rb_' + x) : k === 'limit' ? t('l_' + x) : k === 'grow' ? (x ? t('every', x) : t('never')) : typeof x === 'boolean' ? t(x ? 'yes' : 'no') : x;
function drawOptions() {
  const field = k => `<label><span>${t('o_' + k)}</span><select id="o-${k}" data-k="${k}">${CHOICES[k].map((x, i) => `<option value="${i}"${x === setup[k] ? ' selected' : ''}>${choiceText(k, x)}</option>`).join('')}</select></label>`;
  const now = presetOf(setup), names = [...Object.keys(PRESETS), ...(now === 'custom' ? ['custom'] : [])];
  const plan = r => `<span class="plan" aria-hidden="true"><div>${Array.from({ length: r.board }, (_, i) => `<u class="${i < r.open ? 'f' : ''}"></u>`).join('')}</div><div>${'<u class="h"></u>'.repeat(r.hand)}</div></span>`;
  $('versions').innerHTML = names.map(n => `<button id="v-${n}" data-v="${n}" aria-pressed="${n === now}">${plan(n === 'custom' ? setup : shapeOf(n))}${t('p_' + n)}</button>`).join('');
  $('presetNote').textContent = TEXT[lang].sum(setup) + ' ' + t('upTo', seats(setup));
  $('optMain').innerHTML = field('rebuy');
  $('optMore').innerHTML = Object.keys(CHOICES).filter(k => k !== 'rebuy').map(field).join('');
}
function changeSetup(x) {
  setup = { ...setup, ...x };
  if (setup.open >= setup.board) setup.open = setup.board - 1;
  store.set('rules', setup);
  const id = document.activeElement?.id;
  drawOptions(); drawRules(); $(id)?.focus();
}
$('versions').onclick = e => { const n = e.target.closest('button')?.dataset.v; if (n && n !== 'custom') changeSetup(Object.fromEntries(SHAPE.map(k => [k, shapeOf(n)[k]]))); };
for (const id of ['optMain', 'optMore']) $(id).onchange = e => { const k = e.target.dataset.k; changeSetup({ [k]: CHOICES[k][e.target.value] }); };
for (const id of ['ante', 'stack']) { const x = String(store.get(id)); if ([...$(id).options].some(o => o.text === x)) $(id).value = x; $(id).onchange = e => store.set(id, +e.target.value); }
let level = LEVELS.includes(store.get('level')) ? store.get('level') : 'normal';
const drawLevels = () => $('botLevel').innerHTML = LEVELS.map(l => `<option value="${l}"${l === level ? ' selected' : ''}>${t('lv_' + l)}</option>`).join('');
$('botLevel').onchange = e => { level = e.target.value; store.set('level', level); };
// The rules always describe the table you are at, or the one you are about to create.
function drawRules() {
  const html = '<ul>' + TEXT[lang].list(v?.rules || setup).filter(Boolean).map(x => `<li>${x}</li>`).join('') + '</ul>';
  document.querySelectorAll('.rulesText').forEach(el => setHTML(el, html));
}
function setLang(l) {
  lang = l; document.documentElement.lang = l;
  document.querySelectorAll('[data-t]').forEach(el => el.textContent = t(el.dataset.t));
  document.querySelectorAll('[data-tp]').forEach(el => { el.placeholder = t(el.dataset.tp); el.setAttribute('aria-label', t(el.dataset.tp)); });
  document.querySelectorAll('[data-ta]').forEach(el => el.setAttribute('aria-label', t(el.dataset.ta)));
  drawOptions(); drawRules(); drawLevels();
  document.querySelectorAll('[data-lang]').forEach(el => el.setAttribute('aria-pressed', el.dataset.lang === l));
  showSound(); showMotion(); showInvite(); if ($('curio').open) showCurio();
  if (v) { render(v); refreshStats(true); }
}
document.querySelectorAll('[data-lang]').forEach(el => el.onclick = () => { store.set('lang', el.dataset.lang); setLang(el.dataset.lang); });

function toast(m) { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 3200); }
function setHTML(el, h) { if (el._h !== h) { el._h = h; el.innerHTML = h; } }

/* ---- Sounds: made on the spot, nothing to download ---- */
let audio = null, soundOn = store.get('sound') !== false;
// Phones only allow sound after a touch.
addEventListener('pointerdown', () => { if (!soundOn) return; try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume().catch(() => {}); } catch {} }, true);
function tone(freq, at, len, type = 'triangle', vol = .16) {
  const o = audio.createOscillator(), g = audio.createGain(), s = audio.currentTime + at;
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, s); g.gain.exponentialRampToValueAtTime(.0001, s + len);
  o.connect(g).connect(audio.destination); o.start(s); o.stop(s + len);
}
function noise(len, freq) {
  const b = audio.createBuffer(1, audio.sampleRate * len, audio.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
  s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = .5;
  s.connect(f).connect(g).connect(audio.destination); s.start();
}
const SOUNDS = {
  deal: () => [0, 90, 180, 270].forEach(ms => setTimeout(() => noise(.09, 2600), ms)),
  card: () => noise(.13, 2200), chips: () => [0, .05, .09].forEach((a, i) => tone(2100 + i * 380, a, .07, 'sine', .1)),
  turn: () => { tone(660, 0, .16); tone(880, .12, .24); }, win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .1, .32)),
  vegas: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * .11, .4, 'square', .07)), pop: () => tone(520, 0, .1, 'sine')
};
function play(k) { if (soundOn && audio?.state === 'running' && !document.hidden) try { SOUNDS[k](); } catch {} }
let heard = null;
function soundsFor(s) {
  const now = { hand: s.hand, shown: s.board.filter(Boolean).length, seq: s.turnSeq, phase: s.phase, pot: s.pot }, was = heard;
  heard = now;
  if (!was) return;
  if (now.phase === 'end' && was.phase !== 'end') return play(s.result.wins.some(w => w.tags.includes('vegas')) ? 'vegas' : s.result.wins.some(w => w.id === s.me) ? 'win' : 'card');
  if (now.hand !== was.hand) play('deal');
  else if (now.shown > was.shown) play('card');
  else if (now.pot > was.pot) play('chips');
  if (s.options && !s.paused && now.seq !== was.seq) play('turn');
}
function showSound() { $('sound').setAttribute('aria-pressed', soundOn); $('soundText').textContent = t(soundOn ? 'soundOn' : 'soundOff'); }
$('sound').onclick = () => { soundOn = !soundOn; store.set('sound', soundOn); showSound(); play('pop'); };

/* ---- Reactions ---- */
const REACT = { clap: '👏', laugh: '😂', shock: '😱', angry: '😡', luck: '🍀', money: '💸' };
$('reacts').innerHTML = Object.entries(REACT).map(([k, e]) => `<button data-k="${k}" data-ta="r_${k}">${e}</button>`).join('');
const openReacts = on => { $('reacts').hidden = !on; $('reactBtn').setAttribute('aria-expanded', on); };
$('reactBtn').onclick = () => openReacts($('reacts').hidden);
$('reacts').onclick = e => { const k = e.target.closest('button')?.dataset.k; if (k) { openReacts(false); link?.send('react', { kind: k }); } };
addEventListener('pointerdown', e => { if (!e.target.closest('#reacts,#reactBtn')) openReacts(false); });
function popReaction({ id, kind }) {
  if (!v || !Object.hasOwn(REACT, kind)) return;
  const el = seatOf(id);
  if (!el) return;
  play('pop');
  floating('pop', REACT[kind], middle(el), calm() ? [{ opacity: 1 }, { opacity: 1 }] : [{ transform: 'translate(-50%,-50%) scale(.3)' }, { transform: 'translate(-50%,-50%) scale(1.15)', offset: .12 }, { transform: 'translate(-50%,-60%) scale(1)', opacity: 1, offset: .7 }, { transform: 'translate(-50%,-130%)', opacity: 0 }], { duration: 1900 });
}

/* ---- Connections: server or local table ---- */
async function post(name, body) {
  let r, d;
  try { r = await fetch('api/' + name, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); d = await r.json(); }
  catch { throw new Error('no_connection'); }
  if (!r.ok) throw Object.assign(new Error(d.error), { status: r.status });
  return d;
}
function online(seat) {
  store.set('seat', seat);
  let es, retry, closed = false;
  const open = () => {
    es = new EventSource(`api/stream?code=${seat.code}&token=${seat.token}`);
    es.onmessage = e => { if (!closed) render(JSON.parse(e.data)); };
    es.addEventListener('kicked', () => { if (!closed) { home(); toast(t('err_kicked')); } });
    es.addEventListener('react', e => { if (!closed) popReaction(JSON.parse(e.data)); });
    es.onerror = () => {
      if (closed) return;
      es.close(); clearTimeout(retry);
      toast(t('reconnecting'));
      retry = setTimeout(async () => {
        try { await post('check', seat); } catch (e) { if (e.status === 404) { if (!closed) { home(); toast(tErr(e)); } return; } }
        if (!closed) open();
      }, 1500);
    };
  };
  open();
  // Free hosts stop a server that gets no requests: keep it awake while someone is at the table.
  const awake = setInterval(() => fetch('api/ping').catch(() => {}), 5 * 60000);
  return {
    stats: () => post('stats', seat),
    send: (name, extra) => post(name, { ...seat, ...extra }).catch(e => toast(tErr(e))),
    close(leave) { closed = true; clearInterval(awake); clearTimeout(retry); es.close(); store.set('seat', null); if (leave) post('leave', seat).catch(() => {}); }
  };
}
function solo(name) {
  const randInt = n => { const a = new Uint32Array(1), m = 2 ** 32 - 2 ** 32 % n; do crypto.getRandomValues(a); while (a[0] >= m); return a[0] % n; };
  let g, timer;
  const fresh = () => {
    g = new Game({ randInt, rules: setup, ante: +$('ante').value, stack: +$('stack').value });
    g.add('me', name); BOT_NAMES.slice(0, 3).forEach((n, i) => g.add('b' + i, n));
    lastHand = heard = null;
  };
  const sync = () => {
    clearTimeout(timer);
    for (const p of g.players) if (g.phase === 'pass' && p.id !== 'me' && p.inHand && !p.give) g.give(p.id, botPass(g.view(p.id)));
    render({ ...g.view('me'), host: 'me', solo: true, left: null });
    if (g.phase === 'reveal') timer = setTimeout(() => { g.reveal(); sync(); }, 1300);
    else if (g.phase === 'bet' && g.turn !== 'me') timer = setTimeout(() => { const m = botMove(g.view(g.turn)); g.act(g.turn, m.type, m.to); sync(); }, g.get('me').folded || !g.get('me').inHand ? 500 : 1000);
  };
  const begin = () => { if (g.rules.rebuy) for (const p of g.players) if (p.id !== 'me' && !p.chips) g.rebuy(p.id); g.start(); };
  fresh(); begin(); sync();
  return {
    stats: async () => g.stats(),
    send(name, x) { try { name === 'restart' ? (fresh(), begin()) : name === 'act' ? (x.type === 'pass' ? g.give('me', x.pick) : g.act('me', x.type, x.to)) : name === 'start' ? begin() : g.rebuy('me'); } catch (e) { toast(tErr(e)); } sync(); },
    close() { clearTimeout(timer); }
  };
}

/* ---- Cards and players ---- */
const pic = (id, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><use href="#${id}"/></svg>`;
const cardFace = c => `<b>${RANK[c.r]}</b>${pic('s' + c.s, 'pip')}${pic((c.r > 10 ? 'r' + c.r : 's' + c.s), c.r > 10 || c.r === 1 ? 'art big' : 'art')}`;
const cardName = c => RANK[c.r] + SUIT[c.s];
const mini = c => c ? `<div class="mini${red(c)}${c.gone ? ' gone' : ''}">${RANK[c.r]}${pic('s' + c.s)}</div>` : '<div class="mini back"></div>';
const COLORS = ['#e0457b', '#6a4bd0', '#d9731a', '#2176c7', '#a8328f', '#2f8f4e', '#c43c3c', '#7a5a2e', '#3c5a99', '#8a2f5f'];
const colorOf = name => COLORS[[...String(name)].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7) % COLORS.length];
const ava = name => `<div class="ava" style="--c:${colorOf(name)}"><svg class="ring" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" pathLength="1" stroke-dasharray="1"/></svg>${esc([...String(name)][0].toUpperCase())}</div>`;
const PC = '<i class="pc">PC</i>';

/* ---- Motion: answers what just happened, never decoration, with a switch in the menu ---- */
// On for everyone, whatever the device says: the switch is in the menu.
const still = () => store.get('motion') === false, calm = () => still() || document.hidden;
function showMotion() {
  document.documentElement.classList.toggle('calm', still());
  $('motion').setAttribute('aria-pressed', !still());
  $('motionText').textContent = t(still() ? 'motionOff' : 'motionOn');
}
$('motion').onclick = () => { store.set('motion', still()); showMotion(); };
const middle = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const seatOf = id => id === v?.me ? $('seat').querySelector('.ava') : document.querySelector(`[data-pid="${CSS.escape(id)}"] .ava`);
function floating(cls, text, [x, y], frames, opts) {
  const el = document.createElement('div');
  el.className = cls; el.textContent = text; el.style.left = x + 'px'; el.style.top = y + 'px';
  document.body.append(el);
  const ms = opts.duration + (opts.delay || 0);
  if (el.animate) el.animate(frames, { fill: 'both', ...opts });
  setTimeout(() => el.remove(), ms + 60);
}
function flyChips(from, to, n, delay = 0) {
  if (!from || !to || calm()) return;
  const a = middle(from), b = middle(to);
  for (let i = 0; i < n; i++) {
    const dx = b[0] - a[0], dy = b[1] - a[1], side = (i % 2 ? 1 : -1) * (14 + i * 5);
    floating('chip', '', a, [{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-50%)', opacity: 1, offset: .12 },
      { transform: `translate(calc(-50% + ${dx / 2 + side}px),calc(-50% + ${dy / 2 - 20}px))`, offset: .55 }, { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.8)`, opacity: 1, offset: .95 }, { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.5)`, opacity: 0 }],
      { duration: 520, delay: delay + i * 55, easing: 'cubic-bezier(.45,.05,.4,1)' });
  }
}
let potShown = 0, potTimer;
function rollPot(to, label) {
  const draw = n => { $('pot').innerHTML = `<small>${label}</small>${num(n)}`; potShown = n; };
  cancelAnimationFrame(potTimer);
  const from = potShown, start = performance.now();
  if (calm() || to <= from) return draw(to);
  const step = now => { const k = Math.min(1, (now - start) / 450); draw(Math.round(from + (to - from) * k)); if (k < 1) potTimer = requestAnimationFrame(step); };
  step(start);
}
let boomTimer;
function boom(big, small) {
  const colors = ['#ffc93c', '#f4505f', '#ffa9bd', '#3fb9b4', '#fff5e1'];
  $('boom').innerHTML = `<b>${big}</b><span>${small}</span>` + Array.from({ length: calm() ? 0 : 36 }, (_, i) => `<i class="conf" style="left:${Math.random() * 100}%;background:${colors[i % 5]}"></i>`).join('');
  $('boom').hidden = false;
  if (!calm()) {
    $('boom').querySelector('b').animate?.([{ transform: 'scale(.2) rotate(-14deg)', opacity: 0 }, { transform: 'scale(1.14) rotate(-5deg)', opacity: 1, offset: .6 }, { transform: 'rotate(-5deg)' }], { duration: 520, easing: 'ease-out', fill: 'both' });
    $('boom').querySelectorAll('.conf').forEach(c => c.animate?.([{ transform: 'none' }, { transform: `translate(${Math.random() * 160 - 80}px,110vh) rotate(${Math.random() * 1400 - 700}deg)` }], { duration: 1500 + Math.random() * 1300, delay: Math.random() * 500, fill: 'both' }));
  }
  clearTimeout(boomTimer); boomTimer = setTimeout(() => $('boom').hidden = true, 2600);
}
function ring(el, left, total) {
  const c = el?.querySelector('.ring circle');
  if (!c) return;
  c.getAnimations?.().forEach(a => a.cancel());
  if (left == null) return;
  const at = left / total;
  c.animate?.([{ strokeDashoffset: 1 - at, stroke: '#ffc93c' }, { strokeDashoffset: 1 - at * .25, stroke: '#ffc93c', offset: .75 }, { strokeDashoffset: 1, stroke: '#ff5b6a' }], { duration: Math.max(1, left), fill: 'forwards' });
}
// Compares two views of the table and shows the difference.
let was = null, curio = null;
function motion(s, fresh) {
  const old = was; was = s;
  if (fresh) document.querySelectorAll('.plus,.chip').forEach(el => el.remove()); // left over from the last hand
  if (!old) return;
  const end = s.phase === 'end' && old.phase !== 'end', pot = $('pot');
  if (fresh && s.phase !== 'lobby' && !calm()) {
    const from = middle(pot);
    [...$('hand').querySelectorAll('button'), ...$('foes').querySelectorAll('.mini')].forEach((el, i) => {
      const [x, y] = middle(el);
      el.animate?.([{ transform: `translate(${from[0] - x}px,${from[1] - y}px) rotate(-25deg) scale(.4)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, delay: Math.min(i * 45, 900), easing: 'cubic-bezier(.2,1,.3,1)', fill: 'backwards' });
    });
  }
  for (const p of s.players) {
    const q = old.players.find(x => x.id === p.id), paid = q ? q.chips - p.chips : 0;
    if (paid > 0 && !end) flyChips(seatOf(p.id), pot, Math.min(5, 1 + Math.floor(Math.log10(paid))));
  }
  if (!end) return;
  pot.classList.add('lit'); setTimeout(() => pot.classList.remove('lit'), 2200);
  s.result.wins.forEach((w, i) => {
    const el = seatOf(w.id);
    if (!el) return;
    flyChips(pot, el, 6, 500 + i * 120);
    if (!calm()) floating('plus', '+' + num(w.amount), middle(el), [{ transform: 'translate(-50%,-20%) scale(.5)', opacity: 0 }, { transform: 'translate(-50%,-90%) scale(1.1)', opacity: 1, offset: .2 }, { transform: 'translate(-50%,-110%)', opacity: 1, offset: .75 }, { transform: 'translate(-50%,-150%)', opacity: 0 }], { duration: 2000, delay: 900 + i * 120 });
  });
  const vegas = s.result.wins.filter(w => w.tags.includes('vegas'));
  if (s.champion) boom(esc(s.champion.name), s.champion.id === s.me ? t('youChampion') : t('champion', esc(s.champion.name)));
  else if (vegas.length) boom('Las Vegas!', vegas.map(w => w.id === s.me ? t('youWin') + ' ' + num(w.amount) : t('wins', esc(w.name)) + ' ' + num(w.amount)).join(', '));
}

/* ---- The low to high scale ---- */
function drawRail(s, me, wins) {
  const top = 11 * s.rules.hand, at = x => 4 + 92 * x / top, end = s.phase === 'end' && s.result.showdown;
  const shown = end ? s.players.filter(p => p.inHand && !p.folded) : me.inHand && !me.folded ? [me] : [];
  const said = {};
  let h = '', say = '';
  for (const p of shown) {
    const kept = p.cards.filter(c => c && !c.gone);
    if (!kept.length) continue;
    const lo = low(kept), hi = high(kept), tags = wins.find(w => w.id === p.id)?.tags || [], L = tags.includes('min'), H = tags.includes('max'), mine = p === me;
    if (mine) say = t('railSay', lo) + (hi !== lo ? t('railHigh', hi) : '');
    if (!mine && !L && !H) { h += [...new Set([lo, hi])].map(x => `<i class="dot" style="left:${at(x)}%;--c:${colorOf(p.name)}"></i>`).join(''); continue; }
    // Winners who tie share one label.
    const label = (on, c) => {
      if (!on || !end || said[c]) return '';
      said[c] = true;
      return `<small class="${c}">${wins.filter(w => w.tags.includes(c === 'up' ? 'min' : 'max')).map(w => w.id === s.me ? t('you') : esc(w.name)).join(', ')}</small>`;
    };
    if (hi !== lo && (mine || L && H)) h += `<i class="span" style="left:${at(lo)}%;width:${at(hi) - at(lo)}%"></i>`;
    if (hi === lo) h += `<i class="pin${L ? ' lo' : ''}${H ? ' hi' : ''}${L || H ? ' crown' : ''}" style="left:${at(lo)}%">${lo}${L ? label(1, 'up') : label(H, 'dn')}</i>`;
    else {
      if (mine || L) h += `<i class="pin lo${L ? ' crown' : ''}" style="left:${at(lo)}%">${lo}${label(L, 'up')}</i>`;
      if (mine || H) h += `<i class="pin hi${H ? ' crown' : ''}" style="left:${at(hi)}%">${hi}${label(H, 'dn')}</i>`;
    }
  }
  setHTML($('track'), h);
  $('rail').style.visibility = s.phase === 'lobby' ? 'hidden' : '';
  $('rail').setAttribute('aria-label', say || t('lowIs') + ' ' + t('highIs'));
}

/* ---- Drawing the table ---- */
function render(s) {
  const newTable = !v; v = s; s.at ??= Date.now();
  if (newTable) { drawRules(); was = null; potShown = 0; }
  if (pickSeq !== s.turnSeq) { pickSeq = s.turnSeq; picks = []; }
  const left = s.left == null ? null : Math.max(0, s.left - (Date.now() - s.at));
  if ($('setup').open) $('setup').close();
  $('home').hidden = true; $('game').hidden = false;
  soundsFor(s);
  $('share').hidden = !!s.solo; $('logo').hidden = !s.solo; $('reactBtn').style.visibility = s.solo ? 'hidden' : '';
  if (s.code) setHTML($('share'), t('invite', `<b>${esc(s.code)}</b>`));
  const me = s.players.find(p => p.id === s.me), end = s.phase === 'end', wins = end ? s.result.wins : [], lobby = s.phase === 'lobby';
  const won = id => wins.some(w => w.id === id), paid = id => wins.find(w => w.id === id)?.amount;
  const i = s.players.indexOf(me), foes = [...s.players.slice(i + 1), ...s.players.slice(0, i)];
  const fresh = lastHand !== s.hand; lastHand = s.hand;
  const pill = (p, x) => `<span class="pill${won(p.id) ? ' win' : ['raise', 'bet', 'allin'].includes(p.last) && !end ? ' hot' : ''}">${x}</span>`;

  /* other players */
  const n = foes.length;
  $('foes').className = n > 4 ? 'many' : '';
  $('foes').style.setProperty('--cols', n <= 3 ? Math.max(1, n) : n === 4 ? 4 : Math.ceil(n / 2)); $('foes').style.setProperty('--all', Math.max(1, n));
  setHTML($('foes'), foes.map((p, k) => {
    const open = end && s.result.showdown && p.inHand && !p.folded, kept = p.cards.filter(c => c && !c.gone), out = !s.rules.rebuy && !p.chips && (end || !p.inHand);
    const state = !p.connected ? t('offlineP') : won(p.id) ? '+' + num(paid(p.id)) : out ? t('out') : open ? (kept.length ? low(kept) + (high(kept) > low(kept) ? ' / ' + high(kept) : '') : 'Las Vegas!')
      : p.chose ? t('chose') : p.last ? t('did_' + p.last) + (p.bet ? ' ' + num(p.bet) : '') : !p.inHand && !lobby ? t('waiting') : p.id === s.dealer && !lobby ? t('dealer') : '';
    const mid = n > 1 ? Math.abs(k - (n - 1) / 2) / ((n - 1) / 2) : 0;
    return `<div data-pid="${esc(p.id)}" style="--dip:${n > 2 && n < 5 ? Math.round(mid * mid * 10) : 0}px" class="foe${p.folded || !p.connected || (!p.inHand && !lobby) ? ' out' : ''}${p.id === s.turn ? ' turn' : ''}${won(p.id) ? ' won' : ''}${state ? ' has' : ''}">
      <div class="who">${ava(p.name)}<div class="minis n${p.cards.length}${open ? ' show' : ''}">${p.cards.map(mini).join('')}</div></div>
      <strong>${esc(p.name)}${p.bot && !s.solo ? PC : ''}</strong><span class="money">${t('chips', num(p.chips))}</span>${pill(p, state)}</div>`;
  }).join(''));

  /* the middle */
  if ($('board').children.length !== s.rules.board) {
    $('board').innerHTML = '<div class="card"><div class="back"></div><div class="face"></div></div>'.repeat(s.rules.board);
    $('board').style.setProperty('--n', Math.max(5, s.rules.board));
  }
  [...$('board').children].forEach((el, k) => {
    const c = s.board[k], turned = c && !el.classList.contains('up');
    if (c) { el.lastChild.className = 'face' + red(c); setHTML(el.lastChild, cardFace(c)); }
    else if (fresh) setHTML(el.lastChild, '');
    el.classList.toggle('up', !!c);
    if (turned && was && s.players.some(p => p.inHand && !p.folded && p.cards.some(h => h?.gone && (h.r === c.r || s.rules.faces && h.r > 10 && c.r > 10)))) { el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 1300); }
  });
  $('board').style.display = lobby ? 'none' : '';
  if (fresh || lobby) potShown = 0;
  rollPot(lobby ? s.ante : s.pot, lobby ? t('ante') : t('pot'));

  const host = s.players.find(p => p.id === s.host), iHost = s.me === s.host;
  const able = s.players.filter(p => p.connected && p.chips > 0).length, turnP = s.players.find(p => p.id === s.turn);
  const nameOf = id => esc(s.players.find(p => p.id === id)?.name);
  let msg = '';
  if (s.paused) msg = `<p class="big">${t('onBreak')}</p>`;
  else if (lobby) msg = `<p>${TEXT[lang].sum(s.rules)}</p>` + (able < 2 ? `<p>${t('sendCode', `<em>${esc(s.code)}</em>`)}${iHost ? ' ' + t('orBots') : ''}</p>` : `<p>${t('seated', able)} ${iHost ? t('dealWhenReady') : t('waitDeal', esc(host.name))}</p>`);
  else if (s.phase === 'pass') {
    const to = s.passing, two = to && to.next === to.prev, line = (id, k) => `<p>${t('passTo', nameOf(id))} <em>${picks[k] == null ? t('tapCard') : cardName(me.cards[picks[k]])}</em></p>`;
    msg = !to ? `<p>${t('passWait')}</p>` : two ? `<p>${t('passBoth', nameOf(to.next))}</p>` : `<p>${t('passing')}</p>` + line(to.next, 0) + line(to.prev, 1);
  } else if (s.phase === 'reveal') msg = `<p>${t('revealing')}</p>`;
  else if (s.phase === 'bet') {
    msg = s.options ? `<p>${t('yourTurn')}</p>` : `<p>${t('turnOf', esc(turnP.name))}</p>`;
    const got = s.board.filter(Boolean).length === s.rules.open ? me.cards.filter(c => c.from) : [];
    if (got.length) msg += `<p>${t('gotCards', got.map(c => `<em>${cardName(c)}</em> ${t('from', '').trim()} ${esc(c.from)}`).join(', '))}</p>`;
  } else if (end) {
    msg = (s.champion ? `<p class="big champ">${s.champion.id === s.me ? t('youChampion') : t('champion', esc(s.champion.name))}</p>` : '') +
      wins.map(w => `<p>${w.id === s.me ? t('youWin') : t('wins', esc(w.name))} <em>${num(w.amount)}</em> ${w.tags.map(k => t('by_' + k)).join(t('and')) || t('by_side')}</p>`).join('');
  }
  setHTML($('msg'), msg);

  /* you */
  const mine = me.cards.filter(c => !c.gone), myTurn = s.turn === s.me || !!s.passing;
  // Cards stay the same elements, so discards animate.
  const key = s.hand + ':' + me.cards.map(c => c.r + '.' + c.s);
  if ($('hand')._k !== key) { $('hand')._k = key; $('hand').innerHTML = me.cards.map((c, k) => `<span><button class="face${red(c)}" data-i="${k}" aria-label="${cardName(c)}">${cardFace(c)}</button></span>`).join(''); }
  $('hand').className = (s.passing && !s.paused ? 'pick' : '') + (me.folded ? ' folded' : '');
  $('hand').querySelectorAll('button').forEach((el, k) => { el.tabIndex = s.passing ? 0 : -1; el.classList.toggle('on', picks.includes(k)); el.classList.toggle('gone', me.cards[k].gone); });
  $('seat').className = (myTurn ? 'turn' : '') + (won(s.me) ? ' won' : '');
  const face = ava(me.name); if ($('seat')._a !== face) { $('seat')._a = face; $('seat').firstElementChild.outerHTML = face; }
  const state = won(s.me) ? '+' + num(paid(s.me)) : !me.chips && !s.rules.rebuy && (end || !me.inHand) ? t('out') : !me.inHand ? (lobby || end ? '' : t('waiting')) : me.folded ? t('youFolded') : !mine.length ? 'Las Vegas!' : me.last === 'allin' ? 'All-in' : me.bet ? t('betNow', num(me.bet)) : '';
  setHTML($('info'), `<strong>${esc(me.name)}</strong>${t('chips', num(me.chips))}<br>${pill(me, state)}`);
  drawRail(s, me, wins);

  drawHost(iHost);
  refreshStats();

  /* actions */
  const o = s.paused ? null : s.options;
  if (!o || raiseSeq !== s.turnSeq) $('raise').hidden = true;
  if (end && me.inHand && curio?.hand !== s.hand) curio = handFacts(s, me);
  $('curioBtn').hidden = !curio;
  drawActs(me, iHost, able, host);
  // Never in the way of a turn.
  if ((o || s.passing) && lastTurn !== s.turnSeq && $('curio').open) $('curio').close();
  if ((o || s.passing) && lastTurn !== s.turnSeq) { lastTurn = s.turnSeq; try { navigator.vibrate?.(60); } catch {} }
  ring(myTurn ? $('seat') : s.turn && document.querySelector(`[data-pid="${CSS.escape(s.turn)}"]`), left, s.turnMs);
  motion(s, fresh);
}
function drawActs(me, iHost, able, host) {
  const s = v, o = s.paused ? null : s.options, up = t(s.curBet ? 'raise' : 'bet');
  const b = (k, label, c = '', key = '', off = false) => `<button data-a="${k}" class="${c}"${off ? ' disabled' : ''}>${label}${key ? `<kbd aria-hidden="true">${key}</kbd>` : ''}</button>`, note = x => `<span>${x}</span>`;
  let h = '';
  if (s.paused) h = iHost ? b('resume', t('resume'), 'gold') : note(t('waitResume', esc(host.name)));
  else if (s.passing) h = b('pass', t('passBtn'), 'gold', '', picks.length < 2);
  else if (o && !$('raise').hidden) h = b('back', t('back'), '', 'Esc') + b('raise', up, 'coral', '↵');
  else if (o) h = b('fold', t('fold'), '', 'F') + (o.toCall ? b('call', t('call', num(o.toCall)), 'gold', 'C') : b('check', 'Check', 'gold', 'C')) + (!o.canRaise ? '' : o.minTo === o.maxTo ? b('only', o.maxTo === o.all ? 'All-in' : `${up} ${num(o.maxTo)}`, 'coral', 'R') : b('open', up, 'coral', 'R'));
  else if (s.phase === 'lobby' || s.phase === 'end') {
    const again = s.champion || s.solo && !me.chips && !s.rules.rebuy;
    if (again) h = iHost ? b('restart', t('restart'), 'gold', 'N') : note(t('waitRestart', esc(host.name)));
    else if (!me.chips && s.rules.rebuy) h = b('rebuy', t('rebuy', num(s.stack)), 'gold');
    else if (iHost) h = (s.phase === 'lobby' && !s.solo && s.players.length < s.seats ? b('bot', t('addBot')) : '') + b('start', s.phase === 'lobby' ? t('deal') : t('nextHand'), 'gold', 'N', able < 2 && !s.solo);
    else h = note(t('deals', esc(host.name)));
    if (s.phase === 'end' && curio?.hand === s.hand) h = b('curio', t('curio'), '', 'O') + h;
  } else if (!me.chips && !me.inHand && s.rules.rebuy) h = b('rebuy', t('rebuy', num(s.stack)), 'gold');
  setHTML($('acts'), h);
}
const redrawActs = () => { const s = v; drawActs(s.players.find(p => p.id === s.me), s.me === s.host, s.players.filter(p => p.connected && p.chips > 0).length, s.players.find(p => p.id === s.host)); };
function setAmount(x) {
  const o = v.options;
  x = Math.round(Math.max(o.minTo, Math.min(o.maxTo, x)));
  $('slider').value = x; $('amount').textContent = (x === o.all ? 'All-in ' : v.curBet ? t('raiseTo') : '') + num(x); $('amount')._v = x;
}
$('slider').oninput = e => {
  const o = v?.options; if (!o) return;
  const x = +e.target.value, st = v.ante;
  setAmount(x >= o.maxTo - st / 2 ? o.maxTo : x <= o.minTo ? o.minTo : Math.round(x / st) * st);
};
$('presets').onclick = e => {
  const k = e.target.dataset.k, o = v?.options; if (!k || !o) return;
  const afterCall = v.pot + o.toCall;
  setAmount({ min: o.minTo, half: v.curBet + afterCall / 2, pot: v.curBet + afterCall, all: o.maxTo }[k]);
};
$('acts').onclick = e => {
  const a = e.target.closest('button')?.dataset.a, o = v?.options;
  if (!a) return;
  if (a === 'open') { $('slider').min = o.minTo; $('slider').max = o.maxTo; $('presets').lastElementChild.textContent = o.maxTo === o.all ? 'All-in' : t('max'); raiseSeq = v.turnSeq; $('raise').hidden = false; setAmount(o.minTo); if (matchMedia('(hover:hover)').matches) $('slider').focus(); return redrawActs(); }
  if (a === 'curio') return showCurio();
  if (a === 'back') { $('raise').hidden = true; return redrawActs(); }
  if (a === 'resume') return link.send('pause', { on: false });
  if (a === 'start' || a === 'rebuy' || a === 'restart') return link.send(a);
  if (a === 'bot') return link.send('bot', { level });
  if (a === 'pass') return link.send('act', { type: 'pass', seq: v.turnSeq, pick: picks });
  if (a === 'only') return link.send('act', { type: 'raise', seq: v.turnSeq, to: o.maxTo });
  link.send('act', { type: a, seq: v.turnSeq, to: a === 'raise' ? $('amount')._v : undefined });
};

$('hand').onclick = e => {
  const el = e.target.closest('button');
  if (!el || !v?.passing || v.paused) return;
  const k = +el.dataset.i;
  picks = picks.includes(k) ? picks.filter(x => x !== k) : picks.length < 2 ? [...picks, k] : [picks[0], k];
  render(v);
};
// Keys for computers: the letters are shown on the buttons.
addEventListener('keydown', e => {
  if (!v || e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector('dialog[open]')) return;
  const find = (...names) => names.map(n => $('acts').querySelector(`[data-a="${n}"]`)).find(Boolean);
  const el = { f: () => find('fold'), c: () => find('check', 'call'), r: () => find('open', 'only'), n: () => find('start', 'restart'), o: () => find('curio'), escape: () => find('back'), enter: () => e.target.closest?.('button') ? null : find('raise') }[e.key.toLowerCase()]?.();
  if (el && !el.disabled) { e.preventDefault(); el.click(); }
});

/* ---- Leaderboard and recent hands: a sheet on phones, always in view on wide screens ---- */
const wide = matchMedia('(min-width:1180px) and (min-height:560px)');
async function fillStats(box) {
  const table = link;
  let d; try { d = await table.stats(); } catch (e) { toast(tErr(e)); return false; }
  if (!v || link !== table) return false;
  const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '') + num(Math.abs(n));
  box.querySelector('.scores').innerHTML = d.scores.map(p => {
    const notes = [p.left ? t('hasLeft') : t('chips', num(p.chips)), p.rebuys && (p.rebuys === 1 ? t('rebuys1') : t('rebuysN', p.rebuys)), p.vegas && 'Las Vegas × ' + p.vegas, p.titles && t('titles', p.titles)].filter(Boolean);
    return `<li>${ava(p.name)}<b>${esc(p.name)}</b><b class="${p.net > 0 ? 'up1' : p.net < 0 ? 'down1' : ''}">${sign(p.net)}</b><small>${notes.join(', ')}</small></li>`;
  }).join('');
  box.querySelector('.past').innerHTML = d.history.map(h => `<div><small>${t('handNo', h.hand)}, ${t('potIs', num(h.pot)).toLowerCase()}</small>
    ${h.wins.map(w => `<p>${w.id === v.me ? t('youWin') : t('wins', esc(w.name))} <b>${num(w.amount)}</b> ${w.tags.map(k => t('by_' + k)).join(t('and')) || t('by_side')}</p>`).join('')}
    ${h.board.length ? `<div class="minis">${h.board.map(mini).join('')}</div>` : ''}
    ${h.hands.length ? h.hands.map(p => `<div class="minis"><span>${esc(p.name)}</span>${p.cards.map(mini).join('')}</div>`).join('') : `<small>${t('noShow')}</small>`}</div>`).join('') || `<p>${t('noHands')}</p>`;
  return true;
}
let statsKey = '';
function refreshStats(force) {
  if (!link) return setTimeout(() => link && refreshStats(force), 0); // the first view can come before the link
  const key = [v.hand, v.phase === 'end', ...v.players.map(p => p.id)].join();
  if (!force && key === statsKey) return;
  statsKey = key;
  if ($('stats').open) fillStats($('stats'));
  if (wide.matches) fillStats($('side'));
}
wide.addEventListener?.('change', () => v && refreshStats(true));
$('statsBtn').onclick = async () => { if (await fillStats($('stats')) && !$('stats').open) { $('stats').showModal(); $('stats').scrollTop = 0; } };
$('statsOk').onclick = () => $('stats').close();

/* ---- Curiosities: the odds of the hand just played, only from what this player could see ---- */
function handFacts(s, me) {
  const up = s.board.filter(Boolean), steps = [];
  // A Las Vegas ends the hand on the last card shown, so there was nothing left to estimate.
  const over = s.result.wins.some(w => w.tags.includes('vegas'));
  for (let k = s.rules.open; k <= up.length - (over ? 1 : 0); k++) steps.push(k);
  if (!steps.length) steps.push(0);
  return { hand: s.hand, rules: s.rules, cards: me.cards.map(c => ({ r: c.r, s: c.s })), up, steps, rows: [], tip: 0,
    foes: Math.max(1, s.players.filter(p => p.inHand).length - 1), made: !me.folded && me.cards.every(c => c.gone) };
}
const pct = x => x === 0 || x === 1 ? x * 100 + '%' : x < .01 ? '<1%' : x > .99 ? '>99%' : Math.round(x * 100) + '%';
const oneIn = x => num(1 / x < 10 ? Math.round(10 / x) / 10 : Math.round(1 / x));
function tipsFor(q) {
  const g = groups(q.cards), total = low(q.cards), ace = q.cards.some(c => c.r === 1), plain = q.rules.hand === 3 && g[0] === 1 && !ace;
  const first = g[0] > 1 ? 'pair' : ace ? 'ace' : plain && total >= 21 && total <= 24 ? 'middle' : total > 6.5 * q.cards.length ? 'high' : 'low';
  return [first, ...['ace', 'pair', 'high', 'low', ...(q.rules.hand === 3 ? ['middle'] : [])].filter(x => x !== first)];
}
function drawTip(q) {
  const k = tipsFor(q), key = 'tip_' + k[q.tip % k.length], x = TEXT[lang][key];
  $('tipText').textContent = typeof x === 'function' ? x(pct(q.lose)) : x;
}
async function showCurio() {
  const q = curio; if (!q) return;
  const T = TEXT[lang], g = groups(q.cards), from = q.cards.filter(c => !q.up.slice(0, q.steps[0]).some(u => same(c, u, q.rules)));
  const kind = g[0] === 1 ? 'same' : g.filter(n => n > 1).join('').replace('42', '4');
  const start = q.up.slice(0, q.steps[0]), first = vegasOdds(q.cards, start, q.rules);
  // Cards chosen by the neighbours are not a random deal, so their rarity means nothing.
  $('curioHand').innerHTML = `<div class="cards n${q.cards.length}">${q.cards.map(c => `<div class="face${red(c)}">${cardFace(c)}</div>`).join('')}</div>` +
    (q.rules.pass ? '' : `<p>${T.dealtOdds(t('g_' + kind), pct(groupOdds(g)))}</p>`) + `<p>${first ? T.vegasFrom(oneIn(first)) : from.length ? T.vegasNever : ''}</p>` + (q.made ? `<p><strong>${t('vegasMade')}</strong></p>` : '');
  $('curioNote').textContent = T.chanceNote(q.foes, true);
  const table = () => $('curioTable').innerHTML = `<tr><th>${t('cardCol')}</th><th>${t('highIs')}</th><th>${t('lowIs')}</th><th>Las Vegas</th></tr>` + q.steps.map((k, i) => {
    const x = q.rows[i];
    return `<tr><td>${k ? q.up.slice(i ? k - 1 : 0, k).map(c => mini(c)).join('') : t('onlyHand')}</td><td class="r">${x ? pct(x.max) : '…'}</td><td class="l">${x ? pct(x.min) : '…'}</td><td>${x ? (x.vegas ? t('oneIn', oneIn(x.vegas)) : '–') : '…'}</td></tr>`;
  }).join('');
  table();
  if (!$('curio').open) { $('curio').showModal(); $('curio').scrollTop = 0; }
  // One row at a time, so slow phones stay responsive.
  for (let i = q.rows.length; i < q.steps.length; i++) {
    await new Promise(r => setTimeout(r));
    if (curio !== q || q.rows[i]) return;
    const up = q.up.slice(0, q.steps[i]), x = odds(q.cards, up, q.foes, q.rules);
    q.rows[i] = { ...x, vegas: vegasOdds(q.cards, up, q.rules) };
    if (!i) { q.lose = x.lose; drawTip(q); }
    table();
  }
  drawTip(q);
}
$('tipMore').onclick = () => { if (curio?.rows.length) { curio.tip++; drawTip(curio); } };
$('curioBtn').onclick = () => { $('menu').close(); showCurio(); };
$('curioOk').onclick = () => $('curio').close();

/* ---- Host controls ---- */
let sureId = null;
function drawHost(iHost) {
  const s = v, on = iHost && !s.solo;
  $('hostBtn').hidden = !on;
  if (!on) { if ($('hostBox').open) $('hostBox').close(); return; }
  $('pauseBtn').textContent = t(s.paused ? 'resume' : 'pause');
  $('anteNote').textContent = s.nextAnte ? t('anteNext', num(s.nextAnte)) : t('anteIs', num(s.ante));
  setHTML($('kicks'), s.players.filter(p => p.id !== s.me).map(p => `<div><span>${esc(p.name)}${p.bot ? PC : ''}${p.connected ? '' : ` (${t('offlineP').toLowerCase()})`}</span><button data-id="${esc(p.id)}" class="${p.id === sureId ? 'coral' : ''}">${t(p.id === sureId ? 'sure' : 'remove')}</button></div>`).join('') || t('alone'));
}
$('hostBtn').onclick = () => {
  $('menu').close();
  sureId = null; drawHost(true);
  const now = v.nextAnte || v.ante, all = [...new Set([5, 10, 20, 50, 100, 200, 500, 1000, now])].filter(n => n * 5 <= v.stack).sort((a, b) => a - b);
  $('newAnte').innerHTML = all.map(n => `<option value="${n}"${n === now ? ' selected' : ''}>${num(n)}</option>`).join('');
  $('hostBox').showModal();
};
$('hostOk').onclick = () => $('hostBox').close();
$('pauseBtn').onclick = () => { link.send('pause', { on: !v.paused }); $('hostBox').close(); };
$('botAdd').onclick = () => link.send('bot', { level });
$('anteOk').onclick = () => link.send('ante', { ante: +$('newAnte').value });
$('kicks').onclick = e => {
  const id = e.target.closest('button')?.dataset.id; if (!id) return;
  if (sureId === id) { sureId = null; link.send('kick', { id }); } else { sureId = id; drawHost(true); }
};

/* ---- Joining and leaving ---- */
function home(leave) {
  link?.close(leave); link = null; v = null; heard = null; was = null; curio = null; openReacts(false); $('boom').hidden = true; lastHand = null; $('hand')._k = null;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  $('game').hidden = true; $('home').hidden = false; drawRules();
}
function myName(need) {
  const n = $('name').value.trim();
  if (!n && need) { $('name').focus(); toast(t('err_need_name')); return null; }
  if (n) store.set('name', n);
  return n || t('you');
}
async function enter(btn, path, body) {
  const name = myName(true); if (!name) return;
  btn.disabled = true;
  try { link = online(await post(path, { name, ...body })); } catch (e) { toast(tErr(e)); }
  btn.disabled = false;
}
// Table options are their own step, the same for friends and for practice.
let forSolo = false;
function openSetup(alone) {
  if (!alone && !myName(true)) return;
  forSolo = alone;
  $('setupTitle').textContent = t(alone ? 'setupSolo' : 'setupOnline'); $('go').textContent = t(alone ? 'goSolo' : 'go');
  $('setup').showModal(); $('setup').scrollTop = 0;
}
$('create').onclick = () => openSetup(false);
$('solo').onclick = () => openSetup(true);
$('go').onclick = e => forSolo ? ($('setup').close(), link = solo(myName(false))) : enter(e.target, 'create', { ante: +$('ante').value, stack: +$('stack').value, rules: setup });
$('join').onclick = e => $('codeIn').value.trim().length === 4 ? enter(e.target, 'join', { code: $('codeIn').value.trim() }) : toast(t('codeLen'));
$('menuBtn').onclick = () => $('menu').showModal();
$('howTo').onclick = () => $('rules').showModal();
$('help').onclick = () => { $('menu').close(); $('rules').showModal(); };
// Tapping outside a sheet closes it.
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target !== d) return; const r = d.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close(); }));
$('rulesOk').onclick = () => $('rules').close();
$('exit').onclick = () => { $('menu').close(); v?.solo ? home() : $('quit').showModal(); };
$('quitNo').onclick = () => $('quit').close();
$('quitYes').onclick = () => home(true);
$('share').onclick = async () => {
  const url = location.origin + location.pathname + '#' + v.code;
  try {
    if (navigator.share) await navigator.share({ title: 'Las Vegas', text: t('inviteText', v.code), url });
    else { await navigator.clipboard.writeText(url); toast(t('copied')); }
  } catch (e) { if (e.name !== 'AbortError') toast(url); }
};
/* ---- Home Screen install ---- */
let installer = null;
const installed = matchMedia('(display-mode:standalone)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; $('install').hidden = false; });
$('install').onclick = async () => { $('install').hidden = true; try { await installer.prompt(); } catch {} };

let hostUp = false;
const invitedTo = () => { const c = location.hash.slice(1).toUpperCase(); return /^[A-Z]{4}$/.test(c) ? c : ''; };
function showInvite() {
  const c = hostUp && invitedTo();
  $('home').classList.toggle('invited', !!c); $('invite').hidden = !c; $('invite').textContent = c ? t('invited', c) : '';
}
const fillCode = () => { if (invitedTo()) $('codeIn').value = invitedTo(); showInvite(); };
setLang(lang);
$('name').value = store.get('name') || '';
fillCode(); addEventListener('hashchange', fillCode);
$('name').onkeydown = e => { if (e.key === 'Enter' && invitedTo()) $('join').click(); };
$('codeIn').onkeydown = e => { if (e.key === 'Enter') $('join').click(); };
(async () => {
  let ok = false;
  try { ok = (await (await fetch('api/ping')).json()).lasvegas === true; } catch {}
  $('online').hidden = $('create').hidden = !ok; $('offline').hidden = ok;
  hostUp = ok; showInvite();
  $('iosHint').hidden = !(ok && !installed && /iPhone|iPad/.test(navigator.userAgent));
  const seat = store.get('seat'), c = $('codeIn').value;
  if (ok && seat && !link && (!c || c === seat.code)) link = online(seat);
})();
}
, () => x ?? '');
const tErr = e => TEXT[lang]['err_' + e.message] || t('err_generic');

/* ---- Table options: remembered for next time ---- */
const SHAPE = ['hand', 'board', 'open', 'faces', 'pass', 'unpaired', 'twoWinners'];
const CHOICES = { rebuy: [false, true], hand: [3, 4, 5], board: [3, 4, 5, 6], open: [0, 1, 2, 3], limit: ['none', 'pot', 'fixed'], faces: [false, true], twoWinners: [false, true], pass: [false, true], unpaired: [false, true], grow: [0, 5, 10, 20] };
let setup;
try { setup = checkRules(store.get('rules') || { rebuy: false }); } catch { setup = checkRules({ rebuy: false }); }
const shapeOf = name => ({ ...RULES, ...PRESETS[name] });
const presetOf = r => Object.keys(PRESETS).find(n => SHAPE.every(k => shapeOf(n)[k] === r[k])) || 'custom';
const choiceText = (k, x) => k === 'rebuy' ? t('rb_' + x) : k === 'limit' ? t('l_' + x) : k === 'grow' ? (x ? t('every', x) : t('never')) : typeof x === 'boolean' ? t(x ? 'yes' : 'no') : x;
function drawOptions() {
  const field = k => `<label><span>${t('o_' + k)}</span><select id="o-${k}" data-k="${k}">${CHOICES[k].map((x, i) => `<option value="${i}"${x === setup[k] ? ' selected' : ''}>${choiceText(k, x)}</option>`).join('')}</select></label>`;
  const now = presetOf(setup), names = [...Object.keys(PRESETS), ...(now === 'custom' ? ['custom'] : [])];
  const plan = r => `<span class="plan" aria-hidden="true"><div>${Array.from({ length: r.board }, (_, i) => `<u class="${i < r.open ? 'f' : ''}"></u>`).join('')}</div><div>${'<u class="h"></u>'.repeat(r.hand)}</div></span>`;
  $('versions').innerHTML = names.map(n => `<button id="v-${n}" data-v="${n}" aria-pressed="${n === now}">${plan(n === 'custom' ? setup : shapeOf(n))}${t('p_' + n)}</button>`).join('');
  $('presetNote').textContent = TEXT[lang].sum(setup) + ' ' + t('upTo', seats(setup));
  $('optMain').innerHTML = field('rebuy');
  $('optMore').innerHTML = Object.keys(CHOICES).filter(k => k !== 'rebuy').map(field).join('');
}
function changeSetup(x) {
  setup = { ...setup, ...x };
  if (setup.open >= setup.board) setup.open = setup.board - 1;
  store.set('rules', setup);
  const id = document.activeElement?.id;
  drawOptions(); drawRules(); $(id)?.focus();
}
$('versions').onclick = e => { const n = e.target.closest('button')?.dataset.v; if (n && n !== 'custom') changeSetup(Object.fromEntries(SHAPE.map(k => [k, shapeOf(n)[k]]))); };
for (const id of ['optMain', 'optMore']) $(id).onchange = e => { const k = e.target.dataset.k; changeSetup({ [k]: CHOICES[k][e.target.value] }); };
for (const id of ['ante', 'stack']) { const x = String(store.get(id)); if ([...$(id).options].some(o => o.text === x)) $(id).value = x; $(id).onchange = e => store.set(id, +e.target.value); }
let level = LEVELS.includes(store.get('level')) ? store.get('level') : 'normal';
const drawLevels = () => $('botLevel').innerHTML = LEVELS.map(l => `<option value="${l}"${l === level ? ' selected' : ''}>${t('lv_' + l)}</option>`).join('');
$('botLevel').onchange = e => { level = e.target.value; store.set('level', level); };
// The rules always describe the table you are at, or the one you are about to create.
function drawRules() {
  const html = '<ul>' + TEXT[lang].list(v?.rules || setup).filter(Boolean).map(x => `<li>${x}</li>`).join('') + '</ul>';
  document.querySelectorAll('.rulesText').forEach(el => setHTML(el, html));
}
function setLang(l) {
  lang = l; document.documentElement.lang = l;
  document.querySelectorAll('[data-t]').forEach(el => el.textContent = t(el.dataset.t));
  document.querySelectorAll('[data-tp]').forEach(el => { el.placeholder = t(el.dataset.tp); el.setAttribute('aria-label', t(el.dataset.tp)); });
  document.querySelectorAll('[data-ta]').forEach(el => el.setAttribute('aria-label', t(el.dataset.ta)));
  drawOptions(); drawRules(); drawLevels();
  document.querySelectorAll('[data-lang]').forEach(el => el.setAttribute('aria-pressed', el.dataset.lang === l));
  showSound(); showMotion(); showInvite(); if ($('curio').open) showCurio();
  if (v) { render(v); refreshStats(true); }
}
document.querySelectorAll('[data-lang]').forEach(el => el.onclick = () => { store.set('lang', el.dataset.lang); setLang(el.dataset.lang); });

function toast(m) { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 3200); }
function setHTML(el, h) { if (el._h !== h) { el._h = h; el.innerHTML = h; } }

/* ---- Sounds: made on the spot, nothing to download ---- */
let audio = null, soundOn = store.get('sound') !== false;
// Phones only allow sound after a touch.
addEventListener('pointerdown', () => { if (!soundOn) return; try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume().catch(() => {}); } catch {} }, true);
function tone(freq, at, len, type = 'triangle', vol = .16) {
  const o = audio.createOscillator(), g = audio.createGain(), s = audio.currentTime + at;
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, s); g.gain.exponentialRampToValueAtTime(.0001, s + len);
  o.connect(g).connect(audio.destination); o.start(s); o.stop(s + len);
}
function noise(len, freq) {
  const b = audio.createBuffer(1, audio.sampleRate * len, audio.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
  s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = .5;
  s.connect(f).connect(g).connect(audio.destination); s.start();
}
const SOUNDS = {
  deal: () => [0, 90, 180, 270].forEach(ms => setTimeout(() => noise(.09, 2600), ms)),
  card: () => noise(.13, 2200), chips: () => [0, .05, .09].forEach((a, i) => tone(2100 + i * 380, a, .07, 'sine', .1)),
  turn: () => { tone(660, 0, .16); tone(880, .12, .24); }, win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .1, .32)),
  vegas: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * .11, .4, 'square', .07)), pop: () => tone(520, 0, .1, 'sine')
};
function play(k) { if (soundOn && audio?.state === 'running' && !document.hidden) try { SOUNDS[k](); } catch {} }
let heard = null;
function soundsFor(s) {
  const now = { hand: s.hand, shown: s.board.filter(Boolean).length, seq: s.turnSeq, phase: s.phase, pot: s.pot }, was = heard;
  heard = now;
  if (!was) return;
  if (now.phase === 'end' && was.phase !== 'end') return play(s.result.wins.some(w => w.tags.includes('vegas')) ? 'vegas' : s.result.wins.some(w => w.id === s.me) ? 'win' : 'card');
  if (now.hand !== was.hand) play('deal');
  else if (now.shown > was.shown) play('card');
  else if (now.pot > was.pot) play('chips');
  if (s.options && !s.paused && now.seq !== was.seq) play('turn');
}
function showSound() { $('sound').setAttribute('aria-pressed', soundOn); $('soundText').textContent = t(soundOn ? 'soundOn' : 'soundOff'); }
$('sound').onclick = () => { soundOn = !soundOn; store.set('sound', soundOn); showSound(); play('pop'); };

/* ---- Reactions ---- */
const REACT = { clap: '👏', laugh: '😂', shock: '😱', angry: '😡', luck: '🍀', money: '💸' };
$('reacts').innerHTML = Object.entries(REACT).map(([k, e]) => `<button data-k="${k}" data-ta="r_${k}">${e}</button>`).join('');
const openReacts = on => { $('reacts').hidden = !on; $('reactBtn').setAttribute('aria-expanded', on); };
$('reactBtn').onclick = () => openReacts($('reacts').hidden);
$('reacts').onclick = e => { const k = e.target.closest('button')?.dataset.k; if (k) { openReacts(false); link?.send('react', { kind: k }); } };
addEventListener('pointerdown', e => { if (!e.target.closest('#reacts,#reactBtn')) openReacts(false); });
function popReaction({ id, kind }) {
  if (!v || !Object.hasOwn(REACT, kind)) return;
  const el = seatOf(id);
  if (!el) return;
  play('pop');
  floating('pop', REACT[kind], middle(el), calm() ? [{ opacity: 1 }, { opacity: 1 }] : [{ transform: 'translate(-50%,-50%) scale(.3)' }, { transform: 'translate(-50%,-50%) scale(1.15)', offset: .12 }, { transform: 'translate(-50%,-60%) scale(1)', opacity: 1, offset: .7 }, { transform: 'translate(-50%,-130%)', opacity: 0 }], { duration: 1900 });
}

/* ---- Connections: server or local table ---- */
async function post(name, body) {
  let r, d;
  try { r = await fetch('api/' + name, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); d = await r.json(); }
  catch { throw new Error('no_connection'); }
  if (!r.ok) throw Object.assign(new Error(d.error), { status: r.status });
  return d;
}
function online(seat) {
  store.set('seat', seat);
  let es, retry, closed = false;
  const open = () => {
    es = new EventSource(`api/stream?code=${seat.code}&token=${seat.token}`);
    es.onmessage = e => { if (!closed) render(JSON.parse(e.data)); };
    es.addEventListener('kicked', () => { if (!closed) { home(); toast(t('err_kicked')); } });
    es.addEventListener('react', e => { if (!closed) popReaction(JSON.parse(e.data)); });
    es.onerror = () => {
      if (closed) return;
      es.close(); clearTimeout(retry);
      toast(t('reconnecting'));
      retry = setTimeout(async () => {
        try { await post('check', seat); } catch (e) { if (e.status === 404) { if (!closed) { home(); toast(tErr(e)); } return; } }
        if (!closed) open();
      }, 1500);
    };
  };
  open();
  // Free hosts stop a server that gets no requests: keep it awake while someone is at the table.
  const awake = setInterval(() => fetch('api/ping').catch(() => {}), 5 * 60000);
  return {
    stats: () => post('stats', seat),
    send: (name, extra) => post(name, { ...seat, ...extra }).catch(e => toast(tErr(e))),
    close(leave) { closed = true; clearInterval(awake); clearTimeout(retry); es.close(); store.set('seat', null); if (leave) post('leave', seat).catch(() => {}); }
  };
}
function solo(name) {
  const randInt = n => { const a = new Uint32Array(1), m = 2 ** 32 - 2 ** 32 % n; do crypto.getRandomValues(a); while (a[0] >= m); return a[0] % n; };
  let g, timer;
  const fresh = () => {
    g = new Game({ randInt, rules: setup, ante: +$('ante').value, stack: +$('stack').value });
    g.add('me', name); BOT_NAMES.slice(0, 3).forEach((n, i) => g.add('b' + i, n));
    lastHand = heard = null;
  };
  const sync = () => {
    clearTimeout(timer);
    for (const p of g.players) if (g.phase === 'pass' && p.id !== 'me' && p.inHand && !p.give) g.give(p.id, botPass(g.view(p.id)));
    render({ ...g.view('me'), host: 'me', solo: true, left: null });
    if (g.phase === 'reveal') timer = setTimeout(() => { g.reveal(); sync(); }, 1300);
    else if (g.phase === 'bet' && g.turn !== 'me') timer = setTimeout(() => { const m = botMove(g.view(g.turn)); g.act(g.turn, m.type, m.to); sync(); }, g.get('me').folded || !g.get('me').inHand ? 500 : 1000);
  };
  const begin = () => { if (g.rules.rebuy) for (const p of g.players) if (p.id !== 'me' && !p.chips) g.rebuy(p.id); g.start(); };
  fresh(); begin(); sync();
  return {
    stats: async () => g.stats(),
    send(name, x) { try { name === 'restart' ? (fresh(), begin()) : name === 'act' ? (x.type === 'pass' ? g.give('me', x.pick) : g.act('me', x.type, x.to)) : name === 'start' ? begin() : g.rebuy('me'); } catch (e) { toast(tErr(e)); } sync(); },
    close() { clearTimeout(timer); }
  };
}

/* ---- Cards and players ---- */
const pic = (id, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><use href="#${id}"/></svg>`;
const cardFace = c => `<b>${RANK[c.r]}</b>${pic('s' + c.s, 'pip')}${pic((c.r > 10 ? 'r' + c.r : 's' + c.s), c.r > 10 || c.r === 1 ? 'art big' : 'art')}`;
const cardName = c => RANK[c.r] + SUIT[c.s];
const mini = c => c ? `<div class="mini${red(c)}${c.gone ? ' gone' : ''}">${RANK[c.r]}${pic('s' + c.s)}</div>` : '<div class="mini back"></div>';
const COLORS = ['#e0457b', '#6a4bd0', '#d9731a', '#2176c7', '#a8328f', '#2f8f4e', '#c43c3c', '#7a5a2e', '#3c5a99', '#8a2f5f'];
const colorOf = name => COLORS[[...String(name)].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7) % COLORS.length];
const ava = name => `<div class="ava" style="--c:${colorOf(name)}"><svg class="ring" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" pathLength="1" stroke-dasharray="1"/></svg>${esc([...String(name)][0].toUpperCase())}</div>`;
const PC = '<i class="pc">PC</i>';

/* ---- Motion: answers what just happened, never decoration, with a switch in the menu ---- */
// On for everyone, whatever the device says: the switch is in the menu.
const still = () => store.get('motion') === false, calm = () => still() || document.hidden;
function showMotion() {
  document.documentElement.classList.toggle('calm', still());
  $('motion').setAttribute('aria-pressed', !still());
  $('motionText').textContent = t(still() ? 'motionOff' : 'motionOn');
}
$('motion').onclick = () => { store.set('motion', still()); showMotion(); };
const middle = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const seatOf = id => id === v?.me ? $('seat').querySelector('.ava') : document.querySelector(`[data-pid="${CSS.escape(id)}"] .ava`);
function floating(cls, text, [x, y], frames, opts) {
  const el = document.createElement('div');
  el.className = cls; el.textContent = text; el.style.left = x + 'px'; el.style.top = y + 'px';
  document.body.append(el);
  const ms = opts.duration + (opts.delay || 0);
  if (el.animate) el.animate(frames, { fill: 'both', ...opts });
  setTimeout(() => el.remove(), ms + 60);
}
function flyChips(from, to, n, delay = 0) {
  if (!from || !to || calm()) return;
  const a = middle(from), b = middle(to);
  for (let i = 0; i < n; i++) {
    const dx = b[0] - a[0], dy = b[1] - a[1], side = (i % 2 ? 1 : -1) * (14 + i * 5);
    floating('chip', '', a, [{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-50%)', opacity: 1, offset: .12 },
      { transform: `translate(calc(-50% + ${dx / 2 + side}px),calc(-50% + ${dy / 2 - 20}px))`, offset: .55 }, { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.8)`, opacity: 1, offset: .95 }, { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.5)`, opacity: 0 }],
      { duration: 520, delay: delay + i * 55, easing: 'cubic-bezier(.45,.05,.4,1)' });
  }
}
let potShown = 0, potTimer;
function rollPot(to, label) {
  const draw = n => { $('pot').innerHTML = `<small>${label}</small>${num(n)}`; potShown = n; };
  cancelAnimationFrame(potTimer);
  const from = potShown, start = performance.now();
  if (calm() || to <= from) return draw(to);
  const step = now => { const k = Math.min(1, (now - start) / 450); draw(Math.round(from + (to - from) * k)); if (k < 1) potTimer = requestAnimationFrame(step); };
  step(start);
}
let boomTimer;
function boom(big, small) {
  const colors = ['#ffc93c', '#f4505f', '#ffa9bd', '#3fb9b4', '#fff5e1'];
  $('boom').innerHTML = `<b>${big}</b><span>${small}</span>` + Array.from({ length: calm() ? 0 : 36 }, (_, i) => `<i class="conf" style="left:${Math.random() * 100}%;background:${colors[i % 5]}"></i>`).join('');
  $('boom').hidden = false;
  if (!calm()) {
    $('boom').querySelector('b').animate?.([{ transform: 'scale(.2) rotate(-14deg)', opacity: 0 }, { transform: 'scale(1.14) rotate(-5deg)', opacity: 1, offset: .6 }, { transform: 'rotate(-5deg)' }], { duration: 520, easing: 'ease-out', fill: 'both' });
    $('boom').querySelectorAll('.conf').forEach(c => c.animate?.([{ transform: 'none' }, { transform: `translate(${Math.random() * 160 - 80}px,110vh) rotate(${Math.random() * 1400 - 700}deg)` }], { duration: 1500 + Math.random() * 1300, delay: Math.random() * 500, fill: 'both' }));
  }
  clearTimeout(boomTimer); boomTimer = setTimeout(() => $('boom').hidden = true, 2600);
}
function ring(el, left, total) {
  const c = el?.querySelector('.ring circle');
  if (!c) return;
  c.getAnimations?.().forEach(a => a.cancel());
  if (left == null) return;
  const at = left / total;
  c.animate?.([{ strokeDashoffset: 1 - at, stroke: '#ffc93c' }, { strokeDashoffset: 1 - at * .25, stroke: '#ffc93c', offset: .75 }, { strokeDashoffset: 1, stroke: '#ff5b6a' }], { duration: Math.max(1, left), fill: 'forwards' });
}
// Compares two views of the table and shows the difference.
let was = null, curio = null;
function motion(s, fresh) {
  const old = was; was = s;
  if (fresh) document.querySelectorAll('.plus,.chip').forEach(el => el.remove()); // left over from the last hand
  if (!old) return;
  const end = s.phase === 'end' && old.phase !== 'end', pot = $('pot');
  if (fresh && s.phase !== 'lobby' && !calm()) {
    const from = middle(pot);
    [...$('hand').querySelectorAll('button'), ...$('foes').querySelectorAll('.mini')].forEach((el, i) => {
      const [x, y] = middle(el);
      el.animate?.([{ transform: `translate(${from[0] - x}px,${from[1] - y}px) rotate(-25deg) scale(.4)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, delay: Math.min(i * 45, 900), easing: 'cubic-bezier(.2,1,.3,1)', fill: 'backwards' });
    });
  }
  for (const p of s.players) {
    const q = old.players.find(x => x.id === p.id), paid = q ? q.chips - p.chips : 0;
    if (paid > 0 && !end) flyChips(seatOf(p.id), pot, Math.min(5, 1 + Math.floor(Math.log10(paid))));
  }
  if (!end) return;
  pot.classList.add('lit'); setTimeout(() => pot.classList.remove('lit'), 2200);
  s.result.wins.forEach((w, i) => {
    const el = seatOf(w.id);
    if (!el) return;
    flyChips(pot, el, 6, 500 + i * 120);
    if (!calm()) floating('plus', '+' + num(w.amount), middle(el), [{ transform: 'translate(-50%,-20%) scale(.5)', opacity: 0 }, { transform: 'translate(-50%,-90%) scale(1.1)', opacity: 1, offset: .2 }, { transform: 'translate(-50%,-110%)', opacity: 1, offset: .75 }, { transform: 'translate(-50%,-150%)', opacity: 0 }], { duration: 2000, delay: 900 + i * 120 });
  });
  const vegas = s.result.wins.filter(w => w.tags.includes('vegas'));
  if (s.champion) boom(esc(s.champion.name), s.champion.id === s.me ? t('youChampion') : t('champion', esc(s.champion.name)));
  else if (vegas.length) boom('Las Vegas!', vegas.map(w => w.id === s.me ? t('youWin') + ' ' + num(w.amount) : t('wins', esc(w.name)) + ' ' + num(w.amount)).join(', '));
}

/* ---- The low to high scale ---- */
function drawRail(s, me, wins) {
  const top = 11 * s.rules.hand, at = x => 4 + 92 * x / top, end = s.phase === 'end' && s.result.showdown;
  const shown = end ? s.players.filter(p => p.inHand && !p.folded) : me.inHand && !me.folded ? [me] : [];
  const said = {};
  let h = '', say = '';
  for (const p of shown) {
    const kept = p.cards.filter(c => c && !c.gone);
    if (!kept.length) continue;
    const lo = low(kept), hi = high(kept), tags = wins.find(w => w.id === p.id)?.tags || [], L = tags.includes('min'), H = tags.includes('max'), mine = p === me;
    if (mine) say = t('railSay', lo) + (hi !== lo ? t('railHigh', hi) : '');
    if (!mine && !L && !H) { h += [...new Set([lo, hi])].map(x => `<i class="dot" style="left:${at(x)}%;--c:${colorOf(p.name)}"></i>`).join(''); continue; }
    // Winners who tie share one label.
    const label = (on, c) => {
      if (!on || !end || said[c]) return '';
      said[c] = true;
      return `<small class="${c}">${wins.filter(w => w.tags.includes(c === 'up' ? 'min' : 'max')).map(w => w.id === s.me ? t('you') : esc(w.name)).join(', ')}</small>`;
    };
    if (hi !== lo && (mine || L && H)) h += `<i class="span" style="left:${at(lo)}%;width:${at(hi) - at(lo)}%"></i>`;
    if (hi === lo) h += `<i class="pin${L ? ' lo' : ''}${H ? ' hi' : ''}${L || H ? ' crown' : ''}" style="left:${at(lo)}%">${lo}${L ? label(1, 'up') : label(H, 'dn')}</i>`;
    else {
      if (mine || L) h += `<i class="pin lo${L ? ' crown' : ''}" style="left:${at(lo)}%">${lo}${label(L, 'up')}</i>`;
      if (mine || H) h += `<i class="pin hi${H ? ' crown' : ''}" style="left:${at(hi)}%">${hi}${label(H, 'dn')}</i>`;
    }
  }
  setHTML($('track'), h);
  $('rail').style.visibility = s.phase === 'lobby' ? 'hidden' : '';
  $('rail').setAttribute('aria-label', say || t('lowIs') + ' ' + t('highIs'));
}

/* ---- Drawing the table ---- */
function render(s) {
  const newTable = !v; v = s; s.at ??= Date.now();
  if (newTable) { drawRules(); was = null; potShown = 0; }
  if (pickSeq !== s.turnSeq) { pickSeq = s.turnSeq; picks = []; }
  const left = s.left == null ? null : Math.max(0, s.left - (Date.now() - s.at));
  if ($('setup').open) $('setup').close();
  $('home').hidden = true; $('game').hidden = false;
  soundsFor(s);
  $('share').hidden = !!s.solo; $('logo').hidden = !s.solo; $('reactBtn').style.visibility = s.solo ? 'hidden' : '';
  if (s.code) setHTML($('share'), t('invite', `<b>${esc(s.code)}</b>`));
  const me = s.players.find(p => p.id === s.me), end = s.phase === 'end', wins = end ? s.result.wins : [], lobby = s.phase === 'lobby';
  const won = id => wins.some(w => w.id === id), paid = id => wins.find(w => w.id === id)?.amount;
  const i = s.players.indexOf(me), foes = [...s.players.slice(i + 1), ...s.players.slice(0, i)];
  const fresh = lastHand !== s.hand; lastHand = s.hand;
  const pill = (p, x) => `<span class="pill${won(p.id) ? ' win' : ['raise', 'bet', 'allin'].includes(p.last) && !end ? ' hot' : ''}">${x}</span>`;

  /* other players */
  const n = foes.length;
  $('foes').className = n > 4 ? 'many' : '';
  $('foes').style.setProperty('--cols', n <= 3 ? Math.max(1, n) : n === 4 ? 4 : Math.ceil(n / 2)); $('foes').style.setProperty('--all', Math.max(1, n));
  setHTML($('foes'), foes.map((p, k) => {
    const open = end && s.result.showdown && p.inHand && !p.folded, kept = p.cards.filter(c => c && !c.gone), out = !s.rules.rebuy && !p.chips && (end || !p.inHand);
    const state = !p.connected ? t('offlineP') : won(p.id) ? '+' + num(paid(p.id)) : out ? t('out') : open ? (kept.length ? low(kept) + (high(kept) > low(kept) ? ' / ' + high(kept) : '') : 'Las Vegas!')
      : p.chose ? t('chose') : p.last ? t('did_' + p.last) + (p.bet ? ' ' + num(p.bet) : '') : !p.inHand && !lobby ? t('waiting') : p.id === s.dealer && !lobby ? t('dealer') : '';
    const mid = n > 1 ? Math.abs(k - (n - 1) / 2) / ((n - 1) / 2) : 0;
    return `<div data-pid="${esc(p.id)}" style="--dip:${n > 2 && n < 5 ? Math.round(mid * mid * 10) : 0}px" class="foe${p.folded || !p.connected || (!p.inHand && !lobby) ? ' out' : ''}${p.id === s.turn ? ' turn' : ''}${won(p.id) ? ' won' : ''}${state ? ' has' : ''}">
      <div class="who">${ava(p.name)}<div class="minis n${p.cards.length}${open ? ' show' : ''}">${p.cards.map(mini).join('')}</div></div>
      <strong>${esc(p.name)}${p.bot && !s.solo ? PC : ''}</strong><span class="money">${t('chips', num(p.chips))}</span>${pill(p, state)}</div>`;
  }).join(''));

  /* the middle */
  if ($('board').children.length !== s.rules.board) {
    $('board').innerHTML = '<div class="card"><div class="back"></div><div class="face"></div></div>'.repeat(s.rules.board);
    $('board').style.setProperty('--n', Math.max(5, s.rules.board));
  }
  [...$('board').children].forEach((el, k) => {
    const c = s.board[k], turned = c && !el.classList.contains('up');
    if (c) { el.lastChild.className = 'face' + red(c); setHTML(el.lastChild, cardFace(c)); }
    else if (fresh) setHTML(el.lastChild, '');
    el.classList.toggle('up', !!c);
    if (turned && was && s.players.some(p => p.inHand && !p.folded && p.cards.some(h => h?.gone && (h.r === c.r || s.rules.faces && h.r > 10 && c.r > 10)))) { el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 1300); }
  });
  $('board').style.display = lobby ? 'none' : '';
  if (fresh || lobby) potShown = 0;
  rollPot(lobby ? s.ante : s.pot, lobby ? t('ante') : t('pot'));

  const host = s.players.find(p => p.id === s.host), iHost = s.me === s.host;
  const able = s.players.filter(p => p.connected && p.chips > 0).length, turnP = s.players.find(p => p.id === s.turn);
  const nameOf = id => esc(s.players.find(p => p.id === id)?.name);
  let msg = '';
  if (s.paused) msg = `<p class="big">${t('onBreak')}</p>`;
  else if (lobby) msg = `<p>${TEXT[lang].sum(s.rules)}</p>` + (able < 2 ? `<p>${t('sendCode', `<em>${esc(s.code)}</em>`)}${iHost ? ' ' + t('orBots') : ''}</p>` : `<p>${t('seated', able)} ${iHost ? t('dealWhenReady') : t('waitDeal', esc(host.name))}</p>`);
  else if (s.phase === 'pass') {
    const to = s.passing, two = to && to.next === to.prev, line = (id, k) => `<p>${t('passTo', nameOf(id))} <em>${picks[k] == null ? t('tapCard') : cardName(me.cards[picks[k]])}</em></p>`;
    msg = !to ? `<p>${t('passWait')}</p>` : two ? `<p>${t('passBoth', nameOf(to.next))}</p>` : `<p>${t('passing')}</p>` + line(to.next, 0) + line(to.prev, 1);
  } else if (s.phase === 'reveal') msg = `<p>${t('revealing')}</p>`;
  else if (s.phase === 'bet') {
    msg = s.options ? `<p>${t('yourTurn')}</p>` : `<p>${t('turnOf', esc(turnP.name))}</p>`;
    const got = s.board.filter(Boolean).length === s.rules.open ? me.cards.filter(c => c.from) : [];
    if (got.length) msg += `<p>${t('gotCards', got.map(c => `<em>${cardName(c)}</em> ${t('from', '').trim()} ${esc(c.from)}`).join(', '))}</p>`;
  } else if (end) {
    msg = (s.champion ? `<p class="big champ">${s.champion.id === s.me ? t('youChampion') : t('champion', esc(s.champion.name))}</p>` : '') +
      wins.map(w => `<p>${w.id === s.me ? t('youWin') : t('wins', esc(w.name))} <em>${num(w.amount)}</em> ${w.tags.map(k => t('by_' + k)).join(t('and')) || t('by_side')}</p>`).join('');
  }
  setHTML($('msg'), msg);

  /* you */
  const mine = me.cards.filter(c => !c.gone), myTurn = s.turn === s.me || !!s.passing;
  // Cards stay the same elements, so discards animate.
  const key = s.hand + ':' + me.cards.map(c => c.r + '.' + c.s);
  if ($('hand')._k !== key) { $('hand')._k = key; $('hand').innerHTML = me.cards.map((c, k) => `<span><button class="face${red(c)}" data-i="${k}" aria-label="${cardName(c)}">${cardFace(c)}</button></span>`).join(''); }
  $('hand').className = (s.passing && !s.paused ? 'pick' : '') + (me.folded ? ' folded' : '');
  $('hand').querySelectorAll('button').forEach((el, k) => { el.tabIndex = s.passing ? 0 : -1; el.classList.toggle('on', picks.includes(k)); el.classList.toggle('gone', me.cards[k].gone); });
  $('seat').className = (myTurn ? 'turn' : '') + (won(s.me) ? ' won' : '');
  const face = ava(me.name); if ($('seat')._a !== face) { $('seat')._a = face; $('seat').firstElementChild.outerHTML = face; }
  const state = won(s.me) ? '+' + num(paid(s.me)) : !me.chips && !s.rules.rebuy && (end || !me.inHand) ? t('out') : !me.inHand ? (lobby || end ? '' : t('waiting')) : me.folded ? t('youFolded') : !mine.length ? 'Las Vegas!' : me.last === 'allin' ? 'All-in' : me.bet ? t('betNow', num(me.bet)) : '';
  setHTML($('info'), `<strong>${esc(me.name)}</strong>${t('chips', num(me.chips))}<br>${pill(me, state)}`);
  drawRail(s, me, wins);

  drawHost(iHost);
  refreshStats();

  /* actions */
  const o = s.paused ? null : s.options;
  if (!o || raiseSeq !== s.turnSeq) $('raise').hidden = true;
  if (end && me.inHand && curio?.hand !== s.hand) curio = handFacts(s, me);
  $('curioBtn').hidden = !curio;
  drawActs(me, iHost, able, host);
  // Never in the way of a turn.
  if ((o || s.passing) && lastTurn !== s.turnSeq && $('curio').open) $('curio').close();
  if ((o || s.passing) && lastTurn !== s.turnSeq) { lastTurn = s.turnSeq; try { navigator.vibrate?.(60); } catch {} }
  ring(myTurn ? $('seat') : s.turn && document.querySelector(`[data-pid="${CSS.escape(s.turn)}"]`), left, s.turnMs);
  motion(s, fresh);
}
function drawActs(me, iHost, able, host) {
  const s = v, o = s.paused ? null : s.options, up = t(s.curBet ? 'raise' : 'bet');
  const b = (k, label, c = '', key = '', off = false) => `<button data-a="${k}" class="${c}"${off ? ' disabled' : ''}>${label}${key ? `<kbd aria-hidden="true">${key}</kbd>` : ''}</button>`, note = x => `<span>${x}</span>`;
  let h = '';
  if (s.paused) h = iHost ? b('resume', t('resume'), 'gold') : note(t('waitResume', esc(host.name)));
  else if (s.passing) h = b('pass', t('passBtn'), 'gold', '', picks.length < 2);
  else if (o && !$('raise').hidden) h = b('back', t('back'), '', 'Esc') + b('raise', up, 'coral', '↵');
  else if (o) h = b('fold', t('fold'), '', 'F') + (o.toCall ? b('call', t('call', num(o.toCall)), 'gold', 'C') : b('check', 'Check', 'gold', 'C')) + (!o.canRaise ? '' : o.minTo === o.maxTo ? b('only', o.maxTo === o.all ? 'All-in' : `${up} ${num(o.maxTo)}`, 'coral', 'R') : b('open', up, 'coral', 'R'));
  else if (s.phase === 'lobby' || s.phase === 'end') {
    const again = s.champion || s.solo && !me.chips && !s.rules.rebuy;
    if (again) h = iHost ? b('restart', t('restart'), 'gold', 'N') : note(t('waitRestart', esc(host.name)));
    else if (!me.chips && s.rules.rebuy) h = b('rebuy', t('rebuy', num(s.stack)), 'gold');
    else if (iHost) h = (s.phase === 'lobby' && !s.solo && s.players.length < s.seats ? b('bot', t('addBot')) : '') + b('start', s.phase === 'lobby' ? t('deal') : t('nextHand'), 'gold', 'N', able < 2 && !s.solo);
    else h = note(t('deals', esc(host.name)));
    if (s.phase === 'end' && curio?.hand === s.hand) h = b('curio', t('curio'), '', 'O') + h;
  } else if (!me.chips && !me.inHand && s.rules.rebuy) h = b('rebuy', t('rebuy', num(s.stack)), 'gold');
  setHTML($('acts'), h);
}
const redrawActs = () => { const s = v; drawActs(s.players.find(p => p.id === s.me), s.me === s.host, s.players.filter(p => p.connected && p.chips > 0).length, s.players.find(p => p.id === s.host)); };
function setAmount(x) {
  const o = v.options;
  x = Math.round(Math.max(o.minTo, Math.min(o.maxTo, x)));
  $('slider').value = x; $('amount').textContent = (x === o.all ? 'All-in ' : v.curBet ? t('raiseTo') : '') + num(x); $('amount')._v = x;
}
$('slider').oninput = e => {
  const o = v?.options; if (!o) return;
  const x = +e.target.value, st = v.ante;
  setAmount(x >= o.maxTo - st / 2 ? o.maxTo : x <= o.minTo ? o.minTo : Math.round(x / st) * st);
};
$('presets').onclick = e => {
  const k = e.target.dataset.k, o = v?.options; if (!k || !o) return;
  const afterCall = v.pot + o.toCall;
  setAmount({ min: o.minTo, half: v.curBet + afterCall / 2, pot: v.curBet + afterCall, all: o.maxTo }[k]);
};
$('acts').onclick = e => {
  const a = e.target.closest('button')?.dataset.a, o = v?.options;
  if (!a) return;
  if (a === 'open') { $('slider').min = o.minTo; $('slider').max = o.maxTo; $('presets').lastElementChild.textContent = o.maxTo === o.all ? 'All-in' : t('max'); raiseSeq = v.turnSeq; $('raise').hidden = false; setAmount(o.minTo); if (matchMedia('(hover:hover)').matches) $('slider').focus(); return redrawActs(); }
  if (a === 'curio') return showCurio();
  if (a === 'back') { $('raise').hidden = true; return redrawActs(); }
  if (a === 'resume') return link.send('pause', { on: false });
  if (a === 'start' || a === 'rebuy' || a === 'restart') return link.send(a);
  if (a === 'bot') return link.send('bot', { level });
  if (a === 'pass') return link.send('act', { type: 'pass', seq: v.turnSeq, pick: picks });
  if (a === 'only') return link.send('act', { type: 'raise', seq: v.turnSeq, to: o.maxTo });
  link.send('act', { type: a, seq: v.turnSeq, to: a === 'raise' ? $('amount')._v : undefined });
};

$('hand').onclick = e => {
  const el = e.target.closest('button');
  if (!el || !v?.passing || v.paused) return;
  const k = +el.dataset.i;
  picks = picks.includes(k) ? picks.filter(x => x !== k) : picks.length < 2 ? [...picks, k] : [picks[0], k];
  render(v);
};
// Keys for computers: the letters are shown on the buttons.
addEventListener('keydown', e => {
  if (!v || e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector('dialog[open]')) return;
  const find = (...names) => names.map(n => $('acts').querySelector(`[data-a="${n}"]`)).find(Boolean);
  const el = { f: () => find('fold'), c: () => find('check', 'call'), r: () => find('open', 'only'), n: () => find('start', 'restart'), o: () => find('curio'), escape: () => find('back'), enter: () => e.target.closest?.('button') ? null : find('raise') }[e.key.toLowerCase()]?.();
  if (el && !el.disabled) { e.preventDefault(); el.click(); }
});

/* ---- Leaderboard and recent hands: a sheet on phones, always in view on wide screens ---- */
const wide = matchMedia('(min-width:1180px) and (min-height:560px)');
async function fillStats(box) {
  const table = link;
  let d; try { d = await table.stats(); } catch (e) { toast(tErr(e)); return false; }
  if (!v || link !== table) return false;
  const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '') + num(Math.abs(n));
  box.querySelector('.scores').innerHTML = d.scores.map(p => {
    const notes = [p.left ? t('hasLeft') : t('chips', num(p.chips)), p.rebuys && (p.rebuys === 1 ? t('rebuys1') : t('rebuysN', p.rebuys)), p.vegas && 'Las Vegas × ' + p.vegas, p.titles && t('titles', p.titles)].filter(Boolean);
    return `<li>${ava(p.name)}<b>${esc(p.name)}</b><b class="${p.net > 0 ? 'up1' : p.net < 0 ? 'down1' : ''}">${sign(p.net)}</b><small>${notes.join(', ')}</small></li>`;
  }).join('');
  box.querySelector('.past').innerHTML = d.history.map(h => `<div><small>${t('handNo', h.hand)}, ${t('potIs', num(h.pot)).toLowerCase()}</small>
    ${h.wins.map(w => `<p>${w.id === v.me ? t('youWin') : t('wins', esc(w.name))} <b>${num(w.amount)}</b> ${w.tags.map(k => t('by_' + k)).join(t('and')) || t('by_side')}</p>`).join('')}
    ${h.board.length ? `<div class="minis">${h.board.map(mini).join('')}</div>` : ''}
    ${h.hands.length ? h.hands.map(p => `<div class="minis"><span>${esc(p.name)}</span>${p.cards.map(mini).join('')}</div>`).join('') : `<small>${t('noShow')}</small>`}</div>`).join('') || `<p>${t('noHands')}</p>`;
  return true;
}
let statsKey = '';
function refreshStats(force) {
  if (!link) return setTimeout(() => link && refreshStats(force), 0); // the first view can come before the link
  const key = [v.hand, v.phase === 'end', ...v.players.map(p => p.id)].join();
  if (!force && key === statsKey) return;
  statsKey = key;
  if ($('stats').open) fillStats($('stats'));
  if (wide.matches) fillStats($('side'));
}
wide.addEventListener?.('change', () => v && refreshStats(true));
$('statsBtn').onclick = async () => { if (await fillStats($('stats')) && !$('stats').open) { $('stats').showModal(); $('stats').scrollTop = 0; } };
$('statsOk').onclick = () => $('stats').close();

/* ---- Curiosities: the odds of the hand just played, only from what this player could see ---- */
function handFacts(s, me) {
  const up = s.board.filter(Boolean), steps = [];
  // A Las Vegas ends the hand on the last card shown, so there was nothing left to estimate.
  const over = s.result.wins.some(w => w.tags.includes('vegas'));
  for (let k = s.rules.open; k <= up.length - (over ? 1 : 0); k++) steps.push(k);
  if (!steps.length) steps.push(0);
  return { hand: s.hand, rules: s.rules, cards: me.cards.map(c => ({ r: c.r, s: c.s })), up, steps, rows: [], tip: 0,
    foes: Math.max(1, s.players.filter(p => p.inHand).length - 1), made: !me.folded && me.cards.every(c => c.gone) };
}
const pct = x => x === 0 || x === 1 ? x * 100 + '%' : x < .01 ? '<1%' : x > .99 ? '>99%' : Math.round(x * 100) + '%';
const oneIn = x => num(1 / x < 10 ? Math.round(10 / x) / 10 : Math.round(1 / x));
function tipsFor(q) {
  const g = groups(q.cards), total = low(q.cards), ace = q.cards.some(c => c.r === 1), plain = q.rules.hand === 3 && g[0] === 1 && !ace;
  const first = g[0] > 1 ? 'pair' : ace ? 'ace' : plain && total >= 21 && total <= 24 ? 'middle' : total > 6.5 * q.cards.length ? 'high' : 'low';
  return [first, ...['ace', 'pair', 'high', 'low', ...(q.rules.hand === 3 ? ['middle'] : [])].filter(x => x !== first)];
}
function drawTip(q) {
  const k = tipsFor(q), key = 'tip_' + k[q.tip % k.length], x = TEXT[lang][key];
  $('tipText').textContent = typeof x === 'function' ? x(pct(q.lose)) : x;
}
async function showCurio() {
  const q = curio; if (!q) return;
  const T = TEXT[lang], g = groups(q.cards), from = q.cards.filter(c => !q.up.slice(0, q.steps[0]).some(u => same(c, u, q.rules)));
  const kind = g[0] === 1 ? 'same' : g.filter(n => n > 1).join('').replace('42', '4');
  const start = q.up.slice(0, q.steps[0]), first = vegasOdds(q.cards, start, q.rules);
  // Cards chosen by the neighbours are not a random deal, so their rarity means nothing.
  $('curioHand').innerHTML = `<div class="cards n${q.cards.length}">${q.cards.map(c => `<div class="face${red(c)}">${cardFace(c)}</div>`).join('')}</div>` +
    (q.rules.pass ? '' : `<p>${T.dealtOdds(t('g_' + kind), pct(groupOdds(g)))}</p>`) + `<p>${first ? T.vegasFrom(oneIn(first)) : from.length ? T.vegasNever : ''}</p>` + (q.made ? `<p><strong>${t('vegasMade')}</strong></p>` : '');
  $('curioNote').textContent = T.chanceNote(q.foes, true);
  const table = () => $('curioTable').innerHTML = `<tr><th>${t('cardCol')}</th><th>${t('highIs')}</th><th>${t('lowIs')}</th><th>Las Vegas</th></tr>` + q.steps.map((k, i) => {
    const x = q.rows[i];
    return `<tr><td>${k ? q.up.slice(i ? k - 1 : 0, k).map(c => mini(c)).join('') : t('onlyHand')}</td><td class="r">${x ? pct(x.max) : '…'}</td><td class="l">${x ? pct(x.min) : '…'}</td><td>${x ? (x.vegas ? t('oneIn', oneIn(x.vegas)) : '–') : '…'}</td></tr>`;
  }).join('');
  table();
  if (!$('curio').open) { $('curio').showModal(); $('curio').scrollTop = 0; }
  // One row at a time, so slow phones stay responsive.
  for (let i = q.rows.length; i < q.steps.length; i++) {
    await new Promise(r => setTimeout(r));
    if (curio !== q || q.rows[i]) return;
    const up = q.up.slice(0, q.steps[i]), x = odds(q.cards, up, q.foes, q.rules);
    q.rows[i] = { ...x, vegas: vegasOdds(q.cards, up, q.rules) };
    if (!i) { q.lose = x.lose; drawTip(q); }
    table();
  }
  drawTip(q);
}
$('tipMore').onclick = () => { if (curio?.rows.length) { curio.tip++; drawTip(curio); } };
$('curioBtn').onclick = () => { $('menu').close(); showCurio(); };
$('curioOk').onclick = () => $('curio').close();

/* ---- Host controls ---- */
let sureId = null;
function drawHost(iHost) {
  const s = v, on = iHost && !s.solo;
  $('hostBtn').hidden = !on;
  if (!on) { if ($('hostBox').open) $('hostBox').close(); return; }
  $('pauseBtn').textContent = t(s.paused ? 'resume' : 'pause');
  $('anteNote').textContent = s.nextAnte ? t('anteNext', num(s.nextAnte)) : t('anteIs', num(s.ante));
  setHTML($('kicks'), s.players.filter(p => p.id !== s.me).map(p => `<div><span>${esc(p.name)}${p.bot ? PC : ''}${p.connected ? '' : ` (${t('offlineP').toLowerCase()})`}</span><button data-id="${esc(p.id)}" class="${p.id === sureId ? 'coral' : ''}">${t(p.id === sureId ? 'sure' : 'remove')}</button></div>`).join('') || t('alone'));
}
$('hostBtn').onclick = () => {
  $('menu').close();
  sureId = null; drawHost(true);
  const now = v.nextAnte || v.ante, all = [...new Set([5, 10, 20, 50, 100, 200, 500, 1000, now])].filter(n => n * 5 <= v.stack).sort((a, b) => a - b);
  $('newAnte').innerHTML = all.map(n => `<option value="${n}"${n === now ? ' selected' : ''}>${num(n)}</option>`).join('');
  $('hostBox').showModal();
};
$('hostOk').onclick = () => $('hostBox').close();
$('pauseBtn').onclick = () => { link.send('pause', { on: !v.paused }); $('hostBox').close(); };
$('botAdd').onclick = () => link.send('bot', { level });
$('anteOk').onclick = () => link.send('ante', { ante: +$('newAnte').value });
$('kicks').onclick = e => {
  const id = e.target.closest('button')?.dataset.id; if (!id) return;
  if (sureId === id) { sureId = null; link.send('kick', { id }); } else { sureId = id; drawHost(true); }
};

/* ---- Joining and leaving ---- */
function home(leave) {
  link?.close(leave); link = null; v = null; heard = null; was = null; curio = null; openReacts(false); $('boom').hidden = true; lastHand = null; $('hand')._k = null;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  $('game').hidden = true; $('home').hidden = false; drawRules();
}
function myName(need) {
  const n = $('name').value.trim();
  if (!n && need) { $('name').focus(); toast(t('err_need_name')); return null; }
  if (n) store.set('name', n);
  return n || t('you');
}
async function enter(btn, path, body) {
  const name = myName(true); if (!name) return;
  btn.disabled = true;
  try { link = online(await post(path, { name, ...body })); } catch (e) { toast(tErr(e)); }
  btn.disabled = false;
}
// Table options are their own step, the same for friends and for practice.
let forSolo = false;
function openSetup(alone) {
  if (!alone && !myName(true)) return;
  forSolo = alone;
  $('setupTitle').textContent = t(alone ? 'setupSolo' : 'setupOnline'); $('go').textContent = t(alone ? 'goSolo' : 'go');
  $('setup').showModal(); $('setup').scrollTop = 0;
}
$('create').onclick = () => openSetup(false);
$('solo').onclick = () => openSetup(true);
$('go').onclick = e => forSolo ? ($('setup').close(), link = solo(myName(false))) : enter(e.target, 'create', { ante: +$('ante').value, stack: +$('stack').value, rules: setup });
$('join').onclick = e => $('codeIn').value.trim().length === 4 ? enter(e.target, 'join', { code: $('codeIn').value.trim() }) : toast(t('codeLen'));
$('menuBtn').onclick = () => $('menu').showModal();
$('howTo').onclick = () => $('rules').showModal();
$('help').onclick = () => { $('menu').close(); $('rules').showModal(); };
// Tapping outside a sheet closes it.
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target !== d) return; const r = d.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close(); }));
$('rulesOk').onclick = () => $('rules').close();
$('exit').onclick = () => { $('menu').close(); v?.solo ? home() : $('quit').showModal(); };
$('quitNo').onclick = () => $('quit').close();
$('quitYes').onclick = () => home(true);
$('share').onclick = async () => {
  const url = location.origin + location.pathname + '#' + v.code;
  try {
    if (navigator.share) await navigator.share({ title: 'Las Vegas', text: t('inviteText', v.code), url });
    else { await navigator.clipboard.writeText(url); toast(t('copied')); }
  } catch (e) { if (e.name !== 'AbortError') toast(url); }
};
/* ---- Home Screen install ---- */
let installer = null;
const installed = matchMedia('(display-mode:standalone)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; $('install').hidden = false; });
$('install').onclick = async () => { $('install').hidden = true; try { await installer.prompt(); } catch {} };

let hostUp = false;
const invitedTo = () => { const c = location.hash.slice(1).toUpperCase(); return /^[A-Z]{4}$/.test(c) ? c : ''; };
function showInvite() {
  const c = hostUp && invitedTo();
  $('home').classList.toggle('invited', !!c); $('invite').hidden = !c; $('invite').textContent = c ? t('invited', c) : '';
}
const fillCode = () => { if (invitedTo()) $('codeIn').value = invitedTo(); showInvite(); };
setLang(lang);
$('name').value = store.get('name') || '';
fillCode(); addEventListener('hashchange', fillCode);
$('name').onkeydown = e => { if (e.key === 'Enter' && invitedTo()) $('join').click(); };
$('codeIn').onkeydown = e => { if (e.key === 'Enter') $('join').click(); };
(async () => {
  let ok = false;
  try { ok = (await (await fetch('api/ping')).json()).lasvegas === true; } catch {}
  $('online').hidden = $('create').hidden = !ok; $('offline').hidden = ok;
  hostUp = ok; showInvite();
  $('iosHint').hidden = !(ok && !installed && /iPhone|iPad/.test(navigator.userAgent));
  const seat = store.get('seat'), c = $('codeIn').value;
  if (ok && seat && !link && (!c || c === seat.code)) link = online(seat);
})();
}
