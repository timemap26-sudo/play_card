// 大老二引擎。牌 = 0..51：點數 c>>2（0 是 3、12 是 2），花色 c&3（♣♦♥♠）。
import { shuffle, secure, pick } from './rng.js';

export const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
export const SUITS = ['梅花', '方塊', '紅心', '黑桃'];
export const TYPE_NAME = { single: '單張', pair: '對子', triple: '三條', straight: '順子', full: '葫蘆', quad: '鐵支', sflush: '同花順' };
export const TWISTS = [
  { id: 'none', name: '經典局', desc: '照正常規則來，靠實力說話。' },
  { id: 'suits', name: '花色大風吹', desc: '這一局的花色大小重新洗過。' },
  { id: 'triple', name: '三條派對', desc: '這一局可以直接出三條。' },
  { id: 'gift', name: '交換禮物', desc: '開局前，每人隨機送一張牌給下一家。' },
  { id: 'lucky', name: '幸運點數', desc: '打出幸運點數，每張額外加 2 分。' },
  { id: 'double', name: '加倍甜', desc: '這一局的輸贏分數全部加倍。' },
];
export const MIN = 2, MAX = 4;
const rk = c => c >> 2, su = c => c & 3;
export const power = (c, so) => rk(c) * 4 + so[su(c)];

export function classify(cards, ctx) {
  const n = cards.length, so = ctx.so;
  if (![1, 2, 3, 5].includes(n)) return null;
  const cs = [...cards].sort((a, b) => power(a, so) - power(b, so));
  const r = cs.map(rk), top = cs[n - 1];
  const mk = (type, p, bomb = 0) => ({ type, n, power: p, bomb });
  if (n === 1) return mk('single', power(top, so));
  if (n === 2) return r[0] === r[1] ? mk('pair', power(top, so)) : null;
  if (n === 3) return ctx.twist === 'triple' && r[0] === r[2] ? mk('triple', r[0]) : null;
  if (r[0] === r[3] || r[1] === r[4]) return mk('quad', r[2], 1);
  if ((r[0] === r[1] && r[2] === r[4]) || (r[0] === r[2] && r[3] === r[4])) return mk('full', r[2]);
  let p = -1;
  const key = r.join();
  if (key === '0,1,2,3,12') p = power(top, so);                    // 2-3-4-5-6 最大
  else if (key === '0,1,2,11,12') p = power(cs[2], so) - 100;      // A-2-3-4-5 最小
  else if (r[4] <= 11 && r.every((x, i) => x === r[0] + i)) p = power(top, so);
  else return null;
  const flush = cs.every(c => su(c) === su(cs[0]));
  return flush ? mk('sflush', p, 2) : mk('straight', p);
}
export function beats(a, b) {
  if (!b) return true;
  if (a.bomb !== b.bomb) return a.bomb > b.bomb;
  return a.type === b.type && a.power > b.power;
}
function* combos(a, k, start = 0, cur = []) {
  if (cur.length === k) { yield [...cur]; return; }
  for (let i = start; i <= a.length - (k - cur.length); i++) {
    cur.push(a[i]); yield* combos(a, k, i + 1, cur); cur.pop();
  }
}
// 找出手上所有能出的組合；ctx = {so, twist, last, must}
export function moves(hand, ctx) {
  const out = [], last = ctx.last && ctx.last.combo;
  const add = cards => {
    if (ctx.must != null && !cards.includes(ctx.must)) return;
    const c = classify(cards, ctx);
    if (c && beats(c, last)) out.push({ cards, combo: c });
  };
  if (!last || last.n === 1) hand.forEach(c => add([c]));
  const by = {};
  hand.forEach(c => (by[rk(c)] ||= []).push(c));
  if (!last || last.n === 2) for (const g of Object.values(by)) for (const c of combos(g, 2)) add(c);
  if (ctx.twist === 'triple' && (!last || last.n === 3)) for (const g of Object.values(by)) for (const c of combos(g, 3)) add(c);
  for (const c of combos(hand, 5)) add(c);
  return out;
}

// 手上有哪些牌組，每種只列代表：順子看點數、葫蘆和鐵支看主體，其他牌配最小的。
// ctx.last 有值時，能壓過桌面的會標 ok 並排在前面
export function groups(hand, ctx) {
  const free = { ...ctx, last: null, must: null }, now = new Set(moves(hand, ctx).map(m => m.cards.join())), out = {};
  const load = cs => cs.reduce((t, c) => t + (c >> 2), 0);
  for (const m of moves(hand, free)) {
    const { type, power: p } = m.combo;
    if (type === 'single') continue;
    const key = type === 'straight' ? Math.floor(p / 4) : type === 'sflush' ? m.cards.join() : type === 'pair' ? m.cards[0] >> 2 : p;
    const g = (out[type] ||= new Map()), old = g.get(key), item = { cards: m.cards, combo: m.combo, ok: now.has(m.cards.join()) };
    if (!old || item.ok > old.ok || (item.ok === old.ok && (load(item.cards) < load(old.cards) || (load(item.cards) === load(old.cards) && p < old.combo.power)))) g.set(key, item);
  }
  return ['sflush', 'quad', 'full', 'straight', 'triple', 'pair'].filter(t => out[t]).map(type => ({ type, list: [...out[type].values()].sort((a, b) => b.ok - a.ok || a.combo.power - b.combo.power) }));
}

export function create(n, { twist = 'none', r = secure } = {}) {
  const deck = shuffle([...Array(52).keys()], r), per = n === 4 ? 13 : n === 3 ? 17 : 13;
  const so = twist === 'suits' ? shuffle([0, 1, 2, 3], r) : [0, 1, 2, 3];
  const hands = Array.from({ length: n }, (_, i) => deck.slice(i * per, (i + 1) * per));
  if (twist === 'gift') {
    const g = hands.map(h => h.splice(Math.floor(r() * h.length), 1)[0]);
    g.forEach((c, i) => hands[(i + 1) % n].push(c));
  }
  const must = hands.flat().reduce((m, c) => (power(c, so) < power(m, so) ? c : m));
  return {
    n, twist, so, hands, must, lucky: twist === 'lucky' ? Math.floor(r() * 13) : null, bonus: Array(n).fill(0),
    turn: hands.findIndex(h => h.includes(must)), last: null, passed: Array(n).fill(false), over: null, ev: null, evn: 0,
  };
}
const event = (s, seat, kind, txt) => { s.ev = { n: ++s.evn, seat, kind, txt }; };

export function act(s, seat, a) {
  if (s.over) return '這局已經結束了';
  s.hit = null;
  if (seat !== s.turn) return '還沒輪到你';
  if (a?.k === 'pass') {
    if (!s.last) return '你是這一輪的第一個，一定要出牌';
    s.passed[seat] = true;
    event(s, seat, 'pass', 'PASS');
  } else if (a?.k === 'play') {
    const cards = a.cards, hand = s.hands[seat];
    if (!Array.isArray(cards) || !cards.length || new Set(cards).size !== cards.length || !cards.every(c => hand.includes(c))) return '這些牌不在你手上';
    const combo = classify(cards, s);
    if (!combo) return '這不是可以出的牌型';
    if (s.must != null && !cards.includes(s.must)) return `第一手一定要包含${SUITS[su(s.must)]}${RANKS[rk(s.must)]}`;
    if (!beats(combo, s.last?.combo)) return '壓不過桌上的牌';
    s.hands[seat] = hand.filter(c => !cards.includes(c));
    s.must = null;
    if (s.lucky != null) s.bonus[seat] += 2 * cards.filter(c => rk(c) === s.lucky).length;
    if (s.hands[seat].length === 1) s.hit = { k: 'last', to: seat };
    else if (s.last && (combo.bomb || combo.power >= 48)) s.hit = { k: 'bomb', by: seat, to: s.last.seat };
    s.last = { cards: [...cards].sort((x, y) => power(x, s.so) - power(y, s.so)), combo, seat };
    const left = s.hands[seat].length;
    event(s, seat, combo.bomb ? 'bomb' : 'play', combo.bomb ? TYPE_NAME[combo.type] + '！' : left === 1 ? '剩一張！' : TYPE_NAME[combo.type]);
    if (!left) return finish(s, seat);
  } else return '不認得的動作';
  let t = seat;
  do t = (t + 1) % s.n; while (s.passed[t] && t !== s.last.seat);
  if (t === s.last.seat) { s.last = null; s.passed.fill(false); }
  s.turn = t;
  return null;
}
function finish(s, w) {
  const mult = s.twist === 'double' ? 2 : 1;
  const delta = s.hands.map(h => {
    const x = h.length >= 13 ? 3 : h.length >= 10 ? 2 : 1;
    return -h.length * x * 2 ** h.filter(c => rk(c) === 12).length * mult;
  });
  delta[w] = -delta.reduce((a, b) => a + b, 0);
  s.over = { winner: w, delta: delta.map((d, i) => d + s.bonus[i] || 0) };
  return null;
}
export function view(s, seat) {
  return {
    n: s.n, twist: s.twist, so: s.so, lucky: s.lucky, turn: s.turn, last: s.last, passed: s.passed, ev: s.ev, over: s.over,
    must: s.must != null && s.hands[seat].includes(s.must) ? s.must : null,
    counts: s.hands.map(h => h.length), hand: s.hands[seat], hands: s.over ? s.hands : null,
  };
}

// 估計還要幾手才能出完，越低越好
function cost(hand) {
  const base = Array(13).fill(0);
  hand.forEach(c => base[rk(c)]++);
  const singleCost = r => (r === 12 ? 0.25 : r === 11 ? 0.55 : 1.1 - r * 0.03);
  const flat = cnt => {
    let quads = 0, trips = 0, pairs = [], singles = [];
    cnt.forEach((k, r) => { if (k === 4) quads++; else if (k === 3) trips++; else if (k === 2) pairs.push(r); else if (k === 1) singles.push(r); });
    pairs = pairs.slice(Math.min(trips, pairs.length));
    const spare = Math.max(0, trips - (cnt.filter(k => k === 2).length));
    singles = singles.slice(quads);
    return quads * 0.4 + trips + spare * 0.8 + pairs.reduce((a, r) => a + singleCost(r), 0) + singles.reduce((a, r) => a + singleCost(r), 0);
  };
  const go = (cnt, depth) => {
    let best = flat(cnt);
    if (depth) for (let i = 0; i <= 7; i++) {
      if (cnt[i] && cnt[i + 1] && cnt[i + 2] && cnt[i + 3] && cnt[i + 4]) {
        const c = [...cnt];
        for (let j = 0; j < 5; j++) c[i + j]--;
        best = Math.min(best, 0.9 + go(c, depth - 1));
      }
    }
    return best;
  };
  return go(base, 2);
}
export function bot(s, seat) {
  const hand = s.hands[seat], ms = moves(hand, s);
  if (!ms.length) return { k: 'pass' };
  const win = ms.find(m => m.cards.length === hand.length);
  if (win) return { k: 'play', cards: win.cards };
  const others = s.hands.map((h, i) => (i === seat ? 99 : h.length)), danger = Math.min(...others);
  let best = null;
  for (const m of ms) {
    const rest = hand.filter(c => !m.cards.includes(c));
    let v = cost(rest) + m.combo.power * 0.002 + (m.combo.bomb && danger > 5 ? 0.7 : 0) - (s.last ? 0 : m.cards.length * 0.05) + secure() * 0.08;
    if (danger === 1 && m.combo.type === 'single') v += (s.last ? 0 : 3) - m.combo.power * 0.1;
    if (!best || v < best.v) best = { v, m };
  }
  if (s.last && danger > 3 && best.v > cost(hand) - 0.12) return { k: 'pass' };
  return { k: 'play', cards: best.m.cards };
}
export const randomTwist = r => pick(TWISTS, r).id;
