import test from 'node:test';
import assert from 'node:assert/strict';
import * as rich from '../js/rich.js';
import * as fate from '../js/fate.js';
import * as yi from '../js/yijing.js';
import { banter } from '../js/banter.js';
import { rng } from '../js/rng.js';

test('大富翁：電腦互打每種規則都能打完，錢和店面都合法', () => {
  let broke = 0, games = 0;
  for (const g of [rich, fate]) for (const tw of g.TWISTS) for (let n = 2; n <= 4; n++) for (let i = 0; i < 40; i++) {
    const s = g.create(n, { twist: tw.id, r: rng(i * 31 + n) });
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
  const p = rich.BOARDS.rich.filter(b => b.type === 'prop');
  assert.equal(rich.BOARDS.rich.length, 24);
  assert.equal(rich.BOARDS.fate.length, 24);
  assert.equal(rich.BOARDS.fate.filter(b => b.type === 'prop').length, 15);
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

test('易經：64 卦不重複，卦象正確', () => {
  assert.equal(yi.HEX.length, 64);
  assert.equal(new Set(yi.HEX.map(h => h.lines)).size, 64);
  assert.equal(new Set(yi.HEX.map(h => h.name)).size, 64);
  const at = (no, full, lines) => assert.deepEqual([yi.HEX[no - 1].full, yi.HEX[no - 1].lines], [full, lines]);
  at(1, '乾為天', '111111'); at(3, '水雷屯', '100010'); at(11, '地天泰', '111000'); at(12, '天地否', '000111'); at(63, '水火既濟', '101010'); at(64, '火水未濟', '010101');
  // 文王卦序：每兩卦一組，互為上下顛倒，或（顛倒不變時）陰陽全反
  for (let i = 0; i < 64; i += 2) {
    const a = yi.HEX[i].lines, b = yi.HEX[i + 1].lines, rev = [...a].reverse().join('');
    assert.equal(b, rev !== a ? rev : [...a].map(x => 1 - x).join(''), yi.HEX[i].name);
  }
});
test('易經：動爻與變卦一致，動四爻以上看變卦', () => {
  const r = rng(9);
  for (let i = 0; i < 2000; i++) {
    const g = yi.cast(r), a = yi.HEX[g.from].lines, b = yi.HEX[g.to].lines;
    assert.deepEqual([...a].flatMap((x, k) => (x !== b[k] ? [k] : [])), g.moving);
    assert.equal(g.use, g.moving.length >= 4 ? g.to : g.from);
  }
});
test('八字：干支陰陽相配，月柱時柱照五虎遁、五鼠遁', () => {
  const r = rng(4);
  for (let i = 0; i < 1000; i++) {
    const c = yi.chart(r), [y, m, d, h] = c.pillars;
    c.pillars.forEach(([s, b]) => assert.equal(s % 2, b % 2));
    assert.equal(c.count.reduce((a, b) => a + b), 8);
    assert.equal(c.count[c.like], Math.min(...c.count));
    if (m[1] === 2) assert.equal(yi.STEMS[m[0]], '丙戊庚壬甲'[y[0] % 5]);
    if (h[1] === 0) assert.equal(yi.STEMS[h[0]], '甲丙戊庚壬'[d[0] % 5]);
  }
});
test('命理版：喜用八折，相生減半、相剋與當令加成', () => {
  const s = fate.create(2, { r: rng(2) }), i = rich.BOARDS.fate.findIndex(b => b.el === 0);
  s.charts[0].like = 0; s.charts[1].like = 1;
  assert.deepEqual([rich.price(i, s, 0), rich.price(i, s, 1)], [96, 120]);
  s.year0 = 2; s.round = 1; // 丙年，火當令
  const fee = day => { s.charts[0].day = day; return rich.rent(i, s, 0); };
  assert.deepEqual([fee(0), fee(1), fee(2)], [40, 20, 50]); // 木店：同、木生火、木剋土
  s.year0 = 0;
  assert.equal(fee(0), 50);
});
test('嗆聲：只有電腦會自動講話，生日時大家都祝賀', () => {
  const seats = ['阿明', '麻糬', '布丁'].map((name, i) => ({ name, kind: i ? 'bot' : 'human' })), auto = s => s.kind === 'bot';
  for (let i = 0; i < 300; i++) for (const k of ['rent', 'draw', 'skip', 'bomb', 'jail', 'broke', 'last', 'win']) {
    for (const l of banter({ k, by: i % 3, to: (i + 1) % 3 }, seats, auto)) assert.ok(l.seat > 0 && !l.txt.includes('{') && !l.txt.includes('undefined'));
  }
  assert.deepEqual(banter({ k: 'birthday', to: 0 }, seats, auto).map(l => l.seat), [1, 2]);
});
test('大富翁：只有擲到同點才會連續輪到同一個人，而且畫面拿得到原因', () => {
  for (let i = 0; i < 60; i++) {
    const s = rich.create(4, { r: rng(i + 900) });
    let last = null, run = 0;
    while (!s.over) {
      const seat = s.turn;
      if (s.phase === 'roll') {
        run = seat === last ? run + 1 : 1;
        // 旁邊的人都破產時才可能不是同點；先只看四個人都在場的時候
        if (!s.out.some(Boolean)) assert.equal(rich.view(s).again, run > 1);
        assert.ok(run <= 3 || s.out.some(Boolean));
        last = seat;
      }
      assert.equal(rich.act(s, seat, rich.bot(s, seat)), null);
    }
  }
});
