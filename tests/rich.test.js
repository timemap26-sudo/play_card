import test from 'node:test';
import assert from 'node:assert/strict';
import * as rich from '../js/rich.js';
import { rng } from '../js/rng.js';

test('大富翁：電腦互打每種規則都能打完，錢和店面都合法', () => {
  let broke = 0, games = 0;
  for (const tw of rich.TWISTS) for (let n = 2; n <= 4; n++) for (let i = 0; i < 40; i++) {
    const s = rich.create(n, { twist: tw.id, r: rng(i * 31 + n) });
    let steps = 0;
    while (!s.over) {
      assert.ok(!s.out[s.turn], '破產的人不能再行動');
      assert.equal(rich.act(s, s.turn, rich.bot(s, s.turn)), null);
      assert.ok(s.cash.every(c => Number.isInteger(c) && c >= 0), String(s.cash));
      assert.ok(s.level.every((l, k) => l >= 0 && l <= 3 && (!l || s.owner[k] != null)));
      assert.ok(s.owner.every(o => o == null || !s.out[o]));
      assert.ok(++steps < 2000);
    }
    games++;
    if (s.out.some(Boolean)) broke++;
    assert.ok(!s.out[s.over.winner]);
    assert.equal(s.over.delta.reduce((a, b) => a + b, 0), 0);
  }
  console.log(`有人破產的比例 ${(broke / games * 100).toFixed(0)}%`);
});
test('大富翁：棋盤有 14 間店、7 組顏色', () => {
  const p = rich.BOARD.filter(b => b.type === 'prop');
  assert.equal(rich.BOARD.length, 24);
  assert.deepEqual([...Array(7).keys()].map(g => p.filter(b => b.group === g).length), Array(7).fill(2));
  rich.THEMES.forEach(t => assert.equal(new Set(t.shops).size, 14));
});
// 用固定骰子：r 依序給出指定的點數
const dice = (...d) => { const q = d.map(x => (x - 1) / 6 + 0.01); return () => (q.length ? q.shift() : 0); };
function setup(...d) { const s = rich.create(2, { r: rng(1) }); Object.assign(s, { turn: 0, first: 0, r: dice(...d) }); return s; }
test('大富翁：買店、收過路費、湊成一組加倍', () => {
  const s = setup(1, 2, 1, 2);
  rich.act(s, 0, { k: 'roll' });
  assert.equal(s.phase, 'buy');
  assert.ok(rich.act(s, 1, { k: 'yes' }));
  assert.ok(rich.act(s, 0, { k: 'roll' }), '要先決定買不買');
  rich.act(s, 0, { k: 'yes' });
  assert.equal(s.cash[0], 1100);
  s.owner[1] = 0;
  assert.equal(rich.rent(3, s), 60);
  rich.act(s, 1, { k: 'roll' });
  assert.deepEqual(s.cash, [1160, 1140]);
  assert.equal(s.turn, 0);
});
test('大富翁：同點再擲一次，連三次進禁閉室，出來要付錢或休息', () => {
  const s = setup(3, 3, 3, 3, 3, 3);
  rich.act(s, 0, { k: 'roll' });
  assert.equal(s.turn, 0);
  rich.act(s, 0, { k: 'roll' });
  rich.act(s, 0, { k: 'roll' });
  assert.deepEqual([s.pos[0], s.jail[0], s.turn], [rich.JAIL, true, 1]);
  s.turn = 0; s.phase = 'jail';
  assert.ok(rich.act(s, 0, { k: 'roll' }));
  rich.act(s, 0, { k: 'rest' });
  assert.deepEqual([s.jail[0], s.turn], [false, 1]);
});
test('大富翁：付不出來先變賣，賣光還不夠就破產出局', () => {
  let s = setup(1, 2);
  Object.assign(s.owner, { 3: 1, 23: 0 }); s.level[3] = 3; s.cash[0] = 200;
  rich.act(s, 0, { k: 'roll' });
  assert.deepEqual([s.owner[23], s.cash[0], s.out[0]], [null, 50, false]);
  s = setup(1, 2);
  s.owner[3] = 1; s.level[3] = 3; s.cash[0] = 100;
  rich.act(s, 0, { k: 'roll' });
  assert.equal(s.over.winner, 1);
  assert.equal(s.cash[1], 1300);
});
