// 可重現的亂數（同一個 seed 會畫出同一副牌），以及用密碼學亂數做的洗牌。
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
export const secure = () => newSeed() / 4294967296;
export const pick = (arr, r) => arr[Math.floor(r() * arr.length)];
export function shuffle(arr, r = secure) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
