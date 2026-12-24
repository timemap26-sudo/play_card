// 命理大富翁：大富翁引擎的命理設定（隨機八字、流年、易經卜卦）
import * as rich from './rich.js';
import { pick } from './rng.js';

export { act, view, bot, MIN, MAX } from './rich.js';
const keep = id => rich.TWISTS.find(t => t.id === id);
export const TWISTS = [
  { id: 'none', name: '經典局', desc: '命盤、流年、卜卦照常，看誰最會趨吉避凶。' },
  { id: 'clash', name: '沖太歲', desc: '流年沖到你的生肖時，那一輪過路費付兩倍。' },
  { id: 'luck', name: '鴻運當頭', desc: '卜到有錢領的卦，獎金加倍。' },
  ...['sale', 'toll', 'bonus', 'gift', 'flash', 'double'].map(keep),
];
export const create = (n, o) => rich.create(n, { ...o, mode: 'fate' });
export const randomTwist = r => pick(TWISTS, r).id;
