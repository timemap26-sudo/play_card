// 大富翁引擎，一般版（rich）和命理版（fate）共用。棋盤 24 格（7×7 的外圈），每局換主題、店名順序和驚喜規則。
import { shuffle, secure, pick } from './rng.js';
import * as yi from './yijing.js';

export const TWISTS = [
  { id: 'none', name: '經典局', desc: '照正常規則來，12 輪後比誰最有錢。' },
  { id: 'sale', name: '開幕特賣', desc: '這一局買店面、加蓋全部半價。' },
  { id: 'toll', name: '黃金地段', desc: '這一局的過路費變成 1.5 倍。' },
  { id: 'bonus', name: '大紅包', desc: '經過起點領兩倍的錢。' },
  { id: 'gift', name: '開店禮', desc: '開局每人先送兩間隨機店面。' },
  { id: 'flash', name: '閃電局', desc: '只玩 8 輪，手腳要快。' },
  { id: 'double', name: '加倍甜', desc: '這一局的輸贏分數全部加倍。' },
];
export const MIN = 2, MAX = 4, SIZE = 24, JAIL = 6, BAIL = 100, TAX = 150, TOP = 3;
export const THEMES = [
  { name: '小吃街', shops: ['豆花店', '滷味攤', '蔥油餅', '刈包店', '肉圓攤', '雞排店', '珍奶店', '臭豆腐', '鹹酥雞', '牛肉麵', '小籠包', '火鍋店', '鐵板燒', '辦桌宴'] },
  { name: '森林村', shops: ['蘑菇屋', '蜂蜜坊', '橡果店', '花草園', '溫泉池', '樹屋', '麵包窯', '果醬鋪', '釣魚池', '星星塔', '螢火谷', '風車坊', '瀑布館', '城堡'] },
  { name: '星際站', shops: ['隕石攤', '月球屋', '火箭場', '星塵店', '衛星站', '太空艙', '銀河館', '彗星園', '土星環', '極光廳', '黑洞吧', '宇宙港', '外星城', '太陽宮'] },
  { name: '海島', shops: ['貝殼攤', '椰子屋', '衝浪店', '漁港', '燈塔', '珊瑚館', '潛水店', '鯨魚灣', '帆船塢', '海景屋', '珍珠坊', '水族館', '遊艇港', '海神宮'] },
];
const P = 'prop', C = 'chance';
const KINDS = ['start', P, C, P, P, P, 'jail', P, P, 'tax', P, P, 'park', P, C, P, P, C, 'gojail', P, 'gift', P, C, P];
const PRICES = [100, 140, 180, 220, 260, 320, 400];
// 命理版：五行各三間店
const KINDS_F = ['start', P, P, C, P, P, 'jail', P, C, P, P, P, 'park', P, 'tax', P, C, P, 'gojail', P, P, C, P, P];
const build = (kinds, prices, size) => { let k = 0; return kinds.map(type => (type === P ? { type, no: k, group: Math.floor(k / size), price: prices[Math.floor(k++ / size)] } : { type })); };
export const BOARDS = { rich: build(KINDS, PRICES, 2), fate: build(KINDS_F, [120, 160, 220, 280, 360], 3).map(b => (b.type === P ? { ...b, el: b.group } : b)) };
export const LABELS = {
  rich: { start: '起點', chance: '機會', jail: '禁閉室', tax: '繳稅', park: '公園', gojail: '抓去關', gift: '抽獎' },
  fate: { start: '太極', chance: '卜卦', jail: '閉關', tax: '點燈', park: '福德宮', gojail: '犯太歲' },
};
export const boardOf = s => BOARDS[s.mode];
export const liuNian = s => (s.year0 + s.round - 1) % 60;            // 流年干支
export const inSeason = s => yi.stemEl(liuNian(s) % 10);              // 當令五行
export const clash = (s, p) => s.mode === 'fate' && Math.abs(s.charts[p].pillars[0][1] - (liuNian(s) % 12)) === 6;

export const basePrice = (i, s) => boardOf(s)[i].price * (s.twist === 'sale' ? 0.5 : 1);
// 命理版：喜用五行的店打八折
export const price = (i, s, p) => basePrice(i, s) * (s.mode === 'fate' && s.charts[p]?.like === boardOf(s)[i].el ? 0.8 : 1);
export const upCost = (i, s) => basePrice(i, s) / 2;
const setOf = (i, s) => s.owner[i] != null && boardOf(s).every((t, j) => t.type !== P || t.group !== boardOf(s)[i].group || s.owner[j] === s.owner[i]);
// 影響過路費的命理因素，p 是付錢的人
export function omens(i, s, p) {
  if (s.mode !== 'fate') return [];
  const el = boardOf(s)[i].el, out = [];
  if (el === inSeason(s)) out.push({ t: '當令', x: 1.5 });
  if (p != null) {
    const day = s.charts[p].day;
    if (yi.feeds(el, day)) out.push({ t: '相生減半', x: 0.5 });
    if (yi.beatsEl(el, day)) out.push({ t: '相剋', x: 1.5 });
    if (s.twist === 'clash' && clash(s, p)) out.push({ t: '沖太歲', x: 2 });
  }
  return out;
}
export function rent(i, s, p) {
  const lv = s.level[i], x = omens(i, s, p).reduce((t, o) => t * o.x, 1);
  return Math.round(boardOf(s)[i].price * [0.3, 0.9, 2, 3.5][lv] * (lv === 0 && setOf(i, s) ? 2 : 1) * (s.twist === 'toll' ? 1.5 : 1) * x / 10) * 10;
}
export const worth = (s, p) => s.cash[p] + boardOf(s).reduce((t, b, i) => t + (s.owner[i] === p ? b.price * (1 + s.level[i] / 2) : 0), 0);

export function create(n, { twist = 'none', r = secure, mode = 'rich' } = {}) {
  const first = Math.floor(r() * n), theme = Math.floor(r() * THEMES.length);
  const s = {
    n, mode, twist, r, theme, shops: mode === 'fate' ? yi.shops(r) : shuffle(THEMES[theme].shops, r), cash: Array(n).fill(1200), pos: Array(n).fill(0), jail: Array(n).fill(false), out: Array(n).fill(false), pass: Array(n).fill(0),
    owner: Array(SIZE).fill(null), level: Array(SIZE).fill(0), first, turn: first, phase: 'roll', again: false, doubles: 0, round: 1, rounds: twist === 'flash' ? 8 : 12,
    mark: null, log: [], over: null, ev: null, evn: 0,
  };
  if (mode === 'fate') { s.charts = Array.from({ length: n }, () => yi.chart(r)); s.year0 = Math.floor(r() * 60); }
  if (twist === 'gift') shuffle(boardOf(s).flatMap((b, i) => (b.type === P ? [i] : [])), r).slice(0, n * 2).forEach((i, x) => { s.owner[i] = x % n; });
  return s;
}
const shop = (s, i) => s.shops[boardOf(s)[i].no];
const bonus = s => (s.twist === 'bonus' ? 400 : 200);

// 付不出來就先半價變賣（先拆樓、再賣最便宜的店），還是不夠就破產
function pay(s, from, to, amt) {
  let sold = 0;
  while (s.cash[from] < amt) {
    const B = boardOf(s), own = B.flatMap((b, i) => (s.owner[i] === from ? [i] : [])).sort((a, b) => s.level[b] - s.level[a] || B[a].price - B[b].price);
    if (!own.length) break;
    const i = own[0];
    if (s.level[i]) { s.level[i]--; s.cash[from] += B[i].price / 4; } else { s.owner[i] = null; s.cash[from] += B[i].price / 2; }
    sold++;
  }
  const paid = Math.min(amt, s.cash[from]);
  s.cash[from] -= paid;
  if (to != null) s.cash[to] += paid;
  if (paid < amt) { s.out[from] = true; s.jail[from] = false; note(s, from, '破產了'); return '破產了…'; }
  return sold ? '（變賣資產）' : '';
}
function note(s, seat, txt) {
  const last = s.log.at(-1);
  if (last?.seat === seat && txt.startsWith(last.txt)) s.log.pop(); // 同一件事只留比較完整的那句
  s.log.push({ seat, txt, round: s.round }); if (s.log.length > 70) s.log.shift();
}
function walk(s, p, steps, path) {
  const d = Math.sign(steps);
  for (let i = 0; i < Math.abs(steps); i++) {
    s.pos[p] = (s.pos[p] + d + SIZE) % SIZE;
    path.push(s.pos[p]);
    if (d > 0 && s.pos[p] === 0) { s.cash[p] += bonus(s); note(s, p, `經過起點，領 $${bonus(s)}`); }
  }
}
function lockUp(s, p, path) { s.hit = { k: 'jail', to: p }; s.pos[p] = JAIL; path.push(JAIL); s.jail[p] = true; s.again = false; }

// 每張機會卡回傳要顯示的文字；move 代表移動後要再處理一次落點
const CHANCE = [
  (s, p) => { s.cash[p] += 150; return { t: '發票中獎，領 $150' }; },
  (s, p) => { s.cash[p] += 100; return { t: '撿到寶藏，領 $100' }; },
  (s, p) => ({ t: '手機摔壞，付 $100' + pay(s, p, null, 100) }),
  (s, p) => ({ t: '請大家喝飲料，付 $60' + pay(s, p, null, 60) }),
  (s, p) => { s.out.forEach((o, q) => { if (!o && q !== p) pay(s, q, p, 50); }); s.hit = { k: 'birthday', to: p }; return { t: '今天生日，每人送你 $50' }; },
  (s, p, path) => { lockUp(s, p, path); return { t: '睡過頭，進禁閉室' }; },
  (s, p, path) => { walk(s, p, SIZE - s.pos[p], path); return { t: '搭便車回起點' }; },
  (s, p, path) => { walk(s, p, -3, path); return { t: '忘了帶錢包，退 3 格', move: 1 }; },
  (s, p, path) => { walk(s, p, 2, path); return { t: '順風，再走 2 格', move: 1 }; },
  (s, p) => { s.pass[p]++; return { t: '拿到一張免費通行券' }; },
  (s, p) => {
    const own = boardOf(s).flatMap((b, i) => (s.owner[i] === p && s.level[i] < TOP ? [i] : []));
    if (!own.length) { s.cash[p] += 80; return { t: '社區獎金，領 $80' }; }
    const i = pick(own, s.r);
    s.level[i]++;
    return { t: `${shop(s, i)}免費加蓋一層` };
  },
];
// 命理版的機會格：擲銅錢得一卦，照卦走
const FX = {
  jail: (s, p, path) => { lockUp(s, p, path); return { t: '去閉關' }; },
  home: (s, p, path) => { walk(s, p, SIZE - s.pos[p], path); return { t: '回到太極' }; },
  b3: (s, p, path) => { walk(s, p, -3, path); return { t: '退 3 格', move: 1 }; },
  f2: (s, p, path) => { walk(s, p, 2, path); return { t: '再走 2 格', move: 1 }; },
  pass: (s, p) => { s.pass[p]++; return { t: '得免費通行券' }; },
  birth: (s, p) => { CHANCE[4](s, p); return { t: '每人送你 $50' }; },
  treat: (s, p) => { let t = ''; s.out.forEach((o, q) => { if (!o && q !== p && !s.out[p]) t ||= pay(s, p, q, 40); }); return { t: '給每人 $40' + t }; },
  up: (s, p) => CHANCE[10](s, p),
};
function divine(s, p, path) {
  const g = yi.cast(s.r), h = yi.HEX[g.use];
  s.gua = g;
  let c;
  if (typeof h.fx === 'string') c = FX[h.fx](s, p, path);
  else if (h.fx > 0) { const v = h.fx * (s.twist === 'luck' ? 2 : 1); s.cash[p] += v; c = { t: `領 $${v}` }; } else c = { t: `付 $${-h.fx}` + pay(s, p, null, -h.fx) };
  return { ...c, t: `${h.name}卦：${c.t}` };
}
function land(s, p, path, depth = 0) {
  const i = s.pos[p], b = boardOf(s)[i], fate = s.mode === 'fate';
  switch (b.type) {
    case P: {
      const o = s.owner[i];
      if (o == null) {
        if (s.cash[p] >= price(i, s, p)) { s.phase = 'buy'; return `來到${shop(s, i)}`; }
        return '錢不夠買店';
      }
      if (o === p) {
        if (s.level[i] < TOP && s.cash[p] >= upCost(i, s)) { s.phase = 'up'; return '回到自己的店'; }
        return '回自己的店休息';
      }
      if (s.pass[p]) { s.pass[p]--; return '用掉免費通行券'; }
      const r = rent(i, s, p), why = omens(i, s, p).map(x => x.t).join('、');
      s.hit = { k: 'rent', by: o, to: p };
      return `付過路費 $${r}${why && `（${why}）`}` + pay(s, p, o, r);
    }
    case C: {
      const c = fate ? divine(s, p, path) : pick(CHANCE, s.r)(s, p, path);
      note(s, p, c.t);
      if (c.move && depth < 3) return `${c.t}，${land(s, p, path, depth + 1)}`;
      return c.t;
    }
    case 'tax': return `${fate ? '點光明燈' : '繳稅'} $${TAX}` + pay(s, p, null, TAX);
    case 'gift': { const g = 50 + 50 * Math.floor(s.r() * 5); s.cash[p] += g; return `抽獎抽中 $${g}`; }
    case 'gojail': lockUp(s, p, path); return fate ? '犯太歲，閉關去' : '被抓進禁閉室';
    case 'park': if (fate) { s.cash[p] += 80; return '福德宮賜福 $80'; } return '在公園曬太陽';
    case 'jail': return fate ? '路過閉關處' : '路過禁閉室';
    default: return fate ? '回到太極' : '在起點休息';
  }
}
const event = (s, seat, kind, txt, more = {}) => { s.ev = { n: ++s.evn, seat, kind, txt, ...more }; };
function advance(s) {
  s.phase = 'roll';
  const alive = s.out.filter(o => !o).length;
  if (alive <= 1) return finish(s);
  if (s.again && !s.out[s.turn]) return;
  s.doubles = 0;
  do {
    s.turn = (s.turn + 1) % s.n;
    if (s.turn === s.first && ++s.round > s.rounds) { s.round = s.rounds; return finish(s); }
  } while (s.out[s.turn]);
  if (s.jail[s.turn]) s.phase = 'jail';
}
function finish(s) {
  s.phase = 'end';
  const w = s.cash.map((_, p) => (s.out[p] ? -1 : worth(s, p))), top = w.indexOf(Math.max(...w)), m = s.twist === 'double' ? 2 : 1;
  const delta = w.map((x, p) => (p === top ? 0 : -m * Math.ceil((w[top] - Math.max(0, x)) / 100)));
  delta[top] = -delta.reduce((a, b) => a + b, 0);
  s.over = { winner: top, delta: delta.map(d => d || 0), worth: w.map(x => Math.max(0, x)) };
}
// 每個動作都附上每個人的金額變化；進入新的一輪時，再附上上一輪的總結
export function act(s, seat, a) {
  const before = [...s.cash], n = s.evn, round = s.round;
  s.mark ||= [...s.cash];
  const err = move(s, seat, a);
  if (err || s.evn === n) return err;
  s.ev.delta = s.cash.map((c, p) => c - before[p]);
  s.ev.to = s.hit?.k === 'rent' ? s.hit.by : null;
  s.ev.hold = s.ev.path ? 1500 : s.ev.kind === 'action' ? 800 : 200;
  if (s.round !== round) {
    s.ev.recap = { round, delta: s.cash.map((c, p) => c - s.mark[p]) };
    s.ev.hold += 2800;
    s.mark = [...s.cash];
  }
  return null;
}
function move(s, seat, a) {
  if (s.over) return '這局已經結束了';
  if (seat !== s.turn) return '還沒輪到你';
  const i = s.pos[seat], key = a?.k;
  s.hit = s.gua = null;
  if (key === 'roll' && s.phase === 'roll') {
    const dice = [1 + Math.floor(s.r() * 6), 1 + Math.floor(s.r() * 6)], path = [], from = i;
    s.again = dice[0] === dice[1];
    s.doubles += s.again ? 1 : 0;
    let txt;
    if (s.doubles === 3) { lockUp(s, seat, path); txt = `連三次同點，${s.mode === 'fate' ? '去閉關' : '進禁閉室'}`; } else { walk(s, seat, dice[0] + dice[1], path); txt = land(s, seat, path); }
    if (boardOf(s)[s.pos[seat]].type !== C && !s.out[seat]) note(s, seat, txt);
    if (s.out[seat]) s.hit = { k: 'broke', to: seat, by: s.hit?.by };
    event(s, seat, s.out[seat] || s.jail[seat] ? 'caught' : 'roll', txt, { dice, path, from, gua: s.gua });
    if (s.phase === 'roll') advance(s);
    return null;
  }
  if (s.phase === 'jail' && (key === 'bail' || key === 'rest')) {
    if (key === 'bail') {
      if (s.cash[seat] < BAIL) return '錢不夠付保釋金';
      s.cash[seat] -= BAIL;
      s.phase = 'roll';
    }
    s.jail[seat] = false;
    s.again = false;
    event(s, seat, 'pass', key === 'bail' ? `付 $${BAIL} 出來了` : '乖乖休息一次');
    note(s, seat, s.ev.txt);
    if (key === 'rest') advance(s);
    return null;
  }
  if ((s.phase === 'buy' || s.phase === 'up') && (key === 'yes' || key === 'no')) {
    if (key === 'yes') {
      const buy = s.phase === 'buy';
      s.cash[seat] -= buy ? price(i, s, seat) : upCost(i, s);
      if (buy) s.owner[i] = seat; else s.level[i]++;
      event(s, seat, 'action', buy ? `買下${shop(s, i)}！` : `${shop(s, i)}加蓋！`);
      note(s, seat, s.ev.txt);
    } else event(s, seat, 'pass', '先不要');
    advance(s);
    return null;
  }
  return '現在不能做這個動作';
}
export function view(s) {
  const { n, mode, charts, year0, twist, theme, shops, cash, pos, jail, out, pass, owner, level, turn, phase, round, rounds, log, over, ev } = s;
  return { n, mode, charts, year0, twist, theme, shops, cash, pos, jail, out, pass, owner, level, turn, phase, round, rounds, log, over, ev, again: s.again && s.doubles > 0, counts: cash.map((_, p) => owner.filter(o => o === p).length), hand: [] };
}
export function bot(s, seat) {
  const i = s.pos[seat], cash = s.cash[seat];
  if (s.phase === 'jail') return { k: cash > 500 && s.round < s.rounds - 2 ? 'bail' : 'rest' };
  if (s.phase === 'buy') return { k: cash - price(i, s, seat) >= 80 + secure() * 120 ? 'yes' : 'no' };
  if (s.phase === 'up') return { k: cash - upCost(i, s) >= 150 + secure() * 150 ? 'yes' : 'no' };
  return { k: 'roll' };
}
export const randomTwist = r => pick(TWISTS, r).id;
