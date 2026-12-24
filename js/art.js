// 全部的卡面都是程式畫的 SVG：同一個 seed 會得到同一組角色，不同局就換一批。
import { rng, pick, shuffle } from './rng.js';
import { CARD } from './uno.js';

const INK = '#3b2c35';
const S = `stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
const mir = s => `${s}<g transform="matrix(-1 0 0 1 100 0)">${s}</g>`;
const el = (x, y, rx, ry, f, extra = S) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" ${extra}/>`;
const p = (d, f, extra = S) => `<path d="${d}" fill="${f}" ${extra}/>`;
const line = (d, w = 3, c = INK) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const HEAD = f => el(50, 58, 35, 30, f);
const scallop = (cx, cy, r, n, b, f) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2;
  return el((cx + Math.cos(a) * r).toFixed(1), (cy + Math.sin(a) * r * 0.9).toFixed(1), b, b, f);
}).join('');
const nose = (f = INK) => p('M46 62 Q50 60 54 62 Q53 67 50 67 Q47 67 46 62Z', f, '');

// 每種動物：c 是可用毛色，back 畫在頭後面，face 畫在頭上，muzzle 為 false 代表自己有嘴巴
const PETS = {
  貓咪: { c: ['#f6b26b', '#cfd3dc', '#fff3e2', '#8d8796'], back: f => mir(p('M19 48 L21 13 L46 32Z', f) + p('M25 36 L27 23 L37 31Z', '#f7a8b8', '')), face: () => mir(line('M10 60 L20 62 M11 69 L20 68', 2.4)) + line('M50 30 V38 M42 32 V37 M58 32 V37') + nose('#e77f92') },
  兔兔: { c: ['#ffffff', '#f7d9df', '#e4d3c0', '#d9d4ee'], back: f => mir(el(35, 22, 9.5, 21, f, S + ' transform="rotate(-8 35 22)"') + el(35, 23, 4, 13, '#f7a8b8', 'transform="rotate(-8 35 23)"')), face: () => nose('#e77f92') },
  小熊: { c: ['#b98254', '#e3b27a', '#8c6248', '#f0d9b5'], back: f => mir(el(23, 34, 12, 12, f) + el(23, 34, 5.5, 5.5, '#f3cfa6', '')), face: () => el(50, 68, 13, 10, '#fdebd0', '') + nose() },
  熊貓: { c: ['#ffffff'], back: () => mir(el(22, 34, 12, 12, '#4a4150')), face: () => mir(el(35, 57, 9, 11, '#4a4150', 'transform="rotate(18 35 57)"')) + nose(), eye: '#fff' },
  狐狸: { c: ['#f08a4b', '#e9a15b', '#d9756a'], back: f => mir(p('M16 50 L15 10 L47 32Z', f) + p('M20 26 L15 10 L29 20Z', INK, '')), face: () => mir(p('M50 87 C30 88 18 76 16 62 C28 58 42 62 50 74Z', '#fff6ea', '')) + nose() },
  小豬: { c: ['#f9b4c0', '#f7c7b8', '#f19fb4'], back: f => mir(p('M22 42 Q14 24 20 20 Q34 20 42 32Z', f)), face: () => el(50, 65, 11, 8, '#ee8fa5') + mir(el(46, 65, 2, 3, INK, '')), mouth: 9 },
  青蛙: { c: ['#8ccf7e', '#a8d86b', '#6fc0a0'], back: f => mir(el(31, 34, 13, 13, f)), face: () => '', eyeY: 35, eyeX: 31, mouth: -4, wide: 1 },
  小雞: { c: ['#ffd95a', '#ffe58f', '#fff'], back: f => p('M50 30 Q38 22 42 12 Q48 14 50 20 Q53 10 60 14 Q60 24 50 30Z', f), face: () => p('M41 64 Q50 57 59 64 Q50 75 41 64Z', '#f59b3a'), muzzle: false },
  無尾熊: { c: ['#a9b4c2', '#bdb3c9'], back: f => mir(el(17, 42, 15, 15, f) + el(17, 43, 8, 8, '#f6d5dc', '')), face: () => el(50, 64, 7, 10, '#4a4150', ''), mouth: 7 },
  企鵝: { c: ['#4c5a78', '#5b6f8f', '#47424f'], back: f => p('M50 30 Q44 20 50 16 Q58 20 50 30Z', f), face: () => p('M50 44 C42 32 20 40 21 60 C22 78 38 85 50 85 C62 85 78 78 79 60 C80 40 58 32 50 44Z', '#fff', '') + p('M42 63 Q50 57 58 63 Q50 73 42 63Z', '#f59b3a'), muzzle: false },
  老鼠: { c: ['#c9c4cf', '#e8d5c4', '#b5bccb'], back: f => mir(el(20, 32, 17, 17, f) + el(20, 32, 10, 10, '#f7b9c4', '')), face: () => nose('#e77f92') + mir(line('M11 66 L21 66', 2.4)) },
  獅子: { c: ['#f8cf7a', '#f3c08b'], back: () => scallop(50, 55, 34, 13, 11, '#c9713b'), face: () => el(50, 68, 12, 9, '#fff1d6', '') + nose(), small: 1 },
  綿羊: { c: ['#f6dcc8', '#6b5a66', '#fbe9dc'], back: f => scallop(50, 52, 33, 12, 12, '#fff') + mir(el(13, 58, 10, 6, f, S + ' transform="rotate(-20 13 58)"')), face: () => scallop(50, 34, 13, 8, 7, '#fff').replaceAll('stroke-width="3"', 'stroke-width="2"') + el(50, 34, 15, 11, '#fff', '') + nose('#d98a95'), small: 1 },
  狗狗: { c: ['#fff0d9', '#e9b879', '#f7f3ee'], back: () => '', face: () => mir(p('M24 36 C6 34 4 60 12 72 C22 72 26 54 30 40Z', '#9b6a4a')) + el(50, 68, 13, 10, '#fff', '') + nose() },
  恐龍: { c: ['#7cc7a1', '#8fb8e8', '#c4a4e0'], back: () => p('M26 38 L24 20 L38 28 L42 10 L52 24 L62 11 L65 28 L79 22 L75 40Z', '#f6a04d'), face: () => mir(el(46, 64, 1.7, 1.7, INK, '')) + mir(el(24, 48, 3, 2.4, 'rgba(0,0,0,.13)', '')), wide: 1 },
  章魚: { c: ['#f0817a', '#e58fc0', '#a693e0'], back: f => [16, 33, 50, 67, 84].map(x => el(x, 85, 9, 9, f)).join(''), face: () => mir(el(30, 40, 4, 3, 'rgba(255,255,255,.5)', '')), small: 0, mouth: 0 },
  獨角獸: { c: ['#ffffff', '#fbe4f0'], back: f => mir(p('M22 44 L22 20 L40 32Z', f)) + p('M43 32 L50 2 L57 32Z', '#ffd46b') + line('M46 22 L55 18 M45 29 L57 25', 2), face: () => p('M50 28 C64 26 84 34 86 56 C78 50 74 46 70 40 C64 42 54 40 50 28Z', '#b9a2ea') + el(50, 69, 13, 8, '#f9cbd8', '') + mir(el(46, 68, 1.6, 2, INK, '')), mouth: 7 },
  刺蝟: { c: ['#fbe3c6', '#f5d3b0'], back: () => p('M12 76 L4 62 L14 58 L6 44 L19 42 L15 27 L30 30 L32 15 L44 24 L52 11 L60 24 L72 16 L72 30 L86 28 L82 42 L95 45 L87 58 L97 64 L88 76Z', '#8b6550'), face: () => nose(), small: 1 },
  小鹿: { c: ['#d79a63', '#c98a5a'], back: f => mir(line('M36 32 Q30 20 32 8 M32 20 Q24 18 20 10', 5) + el(14, 45, 12, 7, f, S + ' transform="rotate(20 14 45)"')), face: () => mir(el(34, 40, 2.5, 2.5, '#fff3dc', '')) + el(50, 40, 2.5, 2.5, '#fff3dc', '') + el(50, 68, 12, 9, '#fff3dc', '') + nose('#c9545b') },
  浣熊: { c: ['#a9a7b3', '#b8a99c'], back: f => mir(p('M18 46 L19 18 L42 32Z', f)), face: () => mir(p('M50 52 C40 44 22 48 18 62 C26 72 42 70 50 60Z', '#4f4757', '')) + nose(), eye: '#fff' },
};
export const PET_NAMES = Object.keys(PETS);

function eyes(kind, pet) {
  const y = pet.eyeY || 57, x = pet.eyeX || 35, c = pet.eye || INK;
  const dot = el(x, y, 4.2, 5, c, '') + el(x + 1.4, y - 2, 1.5, 1.7, c === INK ? '#fff' : INK, '');
  const arc = line(`M${x - 5} ${y + 2} Q${x} ${y - 6} ${x + 5} ${y + 2}`, 3.2, c);
  const both = s => mir(s);
  switch (kind) {
    case 'happy': return both(arc);
    case 'sleep': return both(line(`M${x - 5} ${y - 1} Q${x} ${y + 5} ${x + 5} ${y - 1}`, 3.2, c));
    case 'wink': return dot + `<g transform="matrix(-1 0 0 1 100 0)">${arc}</g>`;
    case 'big': return both(el(x, y, 5.6, 6.6, c, '') + el(x + 1.8, y - 2.4, 2.1, 2.3, c === INK ? '#fff' : INK, '') + el(x - 2, y + 2.6, 1.1, 1.1, c === INK ? '#fff' : INK, ''));
    default: return both(dot);
  }
}
function mouth(kind, dy, wide) {
  const y = 68 + dy, w = wide ? 13 : 6;
  if (wide || kind === 'smile') return line(`M${50 - w} ${y} Q50 ${y + 8} ${50 + w} ${y}`);
  if (kind === 'open') return p(`M43 ${y} Q50 ${y - 1} 57 ${y} Q56 ${y + 10} 50 ${y + 10} Q44 ${y + 10} 43 ${y}Z`, '#d9536a');
  if (kind === 'o') return el(50, y + 4, 3, 3.6, '#d9536a');
  return line(`M42 ${y + 1} Q46 ${y + 6} 50 ${y} Q54 ${y + 6} 58 ${y + 1}`);
}
const WEAR = {
  bow: c => `<g transform="translate(70 34) rotate(18)">${p('M0 0 L-13 -8 Q-16 0 -13 8Z', c) + p('M0 0 L13 -8 Q16 0 13 8Z', c) + el(0, 0, 4, 4, c)}</g>`,
  flower: c => `<g transform="translate(72 36)">${[0, 72, 144, 216, 288].map(a => `<ellipse cx="0" cy="-7" rx="5" ry="6" fill="${c}" stroke="${INK}" stroke-width="2" transform="rotate(${a})"/>`).join('') + el(0, 0, 4, 4, '#ffe07a', `stroke="${INK}" stroke-width="2"`)}</g>`,
  party: c => `<g transform="translate(50 32) rotate(-8)">${p('M-14 0 L0 -29 L14 0 Q0 6 -14 0Z', c) + line('M-9 -9 L7 -14 M-4 -20 L11 -5', 3, '#fff') + el(0, -29, 5, 5, '#fff')}</g>`,
  crown: () => p('M31 34 L28 12 L40 22 L50 7 L60 22 L72 12 L69 34 Q50 39 31 34Z', '#ffd046') + el(50, 27, 3.5, 3.5, '#ef5d6c', ''),
  glasses: () => mir(`<circle cx="35" cy="57" r="11" fill="rgba(255,255,255,.35)" ${S}/>`) + line('M46 56 Q50 53 54 56'),
  sprout: () => line('M50 30 Q50 22 50 17') + p('M50 18 Q36 20 33 8 Q48 5 50 18Z', '#7cc36a') + p('M50 18 Q64 18 67 6 Q52 4 50 18Z', '#9ad67f'),
  phones: c => line('M15 56 C12 14 88 14 85 56', 6, c) + mir(`<rect x="7" y="48" width="13" height="22" rx="6" fill="${c}" ${S}/>`),
  berry: () => `<g transform="translate(50 26)">${p('M-13 -4 Q-14 -14 0 -14 Q14 -14 13 -4 Q9 9 0 10 Q-9 9 -13 -4Z', '#f0596b') + p('M-10 -12 L0 -20 L10 -12 L3 -9 L0 -5 L-3 -9Z', '#7cc36a', `stroke="${INK}" stroke-width="2"`) + el(-5, 1, 1.2, 1.8, '#ffe9a8', '') + el(4, 3, 1.2, 1.8, '#ffe9a8', '') + el(7, -4, 1.2, 1.8, '#ffe9a8', '')}</g>`,
  scarf: c => p('M22 80 Q50 98 78 80 L80 88 Q50 107 20 88Z', c),
};
const ACC = ['#ef6f7f', '#5aa9e6', '#8f7ae0', '#ff9f45', '#3fb8a0'];

export function makePet(r, name = pick(PET_NAMES, r), wear) {
  return {
    name, color: pick(PETS[name].c, r), eye: pick(['dot', 'dot', 'big', 'happy', 'wink', 'sleep'], r),
    mouth: pick(['w', 'w', 'smile', 'open', 'o'], r), wear: wear || pick(['', ...Object.keys(WEAR).filter(k => k !== 'crown')], r), acc: pick(ACC, r),
  };
}
export function drawPet(a, over = {}) {
  const pet = PETS[a.name], k = { ...a, ...over };
  const mz = pet.muzzle === false ? '' : mouth(k.mouth, pet.mouth || 0, pet.wide);
  // 眼鏡會蓋住位置特別的眼睛，青蛙就改戴蝴蝶結
  const wear = k.wear === 'glasses' && (pet.eyeY || pet.eye) ? 'bow' : k.wear;
  const head = pet.small ? el(50, 60, 29, 25, k.color) : HEAD(k.color);
  const cheeks = mir(el(pet.small ? 28 : 24, 67, 4.8, 3.2, '#f58a98', 'opacity=".55"'));
  return pet.back(k.color) + head + pet.face(k.color) + cheeks + eyes(k.eye, pet) + mz + (wear ? WEAR[wear](k.acc) : '');
}

export const SCENES = [
  { name: '草莓牧場', table: '#bd4257', deep: '#9c3548', back: '#f4a3ac', dot: '#fff0ee' },
  { name: '抹茶森林', table: '#417a4d', deep: '#336343', back: '#a9cf97', dot: '#f7f6da' },
  { name: '海邊午後', table: '#26789a', deep: '#1f6180', back: '#8fd0dd', dot: '#fff6d6' },
  { name: '星空露營', table: '#3f4a86', deep: '#2b3362', back: '#8d97d6', dot: '#ffe38a' },
  { name: '蜜柑黃昏', table: '#b35c1e', deep: '#874213', back: '#f7bd7c', dot: '#fff3dc' },
  { name: '薄荷雪地', table: '#237a6d', deep: '#16574d', back: '#9adccb', dot: '#ffffff' },
  { name: '葡萄月夜', table: '#75508f', deep: '#543669', back: '#c3a0d8', dot: '#fbe9ff' },
];

// 一局一套卡：場景、13 種角色、卡背主角
export function makeDeck(seed) {
  const r = rng(seed), names = shuffle(PET_NAMES, r), scene = pick(SCENES, r);
  const honor = { 8: 'phones', 9: 'flower', 10: 'party', 11: 'bow', 12: 'crown' };
  const cast = names.slice(0, 13).map((n, i) => makePet(r, n, honor[i]));
  const memo = {};
  return { seed, scene, cast, extra: names.slice(13).map(n => makePet(r, n)), pattern: Math.floor(r() * 4), memo };
}
const once = (d, key, f) => (d.memo[key] ||= f());

const SUIT = [
  'M10 1a4.6 4.6 0 0 0-4 6.9A4.6 4.6 0 1 0 9 15.2L7.4 19h5.2L11 15.2a4.6 4.6 0 1 0 3-7.3A4.6 4.6 0 0 0 10 1Z',
  'M10 .5 18 10l-8 9.5L2 10Z',
  'M10 18.5C2 12.5.8 9 .8 6.2A4.8 4.8 0 0 1 10 4.4a4.8 4.8 0 0 1 9.2 1.8c0 2.8-1.2 6.3-9.2 12.3Z',
  'M10 .8C3.5 6.5 1.2 9 1.2 12a4.4 4.4 0 0 0 7.6 3L7.3 19.2h5.4L11.2 15a4.4 4.4 0 0 0 7.6-3c0-3-2.3-5.5-8.8-11.2Z',
];
export const SUIT_COLOR = ['#2e8b62', '#e27a1c', '#e0455e', '#37406f'];
const TINT = ['#e3f3e6', '#ffeeda', '#ffe4e6', '#e6e8f7'];
export const suitIcon = s => `<svg class="suit" viewBox="0 0 20 20" aria-hidden="true"><path d="${SUIT[s]}" fill="${SUIT_COLOR[s]}"/></svg>`;
const svg = (inner, cls = '') => `<svg class="face ${cls}" viewBox="0 0 100 144" aria-hidden="true">${inner}</svg>`;
const txt = (x, y, size, t, f, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${f}" text-anchor="middle" ${extra}>${t}</text>`;
const RANK = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];

export function big2Face(d, id) {
  if (id === 52) return ghostFace(d);
  return once(d, 'b' + id, () => {
    const r = id >> 2, s = id & 3, col = SUIT_COLOR[s];
    const corner = txt(15, 27, RANK[r] === '10' ? 23 : 27, RANK[r], col, RANK[r] === '10' ? 'letter-spacing="-2"' : '') + `<g transform="translate(6.5 33) scale(.85)"><path d="${SUIT[s]}" fill="${col}"/></g>`;
    return svg(`<rect width="100" height="144" rx="11" fill="#fffdfa"/><rect x="4" y="50" width="92" height="90" rx="9" fill="${TINT[s]}"/>
      ${corner}<g transform="translate(63 11) scale(1.45)" opacity=".9"><path d="${SUIT[s]}" fill="${col}"/></g>
      <g transform="translate(2 43) scale(.96)">${drawPet(d.cast[r])}</g>`);
  });
}
export const UNO_COLOR = ['#e5484f', '#f2b01e', '#3f9f62', '#3a83d3', '#3b3440'];
const MARK = ['M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z', 'M10 2 19 18H1Z', 'M3 3h14v14H3Z', 'M10 1 19 10 10 19 1 10Z'];
const LABEL = { skip: '⊘', rev: '⇄', '+2': '+2', wild: '', '+4': '+4' };
const pie = (cx, cy, rx, ry) => [[0, -1, 1, 0, 0], [1, 0, 0, 1, 1], [0, 1, -1, 0, 2], [-1, 0, 0, -1, 3]]
  .map(([a, b, c, e, i]) => `<path d="M${cx} ${cy} L${cx + a * rx} ${cy + b * ry} A${rx} ${ry} 0 0 1 ${cx + c * rx} ${cy + e * ry}Z" fill="${UNO_COLOR[i]}"/>`).join('');
const symbol = (v, x, y, k, f) => {
  const g = s => `<g transform="translate(${x} ${y}) scale(${k})">${s}</g>`;
  if (v === 'skip') return g(`<circle r="9" fill="none" stroke="${f}" stroke-width="4"/><path d="M-6 6 L6 -6" stroke="${f}" stroke-width="4"/>`);
  if (v === 'rev') return g(`<path d="M-9 -4 H3 V-9 L11 -2 H-9Z M9 4 H-3 V9 L-11 2 H9Z" fill="${f}"/>`);
  if (v === 'wild') return g(pie(0, 0, 10, 10));
  return txt(x, y + (v.length > 1 ? 7 : 9) * k, (v.length > 1 ? 19 : 27) * k, v, f);
};
export function unoFace(d, id) {
  return once(d, 'u' + id, () => {
    const { c, v } = CARD[id], base = UNO_COLOR[c], num = v.length === 1;
    const i = num ? +v : { skip: 10, rev: 11, '+2': 12, wild: 0, '+4': 1 }[v];
    const pet = c === 4 ? d.extra[i] : d.cast[i];
    const over = v === 'skip' ? { eye: 'sleep' } : v === '+4' ? { eye: 'big', mouth: 'open' } : {};
    return svg(`<rect width="100" height="144" rx="11" fill="#fffdfa"/><rect x="5" y="5" width="90" height="134" rx="8" fill="${base}"/>
      <g transform="rotate(-16 50 80)">${c === 4 ? pie(50, 80, 41, 49) + '<ellipse cx="50" cy="80" rx="33" ry="40" fill="#fffdfa"/>' : '<ellipse cx="50" cy="80" rx="43" ry="51" fill="#fffdfa"/>'}</g>
      <g transform="translate(6 34) scale(.88)">${drawPet(pet, over)}</g>
      ${symbol(v, 21, 22, 1, '#fff')}
      ${c < 4 ? `<g transform="translate(76 12) scale(.75)" opacity=".9"><path d="${MARK[c]}" fill="#fff"/></g>` : ''}
      <circle cx="78" cy="120" r="15" fill="${base}" stroke="#fffdfa" stroke-width="4"/>${symbol(v, 78, 120, 0.76, '#fff')}`);
  });
}
export function backFace(d) {
  return once(d, 'back', () => {
    const { back, deep, dot } = d.scene, spots = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 6; x++) {
      const px = 14 + x * 14.4, py = 16 + y * 16;
      spots.push([
        `<circle cx="${px}" cy="${py}" r="2.6"/>`, `<path d="M${px - 4} ${py} h8 M${px} ${py - 4} v8" stroke="${dot}" stroke-width="2.4"/>`,
        `<path d="M${px} ${py - 4} l4 4 l-4 4 l-4 -4Z"/>`, `<path d="M${px - 5} ${py + 2} q5 -7 10 0" fill="none" stroke="${dot}" stroke-width="2.4"/>`][d.pattern]);
    }
    return svg(`<rect width="100" height="144" rx="11" fill="#fffdfa"/><rect x="5" y="5" width="90" height="134" rx="8" fill="${back}"/><g fill="${dot}" opacity=".75">${spots.join('')}</g>
      <circle cx="50" cy="72" r="30" fill="#fffdfa" stroke="${deep}" stroke-width="3"/><g transform="translate(25 45) scale(.5)">${drawPet(d.cast[12])}</g>`);
  });
}
export function avatar(seed) {
  const r = rng(seed), a = makePet(r), bg = pick(['#ffd9d2', '#d6ecd2', '#cfe8f2', '#dcdcf6', '#ffe6b8', '#efd8f2'], r);
  return `<svg class="av" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="50" fill="${bg}"/><g transform="translate(12 13) scale(.76)">${drawPet(a)}</g></svg>`;
}

// ---- 大富翁 ----
export const GROUP_COLOR = ['#a8744f', '#4fa9c9', '#dd74a8', '#ee8c35', '#dd4650', '#e9ab1c', '#3f9f62'];
export const EL_COLOR = ['#37874f', '#d2404b', '#a3722b', '#707a8c', '#2766a8']; // 木火土金水
export const groupColor = b => (b.el != null ? EL_COLOR : GROUP_COLOR)[b.group];
export const SEAT_COLOR = ['#3b6fd8', '#d93a55', '#23875c', '#8c56c9', '#b8650f', '#0f8296'];
const TILE = {
  start: p('M16 50 H62 V28 L90 54 L62 80 V60 H16Z', '#6fc58a'),
  chance: `<circle cx="50" cy="52" r="34" fill="#ffd46b" ${S}/>` + line('M38 42 Q40 29 51 30 Q64 32 61 45 Q58 53 50 56 V62 M50 74 V75', 8),
  jail: `<rect x="17" y="20" width="66" height="64" rx="8" fill="#c9ced9" ${S}/>` + line('M33 22 V82 M50 22 V82 M67 22 V82', 6),
  gojail: el(50, 62, 32, 22, '#c9ced9') + line('M50 40 V18 M30 42 L20 24 M70 42 L80 24', 6, '#d93a55') + line('M36 62 H64 M56 54 L64 62 L56 70', 5),
  tax: `<circle cx="50" cy="52" r="34" fill="#f5b93d" ${S}/>` + line('M62 40 Q58 33 49 34 Q38 36 40 44 Q42 51 51 52 Q62 54 61 62 Q59 70 49 70 Q40 70 37 63 M50 27 V77', 5),
  park: `<rect x="44" y="56" width="12" height="32" fill="#a8744f" ${S}/>` + el(50, 40, 30, 27, '#7cc36a') + el(40, 34, 6, 4, 'rgba(255,255,255,.45)', ''),
  gift: `<rect x="20" y="42" width="60" height="44" rx="5" fill="#ef6f7f" ${S}/><rect x="14" y="30" width="72" height="17" rx="5" fill="#f58a98" ${S}/><path d="M44 30 h12 v56 h-12Z" fill="#ffe07a" ${S}/>` + p('M50 30 Q26 30 30 15 Q42 8 50 30 Q58 8 70 15 Q74 30 50 30Z', '#ffe07a'),
};
const TRIGRAM = line('M24 30 H76 M24 50 H43 M57 50 H76 M24 70 H76', 9);
const TILE_F = {
  start: `<circle cx="50" cy="52" r="35" fill="#fff" ${S}/><path d="M50 17 a35 35 0 0 1 0 70 a17.5 17.5 0 0 1 0 -35 a17.5 17.5 0 0 0 0 -35Z" fill="${INK}"/><circle cx="50" cy="34.5" r="5" fill="${INK}"/><circle cx="50" cy="69.5" r="5" fill="#fff"/>`,
  chance: `<circle cx="50" cy="52" r="37" fill="#ffd46b" ${S}/>` + TRIGRAM,
  tax: line('M50 8 V20', 4) + el(50, 50, 30, 27, '#e5484f') + line('M36 28 Q28 50 36 72 M64 28 Q72 50 64 72', 3, '#ffd46b') + `<rect x="36" y="18" width="28" height="9" rx="3" fill="#ffd046" ${S}/><rect x="36" y="73" width="28" height="9" rx="3" fill="#ffd046" ${S}/>` + line('M44 84 V95 M56 84 V95', 4, '#e5484f'),
  park: p('M50 18 C34 18 32 38 42 45 C22 52 20 88 50 88 C80 88 78 52 58 45 C68 38 66 18 50 18Z', '#f0a63c') + line('M41 45 Q50 50 59 45', 5, '#d2404b') + line('M50 18 Q50 10 58 8', 4),
};
const keeper = (d, no) => drawPet([...d.cast, ...d.extra][no]);
export const tileArt = (d, b, fate) => `<svg viewBox="0 0 100 100" aria-hidden="true">${b.type === 'prop' ? keeper(d, b.no) : (fate && TILE_F[b.type]) || TILE[b.type]}</svg>`;
export function deedFace(d, b, name) {
  return once(d, `d${b.no}${name}`, () => svg(`<rect width="100" height="144" rx="11" fill="#fffdfa"/><path d="M5 34 V13 a8 8 0 0 1 8-8 H87 a8 8 0 0 1 8 8 V34Z" fill="${groupColor(b)}"/>
    ${txt(50, 26, 18, name, '#fff')}<g transform="translate(4 30) scale(.92)">${keeper(d, b.no)}</g>${txt(50, 133, 20, '$' + b.price, INK)}`));
}
export function die(n) {
  const at = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }[n];
  return `<svg class="die" viewBox="0 0 60 60" role="img" aria-label="${n} 點"><rect x="3" y="3" width="54" height="54" rx="14" fill="#fffdfa" ${S}/>${at.map(i => `<circle cx="${16 + (i % 3) * 14}" cy="${16 + Math.floor(i / 3) * 14}" r="${n === 1 ? 8 : 5}" fill="${n === 1 ? '#d93a55' : INK}"/>`).join('')}</svg>`;
}
// 六爻由下往上畫，動爻用紅色
export const guaSvg = (lines, moving) => `<svg viewBox="0 0 60 66" aria-hidden="true">${[...lines].map((l, i) => { const y = 57 - i * 10.5, c = moving.includes(i) ? '#d93a55' : INK; return l === '1' ? `<rect x="4" y="${y}" width="52" height="6.5" rx="2" fill="${c}"/>` : `<rect x="4" y="${y}" width="22" height="6.5" rx="2" fill="${c}"/><rect x="34" y="${y}" width="22" height="6.5" rx="2" fill="${c}"/>`; }).join('')}</svg>`;

// ---- 小遊戲 ----
const GHOST = p('M18 92 V48 C18 14 82 14 82 48 V92 Q74 82 66 92 Q58 100 50 92 Q42 82 34 92 Q26 100 18 92Z', '#fff') + mir(el(37, 48, 6, 8, INK, '') + el(39, 45, 2, 2.6, '#fff', '')) + el(50, 64, 7, 8, '#d9536a') + p('M46 66 Q50 82 55 67Z', '#f58a98') + mir(el(27, 60, 5, 3.4, '#f58a98', 'opacity=".6"')) + mir(p('M20 60 Q6 52 8 42 Q18 44 24 52Z', '#fff'));
function ghostFace(d) {
  return once(d, 'ghost', () => svg(`<rect width="100" height="144" rx="11" fill="#fffdfa"/><rect x="4" y="4" width="92" height="136" rx="9" fill="#6b5a9a"/>${txt(17, 30, 24, '鬼', '#fff')}<g transform="translate(2 38) scale(.96)">${GHOST}</g>`));
}
export const petArt = (d, i) => `<svg viewBox="0 -4 100 104" aria-hidden="true">${keeper(d, i)}</svg>`;
export function gameIcon(d, g) {
  const box = s => `<svg viewBox="0 0 100 100" aria-hidden="true">${s}</svg>`;
  const mini = (s, x, r) => `<g transform="translate(${x} 8) rotate(${r} 25 36) scale(.58)">${s.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`;
  switch (g) {
    case 'big2': return box(mini(big2Face(d, 46), 6, -10) + mini(big2Face(d, 51), 36, 8));
    case 'uno': return box(mini(unoFace(d, 7), 6, -10) + mini(unoFace(d, 104), 36, 8));
    case 'rich': return box(p('M12 50 L50 16 L88 50 V88 H12Z', '#ffd46b') + p('M6 52 L50 12 L94 52', 'none') + `<rect x="40" y="60" width="20" height="28" rx="3" fill="#c9713b" ${S}/><circle cx="26" cy="62" r="7" fill="#fff" ${S}/><circle cx="74" cy="62" r="7" fill="#fff" ${S}/>`);
    case 'fate': return box(TILE_F.start);
    case 'nine': return box(`<circle cx="50" cy="50" r="42" fill="#e5484f" ${S}/>` + txt(50, 67, 48, '99', '#fff', 'font-weight="900"'));
    case 'ghost': return box(GHOST);
    case 'memory': return box(`<rect x="6" y="22" width="42" height="56" rx="8" fill="#8fd0dd" ${S}/><rect x="52" y="22" width="42" height="56" rx="8" fill="#fff" ${S}/>` + txt(27, 62, 34, '?', '#fff', 'font-weight="900"') + `<g transform="translate(54 31) scale(.38)">${drawPet(d.cast[2])}</g>`);
    default: return box(`<g transform="translate(4 26) rotate(-10 30 30)">${die(5).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g><g transform="translate(40 14) rotate(12 30 30) scale(.95)">${die(1).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`);
  }
}
