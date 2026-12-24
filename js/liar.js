// 吹牛骰子：每人蓋著骰子，輪流喊「全場至少有幾個幾點」，不信就抓。
import { secure, pick } from './rng.js';
import { event, nextAlive, placeDelta } from './party.js';

export const TWISTS = [
  { id: 'none', name: '經典局', desc: '1 點可以當任何點數，每人三條命。' },
  { id: 'flash', name: '閃電局', desc: '每人只有兩條命，一翻兩瞪眼。' },
  { id: 'plain', name: '沒有萬用', desc: '這一局的 1 點就只是 1 點。' },
  { id: 'more', name: '多一顆', desc: '每人搖 6 顆骰子。' },
  { id: 'double', name: '加倍甜', desc: '這一局的輸贏分數全部加倍。' },
];
export const MIN = 2, MAX = 6;
const ord = f => (f === 1 ? 7 : f);
export const matches = (d, f, s) => d === f || (s.twist !== 'plain' && d === 1);
const per = s => (s.twist === 'more' ? 6 : 5);
export const totalDice = s => s.out.filter(o => !o).length * per(s);
export const valid = (q, f, s) => Number.isInteger(q) && Number.isInteger(f) && f >= 1 && f <= 6 && q >= 1 && q <= totalDice(s) && (!s.last || q > s.last.q || (q === s.last.q && ord(f) > ord(s.last.f)));
const roll = s => { s.dice = s.out.map(o => (o ? [] : Array.from({ length: per(s) }, () => 1 + Math.floor(s.r() * 6)).sort())); };

export function create(n, { twist = 'none', r = secure } = {}) {
  const s = { n, twist, r, lives: Array(n).fill(twist === 'flash' ? 2 : 3), out: Array(n).fill(false), order: [], turn: Math.floor(r() * n), last: null, phase: 'bid', show: null, over: null, ev: null, evn: 0, round: 1, hit: null };
  roll(s);
  return s;
}
export function act(s, seat, a) {
  if (s.over) return '這局已經結束了';
  if (seat !== s.turn) return '還沒輪到你';
  s.hit = null;
  if (s.phase === 'show') {
    if (a?.k !== 'next') return '正在開骰子';
    if (s.out[seat]) s.turn = nextAlive(s, seat);
    Object.assign(s, { phase: 'bid', show: null, last: null, round: s.round + 1 });
    roll(s);
    event(s, s.turn, 'draw', `第 ${s.round} 輪，重新搖骰`);
    return null;
  }
  if (a?.k === 'bid') {
    if (!valid(a.q, a.f, s)) return '要喊得比上一個人大';
    s.last = { seat, q: a.q, f: a.f };
    event(s, seat, 'play', `${a.q} 個 ${a.f}`);
    s.turn = nextAlive(s, seat);
    return null;
  }
  if (a?.k !== 'open') return '不認得的動作';
  if (!s.last) return '還沒有人喊';
  const { q, f, seat: bidder } = s.last, count = s.dice.flat().filter(d => matches(d, f, s)).length, loser = count >= q ? seat : bidder;
  s.show = { q, f, count, bidder, opener: seat, loser, dice: s.dice };
  s.phase = 'show';
  s.lives[loser]--;
  if (!s.lives[loser]) { s.out[loser] = true; s.order.push(loser); }
  s.hit = { k: 'liar', by: loser === seat ? bidder : seat, to: loser };
  event(s, seat, 'bomb', count >= q ? '抓錯了！' : '抓到吹牛！');
  s.turn = loser;
  const live = s.out.flatMap((o, p) => (o ? [] : [p]));
  if (live.length === 1) { s.order.push(live[0]); s.over = placeDelta(s); }
  return null;
}
export const view = (s, seat) => ({
  n: s.n, twist: s.twist, turn: s.turn, out: s.out, lives: s.lives, last: s.last, phase: s.phase, show: s.show, round: s.round, over: s.over, ev: s.ev,
  dice: s.dice[seat], counts: s.lives, hand: [],
});
export function bot(s, seat) {
  if (s.phase === 'show') return { k: 'next' };
  const own = s.dice[seat], rest = totalDice(s) - own.length;
  const est = f => own.filter(d => matches(d, f, s)).length + rest * (s.twist === 'plain' || f === 1 ? 1 / 6 : 1 / 3);
  if (s.last && s.last.q > est(s.last.f) + 0.4 + secure() * 1.3) return { k: 'open' };
  let best = null;
  for (let f = 1; f <= 6; f++) {
    let q = s.last ? s.last.q : Math.max(1, Math.floor(est(f) - 1 - secure()));
    while (!valid(q, f, s)) if (++q > totalDice(s)) break;
    if (!valid(q, f, s)) continue;
    const v = est(f) - q + secure() * 0.9;
    if (!best || v > best.v) best = { v, q, f };
  }
  if (!best || (s.last && best.v < -1.1)) return { k: 'open' };
  return { k: 'bid', q: best.q, f: best.f };
}
export const randomTwist = r => pick(TWISTS, r).id;
