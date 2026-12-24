import test from 'node:test';
import assert from 'node:assert/strict';
import * as big2 from '../js/big2.js';
import * as nine from '../js/nine.js';
import * as ghost from '../js/ghost.js';
import * as memory from '../js/memory.js';
import * as liar from '../js/liar.js';
import * as rich from '../js/rich.js';
import { rng } from '../js/rng.js';

const C = str => str.split(' ').map(x => big2.RANKS.indexOf(x.slice(1)) * 4 + 'cdhs'.indexOf(x[0]));
for (const [name, g] of Object.entries({ 九九: nine, 抽鬼牌: ghost, 翻翻樂: memory, 吹牛骰子: liar })) {
  test(`${name}：電腦互打每種規則都能打完，分數總和為零`, () => {
    let sum = 0, games = 0;
    for (const tw of g.TWISTS) for (let n = g.MIN; n <= g.MAX; n++) for (let i = 0; i < 25; i++) {
      const s = g.create(n, { twist: tw.id, r: rng(i * 77 + n) });
      let steps = 0;
      while (!s.over) {
        assert.equal(g.act(s, s.turn, g.bot(s, s.turn)), null);
        assert.ok(++steps < 3000);
        for (let p = 0; p < n; p++) JSON.stringify(g.view(s, p));
      }
      sum += steps; games++;
      assert.equal(s.over.delta.reduce((a, b) => a + b, 0), 0);
      assert.equal(s.over.delta[s.over.winner], Math.max(...s.over.delta));
      assert.equal(s.over.note.length, n);
    }
    console.log(`${name} 平均 ${(sum / games).toFixed(0)} 步`);
  });
  test(`${name}：亂送動作不會壞掉`, () => {
    const s = g.create(3, { r: rng(8) }), before = JSON.stringify(g.view(s, 0));
    for (const a of [null, {}, { k: 'x' }, { k: 'play' }, { k: 'play', card: 999 }, { k: 'take', i: -1 }, { k: 'take', i: 1.5 }, { k: 'flip', i: 99 }, { k: 'bid', q: 0, f: 9 }, { k: 'bid', q: '3', f: 2 }, { k: 'open' }, { k: 'bust' }]) assert.ok(g.act(s, s.turn, a), JSON.stringify(a));
    assert.equal(JSON.stringify(g.view(s, 0)), before);
  });
}
test('隱藏資訊不外洩', () => {
  const m = memory.create(2, { r: rng(1) });
  assert.ok(memory.view(m).tiles.every(t => t === null));
  const l = liar.create(3, { r: rng(1) }), v = liar.view(l, 0);
  assert.deepEqual(v.dice, l.dice[0]); assert.equal(v.show, null);
  const g = ghost.create(4, { r: rng(2) }), by = g.turn, from = ghost.target(g);
  while (!g.got || g.got.pair) ghost.act(g, g.turn, { k: 'take', i: 0 });
  for (let p = 0; p < 4; p++) assert.equal(ghost.view(g, p).got != null, p === g.got.by || p === g.got.from);
  assert.ok(by !== from);
});
test('九九：功能牌', () => {
  const mk = (cards, total) => { const s = nine.create(3, { r: rng(1) }); Object.assign(s, { hands: [C(cards), C('c3 c6'), C('d3 d6')], turn: 0, total }); return s; };
  let s = mk('s2 h9', 95);
  assert.ok(nine.act(s, 0, { k: 'play', card: C('h9')[0] }));
  assert.equal(nine.act(s, 0, { k: 'play', card: C('s2')[0] }), null); assert.equal(s.total, 97);
  s = mk('sA c4 c5 c10 cJ cQ cK', 99);
  const p = (c, x = {}) => { s.turn = 0; s.dir = 1; return nine.act(s, 0, { k: 'play', card: C(c)[0], ...x }); };
  assert.ok(p('c10')); assert.equal(p('c10', { sign: -1 }), null); assert.equal(s.total, 89);
  assert.equal(p('c4'), null); assert.equal(s.turn, 2);
  assert.ok(p('c5', { to: 0 })); assert.equal(p('c5', { to: 2 }), null); assert.equal(s.turn, 2);
  assert.equal(p('cK'), null); assert.equal(s.total, 99);
  assert.equal(p('sA'), null); assert.equal(s.total, 0);
  s = mk('h9', 95); assert.equal(nine.act(s, 0, { k: 'bust' }), null); assert.ok(s.out[0]);
});
test('吹牛：抓對抓錯扣對人，1 可當萬用', () => {
  const mk = () => { const s = liar.create(2, { r: rng(1) }); Object.assign(s, { turn: 0, dice: [[1, 3, 3, 4, 5], [2, 2, 3, 6, 6]] }); return s; };
  let s = mk();
  liar.act(s, 0, { k: 'bid', q: 4, f: 3 }); assert.ok(liar.act(s, 1, { k: 'bid', q: 4, f: 2 }));
  liar.act(s, 1, { k: 'open' }); assert.deepEqual([s.show.count, s.lives], [4, [3, 2]]);
  s = mk(); liar.act(s, 0, { k: 'bid', q: 5, f: 3 }); liar.act(s, 1, { k: 'open' }); assert.deepEqual(s.lives, [2, 3]);
});
test('大老二：自動列出牌組', () => {
  const ctx = { so: [0, 1, 2, 3], twist: 'none', last: null, must: null }, g = big2.groups(C('c3 c4 c5 c6 c7 d8 h8 s8 cK dK hK sK d9'), ctx);
  const n = t => g.find(x => x.type === t)?.list.length || 0;
  assert.deepEqual(g.map(x => x.type), ['sflush', 'quad', 'full', 'straight', 'pair']);
  assert.deepEqual([n('sflush'), n('quad'), n('full'), n('straight'), n('pair')], [1, 1, 2, 2, 2]);
  const last = { combo: big2.classify(C('c9 d9'), ctx) }, h = big2.groups(C('c3 c4 c5 c6 c7 d8 h8 cK dK'), { ...ctx, last });
  assert.deepEqual(h.find(x => x.type === 'pair').list.map(i => i.ok), [true, false]);
  assert.ok(h.find(x => x.type === 'sflush').list[0].ok, '同花順可以壓對子');
});
test('大富翁：每個事件都附金額變化，每輪有總結', () => {
  const s = rich.create(3, { r: rng(5) });
  let recaps = 0;
  while (!s.over) {
    const a = [...s.cash];
    rich.act(s, s.turn, rich.bot(s, s.turn));
    assert.deepEqual(s.ev.delta, s.cash.map((c, i) => c - a[i]));
    if (s.ev.recap) recaps++;
  }
  assert.ok(recaps >= 10);
  assert.ok(JSON.stringify(rich.view(s)).length < 9000);
});
test('真人獲勝時，每個電腦對手都說恭喜', async () => {
  const { banter } = await import('../js/banter.js');
  const seats = ['阿明', '麻糬', '布丁'].map((name, i) => ({ name, kind: i ? 'bot' : 'human' })), out = banter({ k: 'congrats', to: 0 }, seats, s => s.kind === 'bot');
  assert.deepEqual(out.map(l => l.seat), [1, 2]);
  out.forEach(l => assert.ok(l.txt.includes('阿明') && !l.txt.includes('{')));
});
