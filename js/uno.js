// UNO 引擎。牌 = 0..107，用 CARD 查顏色（0紅 1黃 2綠 3藍 4萬用）與內容。
import { shuffle, secure, pick } from './rng.js';

export const COLORS = ['紅色', '黃色', '綠色', '藍色', '萬用'];
export const NAME = { skip: '跳過', rev: '迴轉', '+2': '加兩張', wild: '換顏色', '+4': '換色加四張' };
export const CARD = [];
for (let c = 0; c < 4; c++) {
  CARD.push({ c, v: '0' });
  for (const v of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'rev', '+2']) CARD.push({ c, v }, { c, v });
}
for (const v of ['wild', '+4']) for (let i = 0; i < 4; i++) CARD.push({ c: 4, v });

export const TWISTS = [
  { id: 'none', name: '經典局', desc: '照正常規則來，看誰先喊 UNO。' },
  { id: 'stack', name: '疊疊樂', desc: '+2 可以疊 +2 或 +4，+4 可以疊 +4，罰牌一路傳下去。' },
  { id: 'spin', name: '手牌轉轉樂', desc: '打出 0，所有人把手牌傳給下一家；打出 7，和下一家換手牌。' },
  { id: 'dig', name: '抽到底', desc: '沒牌出的時候，要一直抽到能出為止。' },
  { id: 'flash', name: '閃電局', desc: '每人只發 5 張，速戰速決。' },
  { id: 'double', name: '加倍甜', desc: '這一局的輸贏分數全部加倍。' },
];
export const MIN = 2, MAX = 6;
export const points = id => { const v = CARD[id].v; return CARD[id].c === 4 ? 50 : v.length > 1 ? 20 : +v; };

// ctx = {top, color, pending, drawn}
export function playable(id, ctx) {
  const k = CARD[id], top = CARD[ctx.top];
  if (ctx.drawn != null && id !== ctx.drawn) return false;
  if (ctx.pending) return k.v === '+4' || (k.v === '+2' && top.v === '+2');
  return k.c === 4 || k.c === ctx.color || k.v === top.v;
}
export function create(n, { twist = 'none', r = secure } = {}) {
  const deck = shuffle(CARD.map((_, i) => i), r), per = twist === 'flash' ? 5 : 7;
  const hands = Array.from({ length: n }, () => deck.splice(0, per));
  const i = deck.findIndex(id => CARD[id].v.length === 1);
  const top = deck.splice(i, 1)[0];
  return {
    n, twist, deck, hands, discard: [top], top, color: CARD[top].c, dir: 1, turn: Math.floor(r() * n), pending: 0, drawn: null,
    by: null, called: Array(n).fill(false), vuln: null, over: null, ev: null, evn: 0, stuck: 0, r,
  };
}
const event = (s, seat, kind, txt) => { s.ev = { n: ++s.evn, seat, kind, txt }; };
const step = (s, from, k = 1) => (((from + s.dir * k) % s.n) + s.n) % s.n;
function give(s, seat, k) {
  let got = 0;
  for (; got < k; got++) {
    if (!s.deck.length) {
      s.deck = shuffle(s.discard.slice(0, -1), s.r);
      s.discard = [s.top];
      if (!s.deck.length) break;
    }
    s.hands[seat].push(s.deck.pop());
  }
  if (s.hands[seat].length > 1) s.called[seat] = false;
  return got;
}
export function act(s, seat, a) {
  if (s.over) return '這局已經結束了';
  const hand = s.hands[seat];
  s.hit = null;
  if (a?.k === 'uno') {
    if (s.called[seat] || !(hand.length === 1 || (hand.length === 2 && s.turn === seat))) return '現在還不能喊 UNO';
    s.called[seat] = true;
    if (s.vuln === seat) s.vuln = null;
    event(s, seat, 'uno', 'UNO！');
    return null;
  }
  if (a?.k === 'catch') {
    if (s.vuln == null || s.vuln === seat) return '沒有人可以抓';
    const v = s.vuln;
    s.vuln = null;
    give(s, v, 2);
    event(s, v, 'caught', '忘了喊，抽 2 張');
    return null;
  }
  if (seat !== s.turn) return '還沒輪到你';
  if (a?.k === 'draw') {
    if (s.drawn != null) return '這回合已經抽過了';
    s.vuln = null;
    if (s.pending) {
      const p = s.pending;
      s.pending = 0;
      give(s, seat, p);
      event(s, seat, 'draw', `吃下 ${p} 張`);
      s.turn = step(s, seat);
      return null;
    }
    let got = 0, last;
    do {
      if (!give(s, seat, 1)) break;
      got++;
      last = hand[hand.length - 1];
    } while (s.twist === 'dig' && !playable(last, s));
    event(s, seat, 'draw', got ? `抽 ${got} 張` : '沒牌可抽');
    if (got && playable(last, s)) { s.drawn = last; s.stuck = 0; } else {
      s.stuck = got ? 0 : s.stuck + 1;
      s.turn = step(s, seat);
      if (s.stuck > s.n) finish(s, s.hands.map((h, i) => [h.reduce((t, c) => t + points(c), 0), i]).sort((x, y) => x[0] - y[0])[0][1]);
    }
    return null;
  }
  if (a?.k === 'pass') {
    if (s.drawn == null) return '要先抽一張牌';
    s.drawn = null;
    event(s, seat, 'pass', '先不出');
    s.turn = step(s, seat);
    return null;
  }
  if (a?.k !== 'play') return '不認得的動作';
  const id = a.card;
  if (!hand.includes(id)) return '這張牌不在你手上';
  if (!playable(id, s)) return s.pending ? '要疊加牌，或是把罰牌吃下來' : '顏色或圖案要和上一張一樣';
  const k = CARD[id];
  if (k.c === 4 && ![0, 1, 2, 3].includes(a.color)) return '請選一個顏色';
  s.hands[seat] = hand.filter(c => c !== id);
  s.discard.push(id);
  s.top = id;
  s.by = seat;
  s.color = k.c === 4 ? a.color : k.c;
  s.drawn = null;
  s.vuln = null;
  s.stuck = 0;
  s.hit = null;
  const target = step(s, seat);
  let txt = k.v.length > 1 ? NAME[k.v] : '', jump = 1;
  if (k.c === 4) txt = `換${COLORS[s.color]}`;
  if (!s.hands[seat].length) {
    // 最後一張如果是罰牌，下一家還是要抽完再算分
    if (k.v[0] === '+') give(s, step(s, seat), s.pending + +k.v[1]);
    event(s, seat, 'play', '出完了！');
    return finish(s, seat);
  }
  if (k.v === 'rev') { s.dir *= -1; if (s.n === 2) jump = 2; }
  if (k.v === 'skip') jump = 2;
  if (k.v[0] === '+') {
    const add = +k.v[1];
    if (s.twist === 'stack') { s.pending += add; txt += `，累積 +${s.pending}`; } else { give(s, step(s, seat), add); jump = 2; if (k.v === '+4') txt += '，+4'; }
  }
  if (s.hands[seat].length === 1) s.hit = { k: 'last', to: seat };
  else if (k.v[0] === '+' || k.v === 'skip') s.hit = { k: k.v === 'skip' ? 'skip' : 'draw', by: seat, to: target };
  if (s.hands[seat].length === 1 && !s.called[seat]) s.vuln = seat;
  if (s.twist === 'spin' && (k.v === '0' || k.v === '7')) {
    const old = s.hands, nx = step(s, seat);
    if (k.v === '0') { s.hands = [...old]; old.forEach((h, i) => { s.hands[step(s, i)] = h; }); txt = '全部傳一圈！'; } else { s.hands = [...old]; s.hands[seat] = old[nx]; s.hands[nx] = old[seat]; txt = '和下一家換牌！'; }
    // 換到剩一張不是自己打出來的，不罰
    s.vuln = null;
    s.called = s.hands.map(h => h.length === 1);
  }
  event(s, seat, k.v.length > 1 ? 'action' : 'play', txt);
  s.turn = step(s, seat, jump);
  return null;
}
function finish(s, w) {
  const m = s.twist === 'double' ? 2 : 1;
  const delta = s.hands.map((h, i) => (i === w ? 0 : -m * h.reduce((t, c) => t + points(c), 0)));
  delta[w] = -delta.reduce((a, b) => a + b, 0);
  s.over = { winner: w, delta: delta.map(d => d || 0) };
  return null;
}
export function view(s, seat) {
  return {
    n: s.n, twist: s.twist, top: s.top, by: s.by, color: s.color, dir: s.dir, turn: s.turn, pending: s.pending, drawn: s.turn === seat ? s.drawn : null,
    called: s.called, vuln: s.vuln, deck: s.deck.length, ev: s.ev, over: s.over,
    counts: s.hands.map(h => h.length), hand: s.hands[seat], hands: s.over ? s.hands : null,
  };
}
export function bot(s, seat) {
  const hand = s.hands[seat], can = hand.filter(c => playable(c, s));
  if (!can.length) return { k: s.drawn != null ? 'pass' : 'draw' };
  const tally = [0, 0, 0, 0];
  hand.forEach(c => { if (CARD[c].c < 4) tally[CARD[c].c]++; });
  const nextLeft = s.hands[step(s, seat)].length;
  const score = c => {
    const k = CARD[c];
    let v = secure();
    if (k.c === 4) v -= hand.length > 3 ? 5 : 1; else v += tally[k.c] * 0.5;
    if (['skip', '+2', '+4', 'rev'].includes(k.v)) v += nextLeft <= 2 ? 8 : 0.6;
    return v + points(c) * 0.03;
  };
  const card = can.map(c => [score(c), c]).sort((a, b) => b[0] - a[0])[0][1];
  return { k: 'play', card, color: tally.indexOf(Math.max(...tally)) };
}
export const randomTwist = r => pick(TWISTS, r).id;
