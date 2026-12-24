// 翻翻樂：24 張牌找 12 對動物，翻到一對得分再翻一次。
import { shuffle, secure, pick } from './rng.js';
import { event } from './party.js';

export const TWISTS = [
  { id: 'none', name: '經典局', desc: '翻到一對得 1 分，還能再翻一次。' },
  { id: 'gold', name: '黃金夥伴', desc: '有一對藏著黃金，翻到得 3 分。' },
  { id: 'combo', name: '連擊加分', desc: '連續翻到第二對起，每對多 1 分。' },
  { id: 'prank', name: '調皮搗蛋', desc: '翻錯時，會有兩張蓋著的牌偷偷換位置。' },
  { id: 'double', name: '加倍甜', desc: '這一局的輸贏分數全部加倍。' },
];
export const MIN = 2, MAX = 4, SIZE = 24;
export function create(n, { twist = 'none', r = secure } = {}) {
  return {
    n, twist, r, tiles: shuffle([...Array(SIZE).keys()].map(i => i >> 1), r), owner: Array(SIZE).fill(null), open: [], miss: false, pts: Array(n).fill(0), streak: 0,
    gold: twist === 'gold' ? Math.floor(r() * SIZE / 2) : null, mem: Array.from({ length: n }, () => new Set()), turn: Math.floor(r() * n), over: null, ev: null, evn: 0, hit: null,
  };
}
export function act(s, seat, a) {
  if (s.over) return '這局已經結束了';
  if (seat !== s.turn) return '還沒輪到你';
  const i = a?.i;
  if (a?.k !== 'flip' || !Number.isInteger(i) || i < 0 || i >= SIZE) return '請選一張牌';
  if (s.owner[i] != null) return '這張已經被拿走了';
  if (s.miss) { s.open = []; s.miss = false; }
  if (s.open.includes(i)) return '這張已經翻開了';
  s.hit = null;
  s.open.push(i);
  s.mem.forEach(m => { if (s.r() < 0.6) m.add(i); });
  if (s.open.length === 1) { event(s, seat, 'draw', '翻第一張'); return null; }
  const [x, y] = s.open;
  if (s.tiles[x] === s.tiles[y]) {
    const gain = (s.tiles[x] === s.gold ? 3 : 1) + (s.twist === 'combo' ? Math.min(s.streak, 1) : 0);
    s.streak++;
    s.pts[seat] += gain;
    s.owner[x] = s.owner[y] = seat;
    s.open = [];
    event(s, seat, 'action', `${s.tiles[x] === s.gold ? '找到黃金夥伴' : '配對成功'}，+${gain} 分${s.owner.includes(null) ? '，再翻一次' : ''}`, { hold: 700, pair: [x, y] });
    if (!s.owner.includes(null)) {
      const top = Math.max(...s.pts), w = s.pts.indexOf(top), m = s.twist === 'double' ? 2 : 1, delta = s.pts.map(p => -(top - p) * 2 * m || 0);
      delta[w] = 0;
      delta[w] = -delta.reduce((p, q) => p + q, 0) || 0;
      s.over = { winner: w, delta, note: s.pts.map(p => `${p} 分`) };
    }
    return null;
  }
  s.miss = true;
  s.streak = 0;
  let txt = '沒配對到';
  if (s.twist === 'prank') {
    const hid = shuffle(s.tiles.map((_, k) => k).filter(k => s.owner[k] == null && !s.open.includes(k)), s.r).slice(0, 2);
    if (hid.length === 2) { const [p, q] = hid; [s.tiles[p], s.tiles[q]] = [s.tiles[q], s.tiles[p]]; s.mem.forEach(m => { m.delete(p); m.delete(q); }); txt += '，有兩張偷偷換位置了'; }
  }
  event(s, seat, 'pass', txt, { hold: 1500 });
  s.turn = (seat + 1) % s.n;
  return null;
}
export const view = s => ({
  n: s.n, twist: s.twist, turn: s.turn, over: s.over, ev: s.ev, miss: s.miss, open: s.open, owner: s.owner, counts: s.pts, hand: [],
  tiles: s.tiles.map((t, i) => (s.owner[i] != null || s.open.includes(i) ? t : null)), gold: s.owner.some((o, i) => o != null && s.tiles[i] === s.gold) ? s.gold : null,
});
export function bot(s, seat) {
  const open = s.miss ? [] : s.open, free = s.tiles.map((_, i) => i).filter(i => s.owner[i] == null && !open.includes(i)), known = free.filter(i => s.mem[seat].has(i));
  if (open.length) {
    const mate = known.find(i => s.tiles[i] === s.tiles[open[0]]);
    const fresh = free.filter(i => !s.mem[seat].has(i));
    return { k: 'flip', i: mate ?? pick(fresh.length ? fresh : free, secure) };
  }
  const pair = known.find(i => known.some(j => j !== i && s.tiles[i] === s.tiles[j])), fresh = free.filter(i => !s.mem[seat].has(i));
  return { k: 'flip', i: pair ?? pick(fresh.length ? fresh : free, secure) };
}
export const randomTwist = r => pick(TWISTS, r).id;
