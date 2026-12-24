// 九九：輪流出牌累加，不能超過上限，沒牌可出就出局。牌的編號和大老二相同。
import { shuffle, secure, pick } from './rng.js';
import { RANKS } from './big2.js';
import { placeDelta, event, nextAlive } from './party.js';

export const TWISTS = [
  { id: 'none', name: '經典局', desc: '從 0 開始往上加，超過 99 就出局。' },
  { id: 'high', name: '高空開局', desc: '一開始就是 50，馬上就緊張。' },
  { id: 'low', name: '矮天花板', desc: '這一局的上限只有 66。' },
  { id: 'many', name: '大手牌', desc: '每人拿 6 張，招數更多。' },
  { id: 'double', name: '加倍甜', desc: '這一局的輸贏分數全部加倍。' },
];
export const MIN = 2, MAX = 6, ZERO = 47; // 黑桃 A
const FACE = { 4: 'rev', 5: 'point', 10: '±10', J: 'pass', Q: '±20', K: 'max' };
export const kindOf = c => (c === ZERO ? 'zero' : FACE[RANKS[c >> 2]] || 'num');
export const valueOf = c => ({ A: 1 }[RANKS[c >> 2]] || +RANKS[c >> 2]);
export const TIP = { zero: '歸零', rev: '迴轉', point: '指定', '±10': '±10', pass: '跳過', '±20': '±20', max: '頂到滿' };
export const tip = c => TIP[kindOf(c)] || `+${valueOf(c)}`;
export function result(c, s, sign = 1) {
  const k = kindOf(c);
  if (k === 'zero') return 0;
  if (k === 'max') return s.limit;
  if (k === 'num') return s.total + valueOf(c);
  if (k[0] === '±') return Math.max(0, s.total + sign * +k.slice(1));
  return s.total;
}
export const can = (c, s, sign = 1) => result(c, s, sign) <= s.limit;
export const playable = (c, s) => can(c, s) || kindOf(c)[0] === '±';

export function create(n, { twist = 'none', r = secure } = {}) {
  const deck = shuffle([...Array(52).keys()], r), per = twist === 'many' ? 6 : 4;
  return {
    n, twist, r, hands: Array.from({ length: n }, () => deck.splice(0, per)), deck, total: twist === 'high' ? 50 : 0, limit: twist === 'low' ? 66 : 99,
    dir: 1, turn: Math.floor(r() * n), out: Array(n).fill(false), order: [], last: null, over: null, ev: null, evn: 0, hit: null,
  };
}
export function act(s, seat, a) {
  if (s.over) return '這局已經結束了';
  if (seat !== s.turn) return '還沒輪到你';
  const hand = s.hands[seat];
  s.hit = null;
  if (a?.k === 'bust') {
    if (hand.some(c => playable(c, s))) return '你還有牌可以出';
    s.out[seat] = true;
    s.order.push(seat);
    s.hands[seat] = [];
    s.hit = { k: 'bust', to: seat, by: s.last?.seat === seat ? undefined : s.last?.seat };
    event(s, seat, 'caught', hand.length ? '沒牌可出，出局！' : '手牌用完，出局！', { hold: 1200 });
    s.turn = nextAlive(s, seat);
    if (s.out.filter(o => !o).length === 1) {
      s.order.push(s.turn);
      s.over = placeDelta(s);
    }
    return null;
  }
  if (a?.k !== 'play') return '不認得的動作';
  const c = a.card, sign = a.sign === -1 ? -1 : 1, k = kindOf(c ?? 0);
  if (!hand.includes(c)) return '這張牌不在你手上';
  if (sign < 0 && k[0] !== '±') return '這張牌不能減';
  if (!can(c, s, sign)) return `會超過 ${s.limit}`;
  if (k === 'point' && (!Number.isInteger(a.to) || a.to === seat || s.out[a.to] !== false)) return '請指定一位還在場的人';
  const before = s.total;
  s.total = result(c, s, sign);
  s.hands[seat] = hand.filter(x => x !== c);
  if (s.deck.length) s.hands[seat].push(s.deck.pop());
  s.last = { card: c, seat, before };
  if (k === 'rev') s.dir *= -1;
  s.turn = k === 'point' ? a.to : nextAlive(s, seat);
  const diff = s.total - before;
  event(s, seat, k === 'num' ? 'play' : 'action', { zero: '歸零！', max: `直接頂到 ${s.limit}！`, rev: '迴轉！', pass: '跳過，不加', point: '指定下一個！' }[k] || `${diff < 0 ? '減' : '加'} ${Math.abs(diff)}，變 ${s.total}`, { to: k === 'point' ? a.to : undefined });
  if (k === 'point') s.hit = { k: 'point', by: seat, to: a.to };
  return null;
}
export const view = (s, seat) => ({
  n: s.n, twist: s.twist, total: s.total, limit: s.limit, dir: s.dir, turn: s.turn, out: s.out, last: s.last, deck: s.deck.length, over: s.over, ev: s.ev,
  counts: s.hands.map(h => h.length), hand: s.hands[seat],
});
export function bot(s, seat) {
  const hand = s.hands[seat], opts = hand.flatMap(c => (kindOf(c)[0] === '±' ? [[c, 1], [c, -1]] : [[c, 1]])).filter(([c, g]) => can(c, s, g));
  if (!opts.length) return { k: 'bust' };
  // 平常先丟數字牌，功能牌留到快滿的時候
  const keep = { num: 0, '±10': 14, '±20': 18, rev: 24, pass: 24, point: 26, max: 20, zero: 40 };
  const tight = s.total > s.limit - 12;
  const score = ([c, g]) => (kindOf(c) === 'num' ? valueOf(c) : tight ? 0 : -keep[kindOf(c)]) + (g < 0 && !tight ? -30 : 0) + (tight && kindOf(c) === 'zero' ? -5 : 0) + secure() * 3;
  const [card, sign] = opts.sort((a, b) => score(b) - score(a))[0];
  return { k: 'play', card, sign, to: pick([...Array(s.n).keys()].filter(i => i !== seat && !s.out[i]), secure) };
}
export const randomTwist = r => pick(TWISTS, r).id;
