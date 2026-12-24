import { Room, GAMES, EMOTES } from './room.js';
import * as big2 from './big2.js';
import * as uno from './uno.js';
import * as rich from './rich.js';
import * as yi from './yijing.js';
import * as voice from './voice.js';
import * as mic from './mic.js';
import * as net from './net.js';
import { makeDeck, big2Face, unoFace, backFace, avatar, suitIcon, UNO_COLOR, EL_COLOR, guaSvg, groupColor, SEAT_COLOR, tileArt, deedFace, die } from './art.js';
import { newSeed } from './rng.js';

const $ = (q, el = document) => el.querySelector(q);
const app = $('#app'), dlg = $('#dlg');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('mm-' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mm-' + k, JSON.stringify(v)); } catch { /* 無痕模式存不了就算了 */ } },
};
// 每個分頁一個 token，重新整理後可以坐回原位
const token = (() => {
  const mk = () => [...crypto.getRandomValues(new Uint32Array(4))].map(x => x.toString(36)).join('');
  try { return sessionStorage.token ||= mk(); } catch { return mk(); }
})();
const GAME_NAME = { big2: '大老二', uno: 'UNO', rich: '大富翁', fate: '命理大富翁' };
const isRich = () => G.game === 'rich' || G.game === 'fate', B = () => rich.BOARDS[G.game];
const me = { name: store.get('name', ''), av: store.get('av', newSeed()), token };
store.set('av', me.av);
let game = GAMES[store.get('game')] ? store.get('game') : 'big2', sound = store.get('sound', true), talk = store.get('talk', false);
voice.setVoice(talk);
let room = null, link = null, server = null, G = null, deck = null, sel = new Set(), hint = { key: '', i: 0 }, sortBy = 'rank', bubbles = {}, busy = false;

// ---------- 小工具 ----------
let ac;
function beep(notes, type = 'triangle', vol = 0.09) {
  if (!sound) return;
  try {
    ac ||= new AudioContext();
    notes.forEach(([f, at, len = 0.12]) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
    });
  } catch { /* 沒有音效也能玩 */ }
}
const SFX = {
  play: () => beep([[520, 0, 0.08], [700, 0.05, 0.1]]), pass: () => beep([[260, 0, 0.12]]), draw: () => beep([[380, 0, 0.07]]),
  turn: () => beep([[660, 0], [880, 0.1]]), bomb: () => beep([[180, 0, 0.2], [240, 0.08, 0.2], [620, 0.16, 0.25]], 'square', 0.05), action: () => beep([[440, 0], [560, 0.07], [740, 0.14]]),
  uno: () => beep([[700, 0], [700, 0.12], [1040, 0.24, 0.25]]), caught: () => beep([[400, 0], [300, 0.12], [200, 0.24, 0.2]]),
  birthday: () => beep([[392, 0, .2], [392, .25, .15], [440, .45, .35], [392, .85, .35], [523, 1.25, .35], [494, 1.65, .6], [392, 2.4, .2], [392, 2.65, .15], [440, 2.85, .35], [392, 3.25, .35], [587, 3.65, .35], [523, 4.05, .7]]),
  win: () => beep([[523, 0], [659, 0.12], [784, 0.24], [1046, 0.36, 0.4]]), lose: () => beep([[392, 0], [330, 0.16], [262, 0.32, 0.3]]),
};
function toast(m, bad) {
  const d = document.createElement('div');
  d.className = 'toast' + (bad ? ' bad' : '');
  d.textContent = m;
  $('#toasts').append(d);
  while ($('#toasts').children.length > 2) $('#toasts').firstChild.remove();
  setTimeout(() => d.remove(), 2800);
}
function openDlg(html, onClick) {
  dlg.innerHTML = html;
  dlg.onclick = e => { const b = e.target.closest('[data-v]'); if (b) { dlg.close(); onClick?.(b.dataset.v); } else if (e.target === dlg) dlg.close(); };
  if (!dlg.open) dlg.showModal();
}
function paint(d) {
  const { table, deep, back, dot } = d.scene, st = document.documentElement.style;
  Object.entries({ table, deep, back, dot }).forEach(([k, v]) => st.setProperty('--' + k, v));
  $('meta[name=theme-color]').content = table;
}
const BACK = '<svg class="ic" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
const icons = {
  sound: () => `<svg class="ic" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9Z"/>${sound ? '<path d="M17 9q2 3 0 6M19.5 6.5q4 5.5 0 11"/>' : '<path d="M17 9l5 6M22 9l-5 6"/>'}</svg>`,
  talk: () => `<svg class="ic" viewBox="0 0 24 24"><path d="M4 5h16v11h-9l-5 4v-4H4Z"/>${talk ? '<path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/>' : '<path d="M9 8l6 5M15 8l-6 5"/>'}</svg>`,
  help: '<svg class="ic" viewBox="0 0 24 24"><path d="M8.5 9a3.5 3.5 0 1 1 5 3.200c-1 .6-1.500 1.200-1.500 2.300M12 18.5v.2"/></svg>',
  mic: on => `<svg class="ic" viewBox="0 0 24 24"><path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM6 11a6 6 0 0 0 12 0M12 17v4"/>${on ? '' : '<path d="M4 4l16 16"/>'}</svg>`,
  die: '<svg class="ic" viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/></svg>',
};
const topBtns = () => `<button class="icon" data-a="help" aria-label="規則說明">${icons.help}</button><button class="icon" data-a="talk" aria-label="對手語音開關" aria-pressed="${talk}">${icons.talk()}</button><button class="icon" data-a="sound" aria-label="音效開關" aria-pressed="${sound}">${icons.sound()}</button>`;

// ---------- 首頁 ----------
let homeDeck;
function heroFan() {
  if (game === 'fate') return [1, 4, 7, 10, 13].map((no, i) => { const b = rich.BOARDS.fate.find(t => t.no === no); return `<div class="card" style="--i:${i - 2}">${deedFace(homeDeck, b, ['竹林', '燈籠鋪', '土地廟', '銅錢莊', '龍宮'][i])}</div>`; }).join('');
  if (game === 'rich') return [3, 7, 13, 11, 5].map((no, i) => { const b = rich.BOARDS.rich.find(t => t.no === no); return `<div class="card" style="--i:${i - 2}">${deedFace(homeDeck, b, rich.THEMES[homeDeck.seed % 4].shops[no])}</div>`; }).join('');
  const ids = game === 'big2' ? [8 * 4 + 1, 10 * 4 + 2, 12 * 4 + 3, 11 * 4, 9 * 4 + 1] : [uno.CARD.findIndex(c => c.c === 0 && c.v === '7'), uno.CARD.findIndex(c => c.c === 1 && c.v === 'skip'), 104, uno.CARD.findIndex(c => c.c === 2 && c.v === '3'), uno.CARD.findIndex(c => c.c === 3 && c.v === 'rev')];
  return ids.map((id, i) => `<div class="card" style="--i:${i - 2}">${game === 'big2' ? big2Face(homeDeck, id) : unoFace(homeDeck, id)}</div>`).join('');
}
function home() {
  room = link = server = G = null;
  homeDeck = makeDeck(newSeed());
  paint(homeDeck);
  const code = net.cleanCode(new URLSearchParams(location.search).get('room'));
  app.className = 'home';
  app.innerHTML = `
    <header class="bar"><span class="grow"></span>${topBtns()}</header>
    <section class="hero"><button class="fan" data-a="reroll" aria-label="換一副牌看看">${heroFan()}</button>
      <h1>毛毛牌桌</h1><p>每一局都是新的動物、新的場景、新的驚喜規則。</p></section>
    <section class="panel">
      <div class="who"><button class="avbtn" data-a="av" aria-label="換一個頭像">${avatar(me.av)}<span>${icons.die}</span></button>
        <label>你的名字<input id="name" maxlength="10" autocomplete="nickname" placeholder="輸入暱稱" value="${esc(me.name)}"></label></div>
      ${code ? `<button class="btn main" data-a="join">加入房間 ${code}</button><button class="btn text" data-a="clear">不加入，自己開局</button>` : `
      <div class="seg" role="group" aria-label="選擇遊戲">${Object.keys(GAMES).map(g => `<button data-a="game" data-v="${g}" aria-pressed="${g === game}">${GAME_NAME[g]}<small>${GAMES[g].MIN}–${GAMES[g].MAX} 人</small></button>`).join('')}</div>
      <div class="two"><button class="btn main" data-a="solo">和電腦玩</button><button class="btn" data-a="host">開房約朋友</button></div>
      <form class="join" id="joinf"><label for="code">朋友給你房號了？</label><div><input id="code" maxlength="5" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="5 碼房號"><button class="btn">加入</button></div></form>`}
    </section>`;
  const f = $('#joinf');
  if (f) f.onsubmit = e => { e.preventDefault(); joinRoom($('#code').value); };
  $('#name').oninput = e => { me.name = e.target.value; store.set('name', me.name); };
}
const ident = () => ({ ...me, name: me.name.trim() || '玩家' });
const emitTo = (seat, m) => (seat.conn ? seat.conn.open && seat.conn.send(m) : onMsg(m));
async function wait(label, job) {
  if (busy) return;
  busy = true;
  document.body.classList.add('busy');
  toast(label);
  try { await job(); } catch (e) { toast(e.message || '連線失敗', true); } finally { busy = false; document.body.classList.remove('busy'); }
}
function solo() { room = new Room({ me: ident(), game, emit: emitTo }); room.sync(); }
const hostRoom = () => wait('正在開房間…', async () => {
  const s = await net.host({ onHello: (c, m) => !!room && room.join(c, m), onMsg: (c, m) => room?.fromConn(c, m), onDrop: (c, bye) => room?.drop(c, bye) });
  server = s;
  mic.attach(s.peer);
  room = new Room({ code: s.code, hostId: s.peer.id, me: ident(), game, emit: emitTo });
  room.sync();
});
const joinRoom = raw => {
  const code = net.cleanCode(raw);
  if (code.length !== 5) return toast('房號是 5 個英文或數字', true);
  return wait('正在找房間…', async () => {
    link = await net.join(code, ident(), {
      onMsg,
      onPeer: mic.attach,
      onState: s => {
        document.body.classList.toggle('retry', s === 'retry');
        if (s === 'retry') toast('連線中斷，正在重新連線…', true);
        if (s === 'ok') { toast('連回來了'); if (mic.isOn()) link.send({ t: 'mic', on: true }); }
        if (s === 'lost') { toast('房間已經關閉', true); mic.close(); clearUrl(); home(); }
      },
    });
    history.replaceState(null, '', urlFor(code));
  });
};
function urlFor(code) { const u = new URL(location.href); if (code) u.searchParams.set('room', code); else u.searchParams.delete('room'); u.hash = ''; return u.href; }
const clearUrl = () => history.replaceState(null, '', urlFor(null));
function leave() {
  document.body.classList.remove('retry');
  voice.hush();
  mic.close();
  link?.close(); room?.destroy();
  if (server) { const s = server; setTimeout(() => s.close(), 300); }
  if (dlg.open) dlg.close();
  clearUrl();
  home();
}
const act = a => (room ? room.act(0, a) : link?.send({ t: 'act', a }));

// ---------- 收訊息 ----------
function onMsg(m) {
  if (m.ids) mic.update(m.ids);
  if (m.t === 'closed') { voice.hush(); mic.close(); link?.close(); clearUrl(); home(); toast('房主關閉了房間', true); } else if (m.t === 'toast') toast(m.m);
  else if (m.t === 'err') { toast(m.m, true); app.querySelector('.hand')?.animate([{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 160 }); }
  else if (m.t === 'emote') { if (G?.t === 'game') chat(m.seat, EMOTES[m.i]); }
  else if (m.t === 'say') { if (G?.t === 'game') chat(m.seat, m.txt); }
  else if (m.t === 'party') party(m.wait);
  else if (m.t === 'lobby') { G = m; lobby(); }
  else if (m.t === 'game') table(m);
}

// ---------- 麥克風 ----------
const micLabel = () => `${icons.mic(mic.isOn())}<span>${mic.isOn() ? '麥克風開著' : '開麥克風'}</span>`;
function micTag(i) {
  if (!G.seats[i].mic) return '';
  if (i === G.me) return `<span class="mictag">${icons.mic(true)}</span>`;
  const off = mic.isMuted(G.ids[i]);
  return `<button class="mictag ${off ? 'off' : ''}" data-a="mute" data-v="${i}" aria-label="${off ? '取消靜音' : '靜音'}${esc(G.seats[i].name)}">${icons.mic(!off)}</button>`;
}
async function toggleMic() {
  if (mic.isOn()) mic.stop();
  else {
    try { await mic.start(); } catch (e) { return toast(e.message, true); }
    if (!mic.isOn()) return;
    toast('麥克風打開了，房裡的朋友聽得到你');
  }
  app.querySelectorAll('[data-a=mic]').forEach(b => { b.innerHTML = micLabel(); b.setAttribute('aria-pressed', mic.isOn()); });
  room ? room.setMic(0, mic.isOn()) : link?.send({ t: 'mic', on: mic.isOn() });
}
mic.onTalking((id, on) => {
  if (!G?.ids) return;
  const seat = id ? G.ids.indexOf(id) : G.me;
  app.querySelector(`[data-seat="${seat}"]`)?.classList.toggle('talking', on);
});

// ---------- 大廳 ----------
function lobby() {
  const g = GAMES[G.game], n = G.seats.length, dis = G.host ? '' : 'disabled';
  if (dlg.open) dlg.close();
  app.className = 'lobby';
  app.innerHTML = `
    <header class="bar"><button class="icon" data-a="leave" aria-label="離開">${BACK}</button><b class="grow">${GAME_NAME[G.game]}</b>${topBtns()}</header>
    ${G.code ? `<section class="invite"><small>房號</small><strong>${esc(G.code)}</strong><button class="btn" data-a="share">分享邀請連結</button><button class="btn micbtn" data-a="mic" aria-pressed="${mic.isOn()}">${micLabel()}</button></section>` : ''}
    <ul class="seats">${G.seats.map((s, i) => `<li class="${s.kind}" data-seat="${i}"><div class="pic">${avatar(s.av)}${micTag(i)}</div><b>${esc(s.name)}</b><small>${i === G.me ? '你' : s.kind === 'bot' ? '電腦' : i === 0 ? '房主' : '朋友'}</small></li>`).join('')}</ul>
    <section class="panel">
      <div class="seg" role="group" aria-label="選擇遊戲">${Object.keys(GAMES).map(k => `<button data-a="rgame" data-v="${k}" aria-pressed="${k === G.game}" ${dis}>${GAME_NAME[k]}</button>`).join('')}</div>
      <div class="row"><span>人數</span><div class="stepper"><button data-a="size" data-v="${n - 1}" aria-label="減少一人" ${n <= g.MIN ? 'disabled' : dis}>−</button><b>${n}</b><button data-a="size" data-v="${n + 1}" aria-label="增加一人" ${n >= g.MAX ? 'disabled' : dis}>＋</button></div></div>
      <label class="row"><span>每局驚喜規則<small>每局隨機抽一條特別規則</small></span><input type="checkbox" class="sw" data-a="twist" ${G.twist ? 'checked' : ''} ${dis}></label>
      ${G.host ? `<button class="btn main" data-a="start">發牌開始</button>${G.code ? '<p class="note">朋友會取代電腦的位子；沒坐滿也能開始。你是房主，玩的時候請讓這個分頁開著。</p>' : ''}` : '<p class="note">等房主發牌…</p>'}
    </section>`;
}

// ---------- 牌桌 ----------
const face = (id, g = G.game) => (g === 'big2' ? big2Face(deck, id) : unoFace(deck, id));
const label = id => (G.game === 'big2' ? big2.SUITS[id & 3] + big2.RANKS[id >> 2] : `${uno.COLORS[uno.CARD[id].c]}${uno.NAME[uno.CARD[id].v] || uno.CARD[id].v}`);
const twistOf = () => GAMES[G.game].TWISTS.find(t => t.id === G.st.twist);
function twistHtml() {
  const s = G.st;
  if (s.twist === 'suits') return `<span class="order">${[0, 1, 2, 3].sort((a, b) => s.so[a] - s.so[b]).map(suitIcon).join('<i>＜</i>')}</span>`;
  if (s.twist === 'lucky') return `<b class="lucky">${big2.RANKS[s.lucky]}</b>`;
  return '';
}
function table(m) {
  const fresh = !G || G.t !== 'game' || G.seed !== m.seed || G.me !== m.me, old = fresh ? null : G;
  G = m;
  G.until = m.left ? performance.now() + m.left : 0;
  const s = G.st;
  if (fresh) {
    deck = makeDeck(m.seed);
    paint(deck);
    sel = new Set(); bubbles = {};
    if (dlg.open) dlg.close();
    app.className = 'table ' + (isRich() ? 'rich ' : '') + G.game;
    app.innerHTML = `
      <header class="bar"><button class="icon" data-a="ask" aria-label="離開牌局">${BACK}</button>
        <button class="chip" data-a="help"><b>${twistOf().name}</b>${twistHtml()}</button><span class="grow"></span>${topBtns()}</header>
      <ul class="foes"></ul><div class="turnrow"><div class="turn" role="status"></div>${G.code ? `<button class="micbtn round" data-a="mic" aria-label="麥克風開關" aria-pressed="${mic.isOn()}">${micLabel()}</button>` : ''}</div><section class="mid" aria-live="polite"></section>
      <section class="mine"><div class="self"></div><div class="acts"></div></section><section class="hand" aria-label="你的手牌"></section><div class="over"></div>`;
    if (!s.over) {
      const d = document.createElement('div');
      d.className = 'intro';
      d.innerHTML = `<div><small>第 ${G.round} 局 ${deck.scene.name}</small><strong>${twistOf().name}</strong>${twistHtml()}<p>${twistOf().desc}</p>${s.charts ? `<p>你的日主 <b>${dayName(s.charts[G.me])}</b>，喜用 ${elChip(s.charts[G.me].like)}</p>` : ''}</div>`;
      app.append(d);
      setTimeout(() => d.remove(), 2600);
      SFX.action();
    }
  }
  if (isRich()) return richTable(fresh, old);
  sel = new Set([...sel].filter(c => s.hand.includes(c)));
  if (s.ev && (fresh ? false : s.ev.n !== old.st.ev?.n)) {
    if (s.ev.txt) bubble(s.ev.seat, s.ev.txt, s.ev.kind);
    (SFX[s.ev.kind] || SFX.play)();
  }
  if (!s.over && s.turn === G.me && (fresh || old.st.turn !== G.me)) setTimeout(() => SFX.turn(), 220);
  draw(!fresh && s.ev?.n !== old.st.ev?.n);
  showOver(fresh);
}
function showOver(fresh) {
  if (G.st.over && !$('.over').innerHTML) setTimeout(result, fresh ? 0 : 1300, G.seed);
  else if (G.st.over) $('.over .btns') && ($('.over .btns').innerHTML = overBtns());
}
function chat(seat, txt) {
  bubble(seat, txt, 'talk');
  if (seat !== G.me) voice.speak(txt, G.seats[seat].av);
}
function party(wait) {
  const seed = G?.seed;
  setTimeout(() => { if (G?.seed !== seed || !$('.mid')) return; SFX.birthday(); confetti($('.mid')); }, wait);
}
function confetti(el) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'confbox';
  box.innerHTML = Array.from({ length: 36 }, (_, i) => `<i class="conf" style="left:${Math.random() * 100}%;background:${UNO_COLOR[i % 4]};animation-delay:${Math.random() * 0.9}s;--r:${Math.random() * 900 - 450}deg"></i>`).join('');
  el.append(box);
  setTimeout(() => box.remove(), 4000);
}
function bubble(seat, txt, kind = '') {
  const id = Symbol();
  bubbles[seat] = { txt, kind, id };
  drawBubbles();
  setTimeout(() => { if (bubbles[seat]?.id === id) { delete bubbles[seat]; drawBubbles(); } }, kind === 'talk' ? 3200 : 2300);
}
function drawBubbles() {
  app.querySelectorAll('[data-seat]').forEach(el => {
    const b = bubbles[el.dataset.seat], cur = $('.bub', el);
    if (!b) return cur?.remove();
    if (cur && cur.textContent === b.txt) return;
    cur?.remove();
    el.insertAdjacentHTML('beforeend', `<span class="bub ${b.kind}">${esc(b.txt)}</span>`);
  });
}
const clock = i => (G.until && G.st.turn === i && !G.st.over ? `<span class="clock" style="animation-duration:${G.total}ms;animation-delay:${G.until - performance.now() - G.total}ms"></span>` : '');
function seatHtml(i) {
  const p = G.seats[i], s = G.st, n = s.counts[i];
  const on = s.turn === i && !s.over, out = s.passed?.[i] || s.out?.[i], money = isRich();
  return `<li data-seat="${i}" class="${on ? 'on' : ''} ${out ? 'out' : ''}" style="--p:${SEAT_COLOR[i]}"><div class="pic">${avatar(p.av)}${clock(i)}${micTag(i)}<span class="left ${n === 1 && !money ? 'one' : ''}" aria-label="${money ? `${n} 間店` : `剩 ${n} 張`}">${n}</span></div>
    <b>${esc(p.name)}</b><small>${money ? (out ? '破產' : `$${s.cash[i]}${p.off ? '（代打）' : ''}`) : p.off ? '代打中' : out ? 'PASS' : p.score + ' 分'}</small></li>`;
}
function draw(moved) {
  const s = G.st, n = s.n, mine = s.turn === G.me && !s.over;
  const order = Array.from({ length: n - 1 }, (_, k) => (G.me + k + 1) % n);
  $('.foes').innerHTML = order.map(seatHtml).join('');
  const my = G.seats[G.me], self = $('.self');
  self.dataset.seat = G.me;
  self.style.setProperty('--p', SEAT_COLOR[G.me]);
  self.className = 'self' + (mine ? ' on' : '');
  self.innerHTML = `<button class="pic" data-a="emote" aria-label="送出表情訊息">${avatar(my.av)}${clock(G.me)}</button><div><b>${esc(my.name)}</b><small>${isRich() ? (s.out[G.me] ? '破產了' : `<strong>$${s.cash[G.me]}</strong> ${s.counts[G.me]} 間店`) : s.passed?.[G.me] ? 'PASS，等下一輪' : my.score + ' 分'}</small></div>`;
  drawBubbles();
  turnBar(mine);
  if (isRich()) { midRich(); richActs(mine); return; }
  G.game === 'big2' ? midBig2(moved) : midUno(moved);
  acts(mine);
  hand(mine);
}
// 回合提示列：現在輪到誰、在做什麼
function turnBar(mine) {
  const s = G.st, el = $('.turn'), p = G.seats[s.turn];
  const doing = isRich() ? { buy: '考慮買店', up: '考慮加蓋', jail: '等著出來' }[s.phase] || '要擲骰子' : '出牌中';
  const todo = isRich() ? { buy: '要買這間店嗎？', up: '要加蓋嗎？', jail: '要付錢出來嗎？' }[s.phase] || '輪到你擲骰子！' : G.game === 'uno' && s.pending ? `輪到你！接招或吃 ${s.pending} 張` : '輪到你出牌！';
  const key = s.over ? '' : `${s.turn}|${mine ? todo : p.name + doing}`;
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.className = 'turn' + (mine ? ' me' : '');
  el.innerHTML = s.over ? '' : `<span>${avatar(p.av)}${mine ? `<b>${todo}</b>` : `輪到 <b>${esc(p.name)}</b> ${doing}<i></i><i></i><i></i>`}</span>`;
}
const who = seat => `<span class="who-played">${avatar(G.seats[seat].av)}<b>${seat === G.me ? '你' : esc(G.seats[seat].name)}</b>`;
const from = seat => (seat === G.me ? 'me' : 'foe');
function midBig2(moved) {
  const s = G.st, l = s.last;
  $('.mid').innerHTML = l ? `<div class="pile ${moved && s.ev.seat === l.seat && s.ev.kind !== 'pass' ? 'pop ' + from(l.seat) : ''}">${l.cards.map(c => `<div class="card" role="img" aria-label="${label(c)}">${face(c)}</div>`).join('')}</div><p>${who(l.seat)} 出了${big2.TYPE_NAME[l.combo.type]}</span></p>`
    : `<p class="free">${s.over ? '' : s.turn === G.me ? (s.must != null ? `你先出，要包含${label(s.must)}` : '輪到你自由出牌') : `${esc(G.seats[s.turn].name)} 自由出牌`}</p>`;
}
function midUno(moved) {
  const s = G.st, mine = s.turn === G.me && !s.over, can = mine && s.drawn == null;
  $('.mid').innerHTML = `<div class="decks"><button class="deck ${can && !s.hand.some(c => uno.playable(c, s)) ? 'go' : ''}" data-a="draw" ${can ? '' : 'disabled'} aria-label="抽牌，牌堆剩 ${s.deck} 張"><div class="card">${backFace(deck)}</div><span>${s.pending ? `吃 ${s.pending} 張` : '抽牌'}</span></button>
    <div class="top ${moved && ['play', 'action'].includes(s.ev.kind) ? 'pop ' + from(s.ev.seat) : ''}" style="--c:${UNO_COLOR[s.color]}"><div class="card" role="img" aria-label="${label(s.top)}">${face(s.top)}</div></div></div>
    ${s.by != null ? `<p>${who(s.by)} 出的</span></p>` : ''}<p class="now"><i style="background:${UNO_COLOR[s.color]}"></i>現在是${uno.COLORS[s.color]}<svg class="dir ${s.dir < 0 ? 'rev' : ''}" viewBox="0 0 24 24" role="img" aria-label="${s.dir > 0 ? '往右輪' : '往左輪'}"><path d="M4 12h15M13 6l6 6-6 6"/></svg></p>`;
}
function acts(mine) {
  const s = G.st, el = $('.acts');
  if (s.over) { el.innerHTML = ''; return; }
  if (G.game === 'big2') {
    const cards = [...sel], c = cards.length ? big2.classify(cards, s) : null;
    const ok = mine && c && big2.beats(c, s.last?.combo) && (s.must == null || cards.includes(s.must));
    el.innerHTML = `<button class="btn sm" data-a="sort">${sortBy === 'rank' ? '排花色' : '排大小'}</button>${mine ? `<button class="btn sm" data-a="hint">提示</button><button class="btn sm" data-a="pass" ${s.last ? '' : 'disabled'}>PASS</button><button class="btn sm main" data-a="play" ${ok ? '' : 'disabled'}>${c ? '出' + big2.TYPE_NAME[c.type] : '出牌'}</button>` : ''}`;
  } else {
    const n = s.hand.length, call = !s.called[G.me] && ((n === 2 && mine) || n === 1), grab = s.vuln != null && s.vuln !== G.me;
    const one = [...sel][0];
    el.innerHTML = `${grab ? `<button class="btn sm hot" data-a="catch">抓！${esc(G.seats[s.vuln].name)}沒喊</button>` : ''}${call ? '<button class="btn sm hot" data-a="uno">喊 UNO！</button>' : ''}
      ${mine ? (s.drawn != null ? '<button class="btn sm" data-a="pass">先不出</button>' : '') + `<button class="btn sm main" data-a="play" ${one != null && uno.playable(one, s) ? '' : 'disabled'}>出牌</button>` : ''}`;
  }
}
function sorted() {
  const s = G.st, h = [...s.hand];
  if (G.game === 'uno') return h.sort((a, b) => a - b);
  return h.sort((a, b) => (sortBy === 'rank' ? big2.power(a, s.so) - big2.power(b, s.so) : s.so[a & 3] - s.so[b & 3] || a - b));
}
function hand(mine) {
  const el = $('.hand'), s = G.st, ids = sorted(), W = el.clientWidth, n = ids.length;
  const cw = Math.round(Math.max(56, Math.min(86, W / 6.6, innerHeight / 8.2))), ch = Math.round(cw * 1.44);
  const max = Math.max(4, Math.floor((W - cw) / 31) + 1), rows = Math.max(1, Math.ceil(n / max)), per = Math.ceil(n / rows);
  const stepX = per > 1 ? Math.min(cw * 0.86, (W - cw) / (per - 1)) : 0, stepY = ch * (rows > 2 ? 0.45 : 0.6);
  el.style.height = ch + stepY * (rows - 1) + 'px';
  el.style.setProperty('--cw', cw + 'px');
  const have = new Map([...el.children].map(b => [+b.dataset.id, b]));
  ids.forEach((id, i) => {
    let b = have.get(id);
    have.delete(id);
    if (!b) {
      b = document.createElement('button');
      b.className = 'card new';
      b.dataset.id = id;
      b.dataset.a = 'card';
      b.innerHTML = face(id);
      b.setAttribute('aria-label', label(id));
      b.style.animationDelay = (el.children.length && have.size + i > 0 && el.dataset.on ? 0 : i * 35) + 'ms';
    }
    const row = Math.floor(i / per), inRow = Math.min(per, n - row * per), x0 = (W - cw - stepX * (inRow - 1)) / 2;
    b.style.left = x0 + (i % per) * stepX + 'px';
    b.style.top = row * stepY + 'px';
    b.style.zIndex = i;
    b.setAttribute('aria-pressed', sel.has(id));
    b.classList.toggle('dim', G.game === 'uno' && mine && !uno.playable(id, s));
    b.classList.toggle('fresh', s.drawn === id);
    if (el.children[i] !== b) el.insertBefore(b, el.children[i] || null);
  });
  have.forEach(b => b.remove());
  el.dataset.on = 1;
}
const overBtns = () => (G.host ? '<button class="btn main" data-a="start">再來一局</button><button class="btn" data-a="tolobby">回大廳</button>' : '<p class="note">等房主開下一局…</p>');
function result(seed) {
  if (G?.t !== 'game' || (seed && G.seed !== seed) || !G.st.over) return;
  const s = G.st, w = s.over.winner, win = w === G.me;
  (win ? SFX.win : SFX.lose)();
  const rows = G.seats.map((p, i) => ({ p, i, d: s.over.delta[i] })).sort((a, b) => (b.i === w) - (a.i === w) || b.d - a.d);
  $('.over').innerHTML = `<div class="sheet"><h2>${win ? '你贏了！' : `${esc(G.seats[w].name)} 獲勝`}</h2>
    <ul>${rows.map(({ p, i, d }) => `<li class="${i === w ? 'win' : ''}">${avatar(p.av)}<div class="info"><b>${esc(p.name)}${i === G.me ? '（你）' : ''}</b><div class="rest">${s.over.worth ? `<small>${s.out[i] ? '破產' : `總資產 $${s.over.worth[i]}，${s.counts[i]} 間店`}</small>` : s.hands[i].slice(0, 24).map(c => `<div class="card">${face(c)}</div>`).join('') || '<small>全部出完</small>'}</div></div>
      <div class="pts"><b class="${d < 0 ? 'neg' : ''}">${d > 0 ? '+' : ''}${d}</b><small>共 ${p.score}</small></div></li>`).join('')}</ul><div class="btns">${overBtns()}</div></div>`;
  if (win) confetti($('.over'));
}

// ---------- 大富翁 ----------
let walking = 0;
const spot = i => (i <= 6 ? [i, 0] : i <= 12 ? [6, i - 6] : i <= 18 ? [18 - i, 6] : [0, 24 - i]);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dayName = c => yi.STEMS[c.pillars[2][0]] + yi.ELEMENTS[c.day];
const elChip = (e, t = '') => `<b class="el" style="background:${EL_COLOR[e]}">${yi.ELEMENTS[e]}${t}</b>`;
const shopName = i => G.st.shops[B()[i].no];
async function richTable(fresh, old) {
  if (fresh) { walking = 0; $('.mid').innerHTML = ''; }
  const s = G.st, ev = s.ev, isNew = !fresh && ev && ev.n !== old.st.ev?.n;
  if (isNew && ev.path) {
    const run = walking = ev.n + 1, seed = G.seed, alive = () => walking === run && G?.seed === seed && G.t === 'game' && !!$('.board');
    // 棋子走完才更新錢和按鈕
    $('.acts').innerHTML = '';
    const box = $('.dice');
    box.innerHTML = ev.dice.map(die).join('');
    box.classList.remove('roll'); void box.offsetWidth; box.classList.add('roll');
    SFX.play();
    await sleep(600);
    for (const at of ev.path) {
      if (!alive()) return;
      place(ev.seat, at);
      SFX.draw();
      await sleep(140);
    }
    await sleep(120);
    if (!alive()) return;
    walking = 0;
  } else if (walking && !isNew) return; // 只是有人進出房間，等動畫跑完會一起更新
  else walking = 0;
  if (isNew) { bubble(ev.seat, ev.txt, ev.kind); (SFX[ev.kind] || SFX.play)(); }
  const now = G.st;
  if (!now.over && now.turn === G.me && (fresh || isNew)) setTimeout(() => SFX.turn(), 220);
  draw(isNew);
  showOver(fresh);
}
function place(seat, i) {
  const el = $(`.token[data-p="${seat}"]`), [x, y] = spot(i);
  if (el) { el.style.left = `${(x + 0.06 + (seat % 2) * 0.46) * 100 / 7}%`; el.style.top = `${(y + 0.04 + (seat >> 1) * 0.42) * 100 / 7}%`; }
}
function midRich() {
  const s = G.st;
  if (!$('.board')) {
    $('.mid').innerHTML = `<div class="board">${B().map((b, i) => { const [x, y] = spot(i); return `<button class="tile ${b.type}" data-a="tile" data-v="${i}" style="grid-area:${y + 1}/${x + 1};${b.type === 'prop' ? `--g:${groupColor(b)}` : ''}">${tileArt(deck, b, G.game === 'fate')}<span>${b.type === 'prop' ? shopName(i) : rich.LABELS[G.game][b.type]}</span><i></i>${b.el != null ? `<em>${yi.ELEMENTS[b.el]}</em>` : ''}</button>`; }).join('')}
      <div class="hub"><small></small><div class="dice">${(s.ev?.dice || [3, 5]).map(die).join('')}</div><ul></ul>${s.charts ? '<button class="btn sm" data-a="chart">看命盤</button>' : ''}</div>
      ${G.seats.map((p, i) => `<div class="token" data-p="${i}" style="--p:${SEAT_COLOR[i]}"></div>`).join('')}</div>`;
  }
  G.seats.forEach((p, i) => {
    const t = $(`.token[data-p="${i}"]`);
    if (t.dataset.av !== String(p.av)) { t.dataset.av = p.av; t.innerHTML = avatar(p.av); }
    t.hidden = s.out[i];
    t.classList.toggle('now', s.turn === i && !s.over);
    place(i, s.pos[i]);
  });
  app.querySelectorAll('.tile').forEach((el, i) => {
    const o = s.owner[i];
    el.classList.toggle('owned', o != null);
    el.style.setProperty('--p', o != null ? SEAT_COLOR[o] : 'transparent');
    $('i', el).textContent = '▲'.repeat(s.level[i]);
    if (B()[i].type === 'prop') el.setAttribute('aria-label', `${shopName(i)}，${o != null ? `${G.seats[o].name}的店，過路費 $${rich.rent(i, s)}` : `售價 $${rich.price(i, s, G.me)}`}`);
  });
  const small = $('.hub small'), rd = `第 ${s.round} / ${s.rounds} 輪`;
  if (s.charts) small.innerHTML = `${rd}　${yi.gz(rich.liuNian(s))}年 ${elChip(rich.inSeason(s), '當令')}`; else small.textContent = `${rich.THEMES[s.theme].name}　${rd}`;
  const g = s.ev?.gua;
  if (g && !s.over) { const h = yi.HEX[g.use]; $('.dice').innerHTML = `<div class="gua">${guaSvg(yi.HEX[g.from].lines, g.moving)}<div><strong>${h.full}</strong><span>${h.text}</span>${g.moving.length ? `<small>${g.moving.length} 個動爻，變${yi.HEX[g.to].name}${g.use !== g.from ? '（看變卦）' : ''}</small>` : '<small>沒有動爻</small>'}</div></div>`; }
  $('.hub ul').innerHTML = s.log.slice(-3).map(l => `<li><b style="color:${SEAT_COLOR[l.seat]}">${esc(G.seats[l.seat].name)}</b> ${esc(l.txt)}</li>`).join('');
}
function charts() {
  const s = G.st, y = yi.gz(rich.liuNian(s));
  openDlg(`<h2>大家的命盤</h2><p class="tw">今年 ${y}，${elChip(rich.inSeason(s))} 當令，這種店過路費 1.5 倍。</p>${G.seats.map((p, i) => { const c = s.charts[i]; return `<section class="chart">${avatar(p.av)}<div><b>${esc(p.name)}</b><small>屬${yi.ZODIAC[c.pillars[0][1]]}，日主${dayName(c)}${rich.clash(s, i) ? '，今年沖太歲' : ''}</small><div class="els">${c.count.map((n, e) => `<span>${elChip(e)}${n}</span>`).join('')}</div><small>喜用 ${elChip(c.like)} 買店八折</small></div>
    <table><tr>${['年', '月', '日', '時'].map(t => `<th>${t}</th>`).join('')}</tr><tr>${c.pillars.map(q => `<td>${yi.STEMS[q[0]]}</td>`).join('')}</tr><tr>${c.pillars.map(q => `<td>${yi.BRANCHES[q[1]]}</td>`).join('')}</tr></table></section>`; }).join('')}<p class="note">命盤每局隨機抽，喜用是遊戲用的簡化算法，純娛樂。</p><button class="btn main" data-v="ok">關閉</button>`);
}
function richActs(mine) {
  const s = G.st, i = s.pos[G.me], me$ = s.cash[G.me];
  const two = (yes, no, k1 = 'yes', k2 = 'no', ok = true) => `<button class="btn sm" data-a="rich" data-v="${k2}">${no}</button><button class="btn sm main" data-a="rich" data-v="${k1}" ${ok ? '' : 'disabled'}>${yes}</button>`;
  $('.acts').innerHTML = !mine ? '' : s.phase === 'buy' ? two(`買${shopName(i)} $${rich.price(i, s, G.me)}`, '不買') : s.phase === 'up' ? two(`加蓋 $${rich.upCost(i, s)}`, '先不要')
    : s.phase === 'jail' ? two(`付 $${rich.BAIL} 出來`, '休息一次', 'bail', 'rest', me$ >= rich.BAIL) : `<button class="btn sm main" data-a="rich" data-v="roll">${s.ev?.seat === G.me && s.ev.dice && s.ev.dice[0] === s.ev.dice[1] ? '同點，再擲一次' : '擲骰子'}</button>`;
}
function tileInfo(i) {
  const b = B()[i], s = G.st;
  if (b.type !== 'prop') return openDlg(`<h2>${rich.LABELS[G.game][b.type]}</h2><p>${{ start: `經過就領 $${s.twist === 'bonus' ? 400 : 200}。`, chance: G.game === 'fate' ? '擲三枚銅錢六次，得一卦，照卦走。' : '抽一張機會卡，好壞看運氣。', jail: `路過沒事；被抓進來要付 $${rich.BAIL} 或休息一次。`, tax: `付 $${rich.TAX}。`, park: G.game === 'fate' ? '福德正神賜福，領 $80。' : '什麼事都不會發生，曬太陽。', gojail: G.game === 'fate' ? '直接去閉關。' : '直接被抓進禁閉室。', gift: '抽中 $50 到 $250。' }[b.type]}</p><button class="btn main" data-v="ok">知道了</button>`);
  const o = s.owner[i], at = lv => rich.rent(i, { ...s, level: s.level.map((l, k) => (k === i ? lv : l)) }, o === G.me ? null : G.me), om = rich.omens(i, s, o === G.me ? null : G.me);
  openDlg(`<div class="deed"><div class="card">${deedFace(deck, b, shopName(i))}</div><div><h2>${shopName(i)}</h2><p>${o != null ? `${esc(G.seats[o].name)}的店` : '還沒有人買'}</p><p>售價 $${rich.price(i, s, G.me)}，加蓋 $${rich.upCost(i, s)}</p>${b.el != null ? `<p>${elChip(b.el)} ${s.charts[G.me].like === b.el ? '你的喜用，八折。' : ''}${om.length ? `對你：${om.map(x => x.t).join('、')}` : ''}</p>` : ''}<ul>${[0, 1, 2, 3].map(l => `<li class="${o != null && s.level[i] === l ? 'cur' : ''}"><span>${l ? `加蓋 ${l} 層` : '空店面'}</span><b>$${at(l)}</b></li>`).join('')}</ul></div></div><button class="btn main" data-v="ok">關閉</button>`);
}

// ---------- 操作 ----------
function playSel() {
  if (G.game === 'big2') { if (sel.size) act({ k: 'play', cards: [...sel] }); return; }
  const card = [...sel][0];
  if (card == null) return;
  if (uno.CARD[card].c < 4) return act({ k: 'play', card });
  const seed = G.seed;
  openDlg(`<h2>換成哪個顏色？</h2><div class="colors">${[0, 1, 2, 3].map(c => `<button data-v="${c}" style="background:${UNO_COLOR[c]}">${uno.COLORS[c]}</button>`).join('')}</div>`, c => { if (G?.seed === seed) act({ k: 'play', card, color: +c }); });
}
function doHint() {
  const s = G.st, ms = big2.moves(s.hand, s);
  if (!ms.length) return toast('沒有壓得過的牌，PASS 吧');
  // 由小到大輪流提示；自由出牌時先推薦張數多的
  ms.sort((a, b) => a.combo.bomb - b.combo.bomb || (s.last ? 0 : b.cards.length - a.cards.length) || a.combo.power - b.combo.power);
  const key = `${G.seed}:${s.ev?.n}`;
  hint = hint.key === key ? { key, i: (hint.i + 1) % ms.length } : { key, i: 0 };
  sel = new Set(ms[hint.i].cards);
  refresh();
}
const refresh = () => { const mine = G.st.turn === G.me && !G.st.over; acts(mine); hand(mine); };
function rules() {
  const g = G?.game || game, tw = G?.t === 'game' ? twistOf() : null;
  const body = g === 'fate' ? `<p>玩法和大富翁一樣：擲骰、買店、收過路費。多了八字、流年和易經卜卦。</p><ul>
    <li><b>命盤</b>：每局隨機抽一組八字。日主是你的五行，喜用是命中最少的五行，買喜用的店打八折。</li>
    <li><b>相生相剋</b>：付過路費時，店的五行生你的日主就減半，剋你就 1.5 倍。<br>相生：木→火→土→金→水→木。相剋：木→土→水→火→金→木。</li>
    <li><b>流年</b>：每一輪換一年，天干的五行當令，那種店過路費 1.5 倍。</li><li><b>卜卦</b>：擲三枚銅錢六次，得六十四卦之一。動爻不到四個看本卦，四個以上看變卦。</li>
    <li><b>同五行三間</b>都是你的，沒加蓋時過路費加倍。加蓋最多三層。</li><li><b>其他格</b>：太極經過領 $200，福德宮領 $80，點燈付 $${rich.TAX}，犯太歲去閉關；付 $${rich.BAIL} 出來或休息一次。</li>
    <li><b>同點</b>再擲一次，連三次去閉關。付不出錢會自動變賣，再不夠就破產。</li><li><b>算分</b>：和第一名的總資產每差 $100 扣 1 分。</li><li>純屬娛樂，不是真的算命。</li></ul>` : g === 'rich' ? `<p>輪流擲骰子、買店面、收過路費。時間到時總資產最多，或撐到最後沒破產的人贏。</p><ul>
    <li><b>店面</b>：走到沒人的店可以買；再走到自己的店可以加蓋，最多三層，過路費越來越貴。</li><li><b>同色一組</b>：同色兩間都是你的，沒加蓋時過路費也加倍。</li><li><b>起點</b>：經過就領 $200。</li>
    <li><b>同點</b>：兩顆骰子一樣可以再擲一次，連三次就進禁閉室。</li><li><b>禁閉室</b>：付 $${rich.BAIL} 馬上出來，或休息一次。</li><li><b>機會、抽獎</b>：看運氣。<b>繳稅</b>：付 $${rich.TAX}。</li>
    <li><b>付不出錢</b>：自動半價變賣加蓋和店面，還是不夠就破產出局。</li><li><b>算分</b>：和第一名的總資產每差 $100 扣 1 分，扣的分都給第一名。</li><li>點棋盤上的店可以看價錢。</li></ul>` : g === 'big2' ? `<p>最先把手牌出完的人贏。拿到最小那張牌的人先出，第一手要包含它。</p><ul>
    <li><b>點數</b>：2 最大，再來 A、K、Q……3 最小。</li><li><b>花色</b>：${[0, 1, 2, 3].map(suitIcon).join(' ＜ ')}（遇到「花色大風吹」以畫面上方為準）。</li>
    <li><b>牌型</b>：單張、對子、順子、葫蘆（三張＋一對）、鐵支（四張＋任一張）、同花順。</li><li><b>跟牌</b>：要出同一種牌型而且更大。鐵支可以壓一般牌型，同花順再壓鐵支。</li>
    <li><b>順子</b>：2-3-4-5-6 最大，A-2-3-4-5 最小。</li><li><b>PASS</b>：這一輪就不能再出，等到大家都 PASS 才重新開始。</li>
    <li><b>算分</b>：剩幾張扣幾分，剩 10 張以上兩倍、13 張以上三倍；手上每留一張 2 再加倍。輸的分數都給贏家。</li></ul>`
    : `<p>最先把手牌出完的人贏。出的牌要和上一張同顏色，或同數字、同圖案。</p><ul>
    <li><b>沒牌出</b>：抽一張，能出就可以馬上出。</li><li><b>跳過</b>：下一家停一次。<b>迴轉</b>：方向相反，兩人玩時等於跳過。</li><li><b>+2</b>：下一家抽兩張並停一次。</li>
    <li><b>換顏色、+4</b>：隨時能出，出的人指定顏色；+4 再讓下一家抽四張並停一次。</li><li><b>喊 UNO</b>：剩兩張準備出牌時就先喊。忘了喊被別人抓到，要抽兩張。</li>
    <li><b>算分</b>：手上留的數字牌照數字扣，功能牌 20，萬用牌 50。輸的分數都給贏家。</li></ul>`;
  const list = GAMES[g].TWISTS.filter(t => t.id !== 'none').map(t => `<li><b>${t.name}</b>：${t.desc}</li>`).join('');
  openDlg(`<h2>${GAME_NAME[g]}怎麼玩</h2>${tw ? `<p class="tw"><b>這一局：${tw.name}</b>${twistHtml()}<br>${tw.desc}</p>` : ''}${body}<h3>驚喜規則</h3><ul>${list}</ul><button class="btn main" data-v="ok">知道了</button>`);
}
async function share() {
  const url = urlFor(G.code);
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: '毛毛牌桌', text: `來玩${GAME_NAME[G.game]}！房號 ${G.code}`, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast('邀請連結複製好了，貼給朋友吧'); } catch { openDlg(`<h2>邀請連結</h2><p class="url">${esc(url)}</p><button class="btn main" data-v="ok">關閉</button>`); }
}
const A = {
  help: rules,
  talk() {
    if (!voice.supported()) return toast('這個瀏覽器沒有語音功能', true);
    talk = !talk; store.set('talk', talk); voice.setVoice(talk);
    app.querySelectorAll('[data-a=talk]').forEach(b => { b.innerHTML = icons.talk(); b.setAttribute('aria-pressed', talk); });
    if (talk && voice.missing()) toast('這台裝置沒有中文語音，對白只會顯示文字', true); else toast(talk ? '對手語音打開了' : '對手語音關掉了');
    voice.speak('準備好被我嗆了嗎？', me.av);
  },
  sound() { sound = !sound; store.set('sound', sound); app.querySelectorAll('[data-a=sound]').forEach(b => { b.innerHTML = icons.sound(); b.setAttribute('aria-pressed', sound); }); SFX.play(); },
  reroll() { homeDeck = makeDeck(newSeed()); paint(homeDeck); $('.fan').innerHTML = heroFan(); SFX.draw(); },
  av() { me.av = newSeed(); store.set('av', me.av); $('.avbtn .av').outerHTML = avatar(me.av); SFX.draw(); },
  game(v) { game = v; store.set('game', v); app.querySelectorAll('[data-a=game]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); $('.fan').innerHTML = heroFan(); },
  clear() { clearUrl(); home(); },
  solo, host: hostRoom,
  join: () => joinRoom(new URLSearchParams(location.search).get('room')),
  leave, share,
  rgame(v) { game = v; store.set('game', v); room?.setGame(v); },
  size: v => room?.setSize(+v),
  twist: (_, el) => room?.setTwist(el.checked),
  start: () => room?.start(),
  tolobby: () => room?.lobby(),
  ask() { openDlg(`<h2>離開這一局？</h2><p>${room && G.code ? '你是房主，離開後房間會關閉，大家的牌局也會結束。' : G.code ? '電腦會接手你的牌。' : '這一局不會保留。'}</p><div class="two"><button class="btn" data-v="">繼續玩</button><button class="btn main" data-v="1">離開</button></div>`, v => v && leave()); },
  emote() { openDlg(`<h2>嗆一下、說點什麼</h2><div class="emotes">${EMOTES.map((e, i) => `<button class="btn" data-v="${i}">${e}</button>`).join('')}</div>`, v => (room ? room.emote(0, +v) : link?.send({ t: 'emote', i: +v }))); },
  sort() { sortBy = sortBy === 'rank' ? 'suit' : 'rank'; refresh(); },
  hint: doHint, chart: charts, mic: toggleMic,
  mute(v) { const id = G.ids[v]; mic.mute(id); toast(mic.isMuted(id) ? `已把${G.seats[v].name}靜音` : `取消${G.seats[v].name}的靜音`); if (G.t === 'lobby') lobby(); else $(`.foes [data-seat="${v}"]`).outerHTML = seatHtml(+v); },
  rich: k => { $('.acts').innerHTML = ''; act({ k }); },
  tile: v => tileInfo(+v),
  pass: () => { sel.clear(); act({ k: 'pass' }); },
  play: playSel,
  draw: () => { sel.clear(); act({ k: 'draw' }); },
  uno: () => act({ k: 'uno' }), catch: () => act({ k: 'catch' }),
  card(_, el) {
    const id = +el.dataset.id;
    if (G.st.over) return;
    if (G.game === 'big2') sel.has(id) ? sel.delete(id) : sel.add(id);
    else if (sel.has(id)) { if (G.st.turn === G.me && uno.playable(id, G.st)) return playSel(); sel.clear(); } else sel = new Set([id]);
    refresh();
  },
};
app.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (b && !b.disabled && !busy) A[b.dataset.a]?.(b.dataset.v, b);
});
addEventListener('pointerdown', () => { voice.unlock(); mic.resume(); });
let rz;
addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (G?.t === 'game' && !isRich()) refresh(); }); });
addEventListener('beforeunload', e => { if (room?.code && room.seats.some(s => s.conn)) e.preventDefault(); });
home();
