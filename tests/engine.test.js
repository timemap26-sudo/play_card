import test from 'node:test';
import assert from 'node:assert/strict';
import * as big2 from '../js/big2.js';
import * as uno from '../js/uno.js';
import { rng } from '../js/rng.js';

const so = [0, 1, 2, 3], ctx = { so, twist: 'none' };
const C = str => str.split(' ').map(x => big2.RANKS.indexOf(x.slice(1)) * 4 + 'cdhs'.indexOf(x[0]));
const k = s => big2.classify(C(s), ctx);

test('大老二牌型', () => {
  assert.equal(k('c3').type, 'single');
  assert.equal(k('c3 d3').type, 'pair');
  assert.equal(k('c3 d3 h3'), null);
  assert.equal(big2.classify(C('c3 d3 h3'), { so, twist: 'triple' }).type, 'triple');
  assert.equal(k('c3 d4 h5 s6 c7').type, 'straight');
  assert.equal(k('cJ dQ hK sA c2'), null);
  assert.equal(k('cQ dK hA s2 c3'), null);
  assert.equal(k('c3 c5 c7 c9 cJ'), null, '台灣規則沒有同花');
  assert.equal(k('c3 d3 h3 s4 c4').type, 'full');
  assert.equal(k('c3 d3 h3 s3 c4').type, 'quad');
  assert.equal(k('c3 c4 c5 c6 c7').type, 'sflush');
});
test('大老二比大小', () => {
  const gt = (a, b) => assert.ok(big2.beats(k(a), k(b)) && !big2.beats(k(b), k(a)), `${a} > ${b}`);
  gt('s3', 'h3'); gt('c2', 'sA'); gt('d2 s3 c4 d5 c6'.replace('d2 ', 'd2 '), 'c10 dJ hQ sK sA');
  gt('c3 d4 h5 s6 c7', 'sA s2 c3 d4 h5'); gt('c10 dJ hQ sK sA', 'c9 d10 hJ sQ sK');
  gt('c4 d4 h4 s3 c3', 'c3 d3 h3 s2 c2');
  gt('c3 d3 h3 s3 c4', 's2'); gt('c3 c4 c5 c6 c7', 'c2 d2 h2 s2 c4');
  assert.ok(!big2.beats(k('c4 d4 h4 s3 c3'), k('c3 d4 h5 s6 c7')), '葫蘆不能壓順子');
});
test('非法動作會被擋下', () => {
  const s = big2.create(4, { r: rng(1) }), t = s.turn;
  assert.ok(big2.act(s, (t + 1) % 4, { k: 'pass' }));
  assert.ok(big2.act(s, t, { k: 'pass' }));
  assert.ok(big2.act(s, t, { k: 'play', cards: [s.must, s.must] }));
  assert.ok(big2.act(s, t, { k: 'play', cards: 'x' }));
  assert.ok(big2.act(s, t, null));
  assert.equal(big2.act(s, t, { k: 'play', cards: [s.must] }), null);
});
for (const [name, g, max] of [['大老二', big2, 4], ['UNO', uno, 6]]) {
  test(`${name}：電腦互打每種規則都能打完，且牌數守恆`, () => {
    for (const tw of g.TWISTS) for (let n = 2; n <= max; n++) for (let i = 0; i < 12; i++) {
      const s = g.create(n, { twist: tw.id, r: rng(i * 100 + n) });
      const total = () => s.hands.flat().length + (s.deck ? s.deck.length + s.discard.length : 0);
      const t0 = total();
      let steps = 0;
      while (!s.over) {
        assert.equal(g.act(s, s.turn, g.bot(s, s.turn)), null);
        if (g === uno) { assert.equal(total(), 108); assert.equal(new Set([...s.hands.flat(), ...s.deck, ...s.discard]).size, 108); }
        assert.ok(++steps < 5000, `${tw.id} ${n} 沒有結束`);
      }
      if (g === big2) assert.ok(total() < t0);
      if (tw.id !== 'lucky') assert.equal(s.over.delta.reduce((a, b) => a + b, 0), 0);
    }
  });
  test(`${name}：視角不會洩漏別人的手牌`, () => {
    const s = g.create(3, { r: rng(5) }), v = JSON.parse(JSON.stringify(g.view(s, 0)));
    assert.deepEqual(v.hand, s.hands[0]);
    assert.equal(v.hands, null);
    assert.equal(typeof (v.deck ?? 0), 'number');
  });
}
const id = (c, v) => uno.CARD.findIndex(x => x.c === c && x.v === v);
function setup(n, twist, hands, top) {
  const s = uno.create(n, { twist, r: rng(3) });
  Object.assign(s, { hands, top, discard: [top], color: uno.CARD[top].c, turn: 0 });
  const used = new Set([...hands.flat(), top]);
  s.deck = uno.CARD.map((_, i) => i).filter(i => !used.has(i));
  return s;
}
test('UNO：忘記喊會被抓，喊了就安全', () => {
  const mk = () => setup(3, 'none', [[id(0, '1'), id(1, '2')], [id(2, '3'), id(2, '4')], [id(3, '5'), id(3, '6')]], id(0, '9'));
  let s = mk();
  uno.act(s, 0, { k: 'play', card: id(0, '1') });
  assert.equal(s.vuln, 0);
  assert.equal(uno.act(s, 2, { k: 'catch' }), null);
  assert.equal(s.hands[0].length, 3);
  s = mk();
  uno.act(s, 0, { k: 'uno' });
  uno.act(s, 0, { k: 'play', card: id(0, '1') });
  assert.ok(uno.act(s, 2, { k: 'catch' }));
});
test('UNO：兩人局迴轉等於跳過、疊加、換手牌', () => {
  let s = setup(2, 'none', [[id(0, 'rev'), 1, 2], [30, 31]], id(0, '9'));
  uno.act(s, 0, { k: 'play', card: id(0, 'rev') });
  assert.equal(s.turn, 0);
  s = setup(3, 'stack', [[id(0, '+2'), 1, 2], [id(1, '+2'), 31, 32], [50, 51]], id(0, '9'));
  uno.act(s, 0, { k: 'play', card: id(0, '+2') });
  assert.equal(uno.act(s, 1, { k: 'play', card: id(1, '+2') }), null);
  uno.act(s, 2, { k: 'draw' });
  assert.equal(s.hands[2].length, 6);
  assert.equal(s.turn, 0);
  s = setup(3, 'spin', [[id(0, '7'), 1, 2], [60, 61, 62], [50, 51]], id(0, '9'));
  uno.act(s, 0, { k: 'play', card: id(0, '7') });
  assert.deepEqual(s.hands[0], [60, 61, 62]);
  assert.deepEqual(s.hands[1], [1, 2]);
});
