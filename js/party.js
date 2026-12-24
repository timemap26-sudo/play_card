// 幾款小遊戲共用的零件
export const event = (s, seat, kind, txt, more = {}) => { s.ev = { n: ++s.evn, seat, kind, txt, ...more }; };
export function nextAlive(s, from, dir = s.dir || 1) {
  let t = from;
  do t = (t + dir + s.n) % s.n; while (s.out[t] && t !== from);
  return t;
}
// 依名次給分：order 由最早出局排到冠軍，每差一名多扣 5 分，全部給冠軍
export function placeDelta(s) {
  const delta = Array(s.n).fill(0), note = Array(s.n).fill(''), m = s.twist === 'double' ? 2 : 1, last = s.order.length - 1;
  s.order.forEach((p, i) => { delta[p] = -(last - i) * 5 * m || 0; note[p] = i === last ? '撐到最後' : `第 ${last - i + 1} 名`; });
  const w = s.order[last];
  delta[w] = -delta.reduce((a, b) => a + b, 0) || 0;
  return { winner: w, delta, note };
}
