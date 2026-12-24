// 抽鬼牌：輪流抽下一家一張，湊成對就丟掉，最後手上剩鬼的人輸。牌 0..51 同大老二，52 是鬼。
import { shuffle, secure, pick } from './rng.js';
import { event, nextAlive } from './party.js';

export const TWISTS = [
  { id: 'none', name: '經典局', desc: '湊對丟牌，別當最後拿鬼的人。' },
  { id: 'many', name: '加量不加價', desc: '用一整副牌，手牌更多。' },
  { id: 'wind', name: '手牌大風吹', desc: '每抽滿兩圈，所有人把手牌傳給下一家。' },
  { id: 'double', name: '加倍甜', desc: '這一局的輸贏分數全部加倍。' },
];
export const MIN = 2, MAX = 6, GHOST = 52;
const rk = c => c >> 2;
function dropPairs(hand) {
  const left = [], gone = [];
  for (const c of hand) {
    const i = left.findIndex(x => rk(x) === rk(c));
    if (i >= 0) gone.push(...left.splice(i, 1), c); else left.push(c);
  }
  return [left, gone];
}
export function create(n, { twist = 'none', r = secure } = {}) {
  const copies = twist === 'many' || n > 4 ? 4 : 2;
  const deck = shuffle([...Array(52).keys()].filter(c => (c & 3) < copies).concat(GHOST), r), hands = Array.from({ length: n }, () => []);
  deck.forEach((c, i) => hands[i % n].push(c));
  const s = { n, twist, r, hands: hands.map(h => shuffle(dropPairs(h)[0], r)), out: Array(n).fill(false), order: [], turn: Math.floor(r() * n), pair: null, got: null, draws: 0, over: null, ev: null, evn: 0, hit: null };
  settle(s, []);
  if (s.out[s.turn]) s.turn = nextAlive(s, s.turn);
  return s;
}
function settle(s, first) {
  for (const p of [...first, ...s.hands.keys()]) if (!s.out[p] && !s.hands[p].length) { s.out[p] = true; s.order.push(p); }
  if (s.out.filter(o => !o).length > 1) return;
  const loser = s.out.indexOf(false), m = s.twist === 'double' ? 2 : 1, w = s.order[0];
  s.over = { winner: w, loser, delta: s.hands.map((_, p) => (p === w ? 10 * m : p === loser ? -10 * m : 0)), note: s.hands.map((_, p) => (p === loser ? '鬼牌在手上' : `第 ${s.order.indexOf(p) + 1} 個安全`)) };
}
export const target = s => nextAlive(s, s.turn, 1);
export function act(s, seat, a) {
  if (s.over) return '這局已經結束了';
  if (seat !== s.turn) return '還沒輪到你';
  const from = target(s);
  if (a?.k !== 'take' || !Number.isInteger(a.i) || a.i < 0 || a.i >= s.hands[from].length) return '請選一張牌';
  s.hit = null;
  const [card] = s.hands[from].splice(a.i, 1), mate = s.hands[seat].find(c => rk(c) === rk(card));
  s.got = { by: seat, from, card, pair: mate != null };
  let txt = '沒湊成對';
  if (mate != null) { s.pair = { by: seat, cards: [mate, card] }; s.hands[seat] = s.hands[seat].filter(c => c !== mate); txt = '湊成一對！'; } else s.hands[seat] = shuffle([...s.hands[seat], card], s.r);
  settle(s, [seat, from]);
  if (s.out[seat] && !s.over) txt += '安全過關';
  if (!s.over && s.twist === 'wind' && ++s.draws % (s.n * 2) === 0) {
    const live = s.hands.map((_, p) => p).filter(p => !s.out[p]), old = live.map(p => s.hands[p]);
    live.forEach((p, i) => { s.hands[live[(i + 1) % live.length]] = old[i]; });
    txt += '。手牌大風吹！';
  }
  event(s, seat, mate != null ? 'action' : 'draw', txt, { from, hold: 700 });
  if (!s.over) s.turn = nextAlive(s, seat, 1);
  return null;
}
// 抽到什麼只有抽的人和被抽的人知道
export const view = (s, seat) => ({
  n: s.n, twist: s.twist, turn: s.turn, out: s.out, pair: s.pair, over: s.over, ev: s.ev, target: s.over ? null : target(s),
  got: s.got && (s.got.by === seat || s.got.from === seat || s.got.pair) ? s.got : null, counts: s.hands.map(h => h.length), hand: s.hands[seat],
});
export const bot = s => ({ k: 'take', i: Math.floor(secure() * s.hands[target(s)].length) });
export const randomTwist = r => pick(TWISTS, r).id;
