import { Room, GAMES, EMOTES, walkTime } from './room.js';
import * as nine from './nine.js';
import * as liar from './liar.js';
import * as big2 from './big2.js';
import * as uno from './uno.js';
import * as rich from './rich.js';
import * as yi from './yijing.js';
import * as voice from './voice.js';
import * as mic from './mic.js';
import * as net from './net.js';
import { makeDeck, big2Face, unoFace, backFace, avatar, suitIcon, UNO_COLOR, EL_COLOR, guaSvg, groupColor, SEAT_COLOR, tileArt, deedFace, die, petArt, gameIcon } from './art.js';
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
const GAME_NAME = { big2: '大老二', uno: 'UNO', rich: '大富翁', fate: '命理大富翁', nine: '九九', ghost: '抽鬼牌', memory: '翻翻樂', liar: '吹牛骰子' };
const isRich = () => G.game === 'rich' || G.game === 'fate', B = () => rich.BOARDS[G.game];
const me = { name: store.get('name', ''), av: store.get('av', newSeed()), token };
store.set('av', me.av);
let game = GAMES[store.get('game')] ? store.get('game') : 'big2', sound = store.get('sound', true), talk = store.get('talk', false);
voice.setVoice(talk);
let room = null, link = null, server = null, G = null, deck = null, sel = new Set(), hint = { key: '', i: 0 }, sortBy = 'rank', bubbles = {}, busy = false, hist = [], bid = { q: 1, f: 2 };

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
  log: '<svg class="ic" viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  help: '<svg class="ic" viewBox="0 0 24 24"><path d="M8.5 9a3.5 3.5 0 1 1 5 3.200c-1 .6-1.500 1.200-1.500 2.300M12 18.5v.2"/></svg>',
  mic: on => `<svg class="ic" viewBox="0 0 24 24"><path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM6 11a6 6 0 0 0 12 0M12 17v4"/>${on ? '' : '<path d="M4 4l16 16"/>'}</svg>`,
  die: '<svg class="ic" viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/></svg>',
};
const topBtns = () => `<button class="icon" data-a="help" aria-label="規則說明">${icons.help}</button><button class="icon" data-a="talk" aria-label="對手語音開關" aria-pressed="${talk}">${icons.talk()}</button><button class="icon" data-a="sound" aria-label="音效開關" aria-pressed="${sound}">${icons.sound()}</button>`;

// ---------- 首頁 ----------
let homeDeck;
const gameTiles = (a, cur, d, dis = '') => `<div class="games" role="group" aria-label="選擇遊戲">${Object.keys(GAMES).map(g => `<button data-a="${a}" data-v="${g}" aria-pressed="${g === cur}" ${dis}>${gameIcon(d, g)}<b>${GAME_NAME[g]}</b></button>`).join('')}</div>`;
function heroFan() {
  if (game === 'nine') return [39, 28, 47, 6, 50].map((id, i) => `<div class="card" style="--i:${i - 2}">${big2Face(homeDeck, id)}</div>`).join('');
  if (game === 'ghost') return [9, 21, 52, 30, 42].map((id, i) => `<div class="card" style="--i:${i - 2}">${big2Face(homeDeck, id)}</div>`).join('');
  if (game === 'memory') return [0, 1, 2, 1, 3].map((p, i) => `<div class="card petcard" style="--i:${i - 2}">${i % 2 ? petArt(homeDeck, 5) : i === 2 ? petArt(homeDeck, p) : backFace(homeDeck)}</div>`).join('');
  if (game === 'liar') return [2, 6, 1, 4, 5].map((n, i) => `<div class="card diecard" style="--i:${i - 2}">${die(n)}</div>`).join('');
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
      ${gameTiles('game', game, homeDeck)}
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
      ${gameTiles('rgame', G.game, homeDeck, dis)}
      <div class="row"><span>人數</span><div class="stepper"><button data-a="size" data-v="${n - 1}" aria-label="減少一人" ${n <= g.MIN ? 'disabled' : dis}>−</button><b>${n}</b><button data-a="size" data-v="${n + 1}" aria-label="增加一人" ${n >= g.MAX ? 'disabled' : dis}>＋</button></div></div>
      <label class="row"><span>每局驚喜規則<small>每局隨機抽一條特別規則</small></span><input type="checkbox" class="sw" data-a="twist" ${G.twist ? 'checked' : ''} ${dis}></label>
      ${G.host ? `<button class="btn main" data-a="start">發牌開始</button>${G.code ? '<p class="note">朋友會取代電腦的位子；沒坐滿也能開始。你是房主，玩的時候請讓這個分頁開著。</p>' : ''}` : '<p class="note">等房主發牌…</p>'}
    </section>`;
}

// ---------- 牌桌 ----------
const face = (id, g = G.game) => (g === 'uno' ? unoFace(deck, id) : big2Face(deck, id));
const label = id => (G.game !== 'uno' ? big2.SUITS[id & 3] + big2.RANKS[id >> 2] : `${uno.COLORS[uno.CARD[id].c]}${uno.NAME[uno.CARD[id].v] || uno.CARD[id].v}`);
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
    sel = new Set(); bubbles = {}; hist = []; cheers = [];
    if (dlg.open) dlg.close();
    app.className = 'table ' + (isRich() ? 'rich ' : '') + G.game;
    app.innerHTML = `
      <header class="bar"><button class="icon" data-a="ask" aria-label="離開牌局">${BACK}</button>
        <button class="chip" data-a="help"><b>${twistOf().name}</b>${twistHtml()}</button><span class="grow"></span>${topBtns()}</header>
      <ul class="foes"></ul><div class="turnrow"><button class="micbtn round" data-a="log" aria-label="看每一輪的紀錄">${icons.log}</button><div class="turn" role="status"></div>${G.code ? `<button class="micbtn round" data-a="mic" aria-label="麥克風開關" aria-pressed="${mic.isOn()}">${micLabel()}</button>` : ''}</div><section class="mid" aria-live="polite"></section>
      <section class="mine"><div class="self"></div><div class="acts"></div></section><div class="groups" aria-label="你的牌組"></div><section class="hand" aria-label="你的手牌"></section><div class="over"></div>`;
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
  if (s.ev && !fresh && s.ev.n !== old.st.ev?.n) remember(old.st);
  sel = new Set([...sel].filter(c => s.hand.includes(c)));
  if (G.game === 'liar' && (fresh || s.ev?.n !== old.st.ev?.n)) resetBid();
  if (s.ev && (fresh ? false : s.ev.n !== old.st.ev?.n)) {
    if (s.ev.txt) bubble(s.ev.seat, s.ev.txt, s.ev.kind);
    (SFX[s.ev.kind] || SFX.play)();
  }
  if (!s.over && s.turn === G.me && s.phase !== 'show' && (fresh || old.st.turn !== G.me || old.st.phase === 'show')) cueTurn(fresh ? 2600 : 200);
  draw(!fresh && s.ev?.n !== old.st.ev?.n);
  showOver(fresh);
}
function showOver(fresh) {
  if (G.st.over && !$('.over').innerHTML) setTimeout(result, fresh ? 0 : 1300, G.seed);
  else if (G.st.over) $('.over .btns') && ($('.over .btns').innerHTML = overBtns());
}
function chat(seat, txt) {
  if (G.st.over) { cheers.push({ seat, txt }); drawCheers(); }
  bubble(seat, txt, 'talk');
  if (seat !== G.me) voice.speak(txt, G.seats[seat].av);
}
let cheers = [];
// 結算畫面上的恭喜和感言
function drawCheers() { const el = $('.cheers'); if (el) el.innerHTML = cheers.slice(-3).map(feedLine).join(''); }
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
// 座位上的數字牌與小字，每個遊戲意思不同
function seatInfo(i) {
  const s = G.st, p = G.seats[i], n = s.counts[i], pts = `${p.score} 分`;
  if (isRich()) return { badge: n, say: `${n} 間店`, sub: s.out[i] ? '破產' : `$${s.cash[i]}${p.off ? '（代打）' : ''}` };
  if (G.game === 'memory') return { badge: n, say: `${n} 分`, sub: `拿到 ${n} 分` };
  if (G.game === 'liar') return { badge: `♥${n}`, one: n === 1, say: `${n} 條命`, sub: s.out[i] ? '出局' : `剩 ${n} 條命` };
  if (s.out?.[i]) return { badge: '', sub: G.game === 'ghost' ? '安全過關' : '出局' };
  return { badge: n, one: n === 1 && (G.game === 'big2' || G.game === 'uno'), say: `剩 ${n} 張`, sub: p.off ? '代打中' : s.passed?.[i] ? 'PASS' : pts };
}
function seatHtml(i) {
  const p = G.seats[i], s = G.st, on = s.turn === i && !s.over, out = s.passed?.[i] || s.out?.[i], f = seatInfo(i);
  return `<li data-seat="${i}" class="${on ? 'on' : ''} ${out ? 'out' : ''}" style="--p:${SEAT_COLOR[i]}"><div class="pic">${avatar(p.av)}${clock(i)}${micTag(i)}${f.badge === '' ? '' : `<span class="left ${f.one ? 'one' : ''}" aria-label="${f.say}">${f.badge}</span>`}</div>
    <b>${esc(p.name)}</b><small>${f.sub}</small></li>`;
}
const nameOf = i => (i === G.me ? '你' : esc(G.seats[i].name));
const cardName = c => (c === 52 ? '鬼牌' : label(c));
// 把剛剛發生的事寫成一句話，存進紀錄
function remember(prev) {
  const s = G.st, ev = s.ev;
  let txt = ev.txt;
  if (G.game === 'big2' && s.last && ev.kind !== 'pass') txt = `${big2.TYPE_NAME[s.last.combo.type]} ${s.last.cards.map(c => big2.RANKS[c >> 2]).join(' ')}`;
  else if (G.game === 'uno' && ['play', 'action'].includes(ev.kind)) txt = `出${label(s.top)}${ev.txt && ev.txt !== uno.NAME[uno.CARD[s.top].v] ? `，${ev.txt}` : ''}`;
  else if (G.game === 'nine' && s.last && ev.kind !== 'caught') txt = `出 ${big2.RANKS[s.last.card >> 2]}，${ev.txt}`;
  else if (G.game === 'ghost' && s.pair && ev.kind === 'action') txt = `湊成一對 ${big2.RANKS[s.pair.cards[0] >> 2]}`;
  else if (G.game === 'liar' && s.show && ev.kind === 'bomb') txt = `抓${G.seats[s.show.bidder].name}：實際 ${s.show.count} 個，${G.seats[s.show.loser].name}扣一條命`;
  else if (G.game === 'liar' && ev.kind === 'play') txt = `喊 ${ev.txt} 點`;
  if (!txt) txt = '出牌';
  hist.push({ seat: ev.seat, txt });
  if (G.game === 'big2' && !s.last && prev.last && !s.over) hist.push({ seat: s.turn, txt: '贏得這一輪，重新出牌', mark: 1 });
  if (G.game === 'liar' && ev.kind === 'draw') hist[hist.length - 1] = { seat: null, txt: ev.txt, mark: 1 };
  hist = hist.slice(-90);
}
const feedLine = l => `<li class="${l.mark ? 'mark' : ''}">${l.seat == null ? '' : `${avatar(G.seats[l.seat].av)}<b>${nameOf(l.seat)}</b> `}<span>${esc(l.txt)}</span></li>`;
const feed = () => (hist.length ? `<ul class="feed" aria-label="最近發生的事">${hist.slice(-3).map(feedLine).join('')}</ul>` : '');
function showLog() {
  const rows = isRich() ? G.st.log : hist;
  let last = null;
  openDlg(`<h2>發生了什麼事</h2>${rows.length ? `<ul class="feed all">${[...rows].reverse().map(l => { const head = l.round && l.round !== last ? `<li class="mark">第 ${l.round} 輪</li>` : ''; last = l.round; return head + feedLine(l); }).join('')}</ul>` : '<p>才剛開始，還沒有紀錄。</p>'}<button class="btn main" data-v="ok">關閉</button>`);
}
// 一輪結束的大字總結
function splash(html, ms, cls = '') {
  app.querySelectorAll('.splash').forEach(x => x.remove());
  const d = document.createElement('div');
  d.className = 'splash ' + cls;
  d.innerHTML = `<div>${html}</div>`;
  app.append(d);
  setTimeout(() => d.remove(), ms);
}
// 輪到你：響一聲、提示列跳一下。不蓋大字，免得擋住桌面和手牌
function cueTurn(delay = 200) {
  const seed = G.seed, n = G.st.ev?.n;
  setTimeout(() => {
    if (G?.seed !== seed || G.st.ev?.n !== n || G.st.over || G.st.turn !== G.me) return;
    SFX.turn();
    $('.turn > span')?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 260, iterations: 2 });
  }, delay);
}
function draw(moved) {
  const s = G.st, n = s.n, mine = s.turn === G.me && !s.over;
  const order = Array.from({ length: n - 1 }, (_, k) => (G.me + k + 1) % n);
  $('.foes').innerHTML = order.map(seatHtml).join('');
  const my = G.seats[G.me], self = $('.self');
  self.dataset.seat = G.me;
  self.style.setProperty('--p', SEAT_COLOR[G.me]);
  self.className = 'self' + (mine ? ' on' : '');
  self.innerHTML = `<button class="pic" data-a="emote" aria-label="送出表情訊息">${avatar(my.av)}${clock(G.me)}</button><div><b>${esc(my.name)}</b><small>${isRich() ? (s.out[G.me] ? '破產了' : `<strong>$${s.cash[G.me]}</strong> ${s.counts[G.me]} 間店`) : s.passed?.[G.me] ? 'PASS，等下一輪' : seatInfo(G.me).sub}</small></div>`;
  drawBubbles();
  turnBar(mine);
  if (isRich()) { midRich(); richActs(mine); return; }
  ({ big2: midBig2, uno: midUno, nine: midNine, ghost: midGhost, memory: midMemory, liar: midLiar })[G.game](moved, mine);
  acts(mine);
  hand(mine);
}
// 回合提示列：現在輪到誰、在做什麼
function turnBar(mine) {
  const s = G.st, el = $('.turn'), p = G.seats[s.turn];
  const again = isRich() && s.phase === 'roll' && s.again;
  const doing = again ? '擲到同點，再擲一次' : isRich() ? { buy: '考慮買店', up: '考慮加蓋', jail: '等著出來' }[s.phase] || '要擲骰子' : { ghost: '抽牌中', memory: '翻牌中', liar: '想要喊多少' }[G.game] || '出牌中';
  const todo = again ? '同點，再擲一次！' : isRich() ? { buy: '要買這間店嗎？', up: '要加蓋嗎？', jail: '要付錢出來嗎？' }[s.phase] || '輪到你擲骰子！' : G.game === 'uno' && s.pending ? `輪到你！接招或吃 ${s.pending} 張` : { ghost: '輪到你抽牌！', memory: s.open?.length === 1 ? '再翻一張！' : '輪到你翻牌！', liar: s.last ? '要加碼還是抓？' : '輪到你先喊！' }[G.game] || '輪到你出牌！';
  const quiet = s.over || s.phase === 'show', key = quiet ? '' : `${s.turn}|${mine ? todo : p.name + doing}`;
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.className = 'turn' + (mine ? ' me' : '');
  el.style.setProperty('--p', SEAT_COLOR[s.turn]);
  el.innerHTML = quiet ? '' : `<span>${avatar(p.av)}${mine ? `<b>${todo}</b>` : `輪到 <b>${esc(p.name)}</b> ${doing}<i></i><i></i><i></i>`}</span>`;
}
const who = seat => `<span class="who-played">${avatar(G.seats[seat].av)}<b>${seat === G.me ? '你' : esc(G.seats[seat].name)}</b>`;
const from = seat => (seat === G.me ? 'me' : 'foe');
function midBig2(moved) {
  const s = G.st, l = s.last;
  $('.mid').innerHTML = l ? `<div class="pile ${moved && s.ev.seat === l.seat && s.ev.kind !== 'pass' ? 'pop ' + from(l.seat) : ''}">${l.cards.map(c => `<div class="card" role="img" aria-label="${label(c)}">${face(c)}</div>`).join('')}</div><p>${who(l.seat)} 出了${big2.TYPE_NAME[l.combo.type]}</span></p>${feed()}`
    : `<p class="free">${s.over ? '' : s.turn === G.me ? (s.must != null ? `你先出，要包含${label(s.must)}` : '你贏得這一輪，自由出牌！') : `${s.ev ? `${esc(G.seats[s.turn].name)} 贏得這一輪，自由出牌` : `${esc(G.seats[s.turn].name)} 先出牌`}`}</p>${feed()}`;
}
function midUno(moved) {
  const s = G.st, mine = s.turn === G.me && !s.over, can = mine && s.drawn == null;
  $('.mid').innerHTML = `<div class="decks"><button class="deck ${can && !s.hand.some(c => uno.playable(c, s)) ? 'go' : ''}" data-a="draw" ${can ? '' : 'disabled'} aria-label="抽牌，牌堆剩 ${s.deck} 張"><div class="card">${backFace(deck)}</div><span>${s.pending ? `吃 ${s.pending} 張` : '抽牌'}</span></button>
    <div class="top ${moved && ['play', 'action'].includes(s.ev.kind) ? 'pop ' + from(s.ev.seat) : ''}" style="--c:${UNO_COLOR[s.color]}"><div class="card" role="img" aria-label="${label(s.top)}">${face(s.top)}</div></div></div>
    ${s.by != null ? `<p>${who(s.by)} 出的</span></p>` : ''}<p class="now"><i style="background:${UNO_COLOR[s.color]}"></i>現在是${uno.COLORS[s.color]}<svg class="dir ${s.dir < 0 ? 'rev' : ''}" viewBox="0 0 24 24" role="img" aria-label="${s.dir > 0 ? '往右輪' : '往左輪'}"><path d="M4 12h15M13 6l6 6-6 6"/></svg></p>${feed()}`;
}
const dirArrow = d => `<svg class="dir ${d < 0 ? 'rev' : ''}" viewBox="0 0 24 24" role="img" aria-label="${d > 0 ? '往右輪' : '往左輪'}"><path d="M4 12h15M13 6l6 6-6 6"/></svg>`;
function midNine(moved) {
  const s = G.st, l = s.last, pct = Math.min(100, s.total / s.limit * 100);
  $('.mid').innerHTML = `<div class="ninebox"><div class="total ${pct > 85 ? 'hot' : pct > 60 ? 'warm' : ''}"><strong class="${moved ? 'bump' : ''}">${s.total}</strong><span>上限 ${s.limit}</span><div class="bar99"><i style="width:${pct}%"></i></div></div>
    ${l ? `<div class="lastcard ${moved && s.ev.kind !== 'caught' ? 'pop ' + from(l.seat) : ''}"><div class="card" role="img" aria-label="${cardName(l.card)}">${face(l.card)}</div></div>` : ''}</div>
    <p>${l ? `${who(l.seat)} ${esc(s.ev.kind === 'caught' ? '出的' : s.ev.txt)}</span>` : '從 0 開始加'}${dirArrow(s.dir)}</p>${feed()}`;
}
function midGhost(moved, mine) {
  const s = G.st, t = s.target, g = s.got;
  const told = g && !s.over ? (g.pair ? `<p class="told">${nameOf(g.by)}湊成一對 ${big2.RANKS[g.card >> 2]}，丟掉了</p>` : g.by === G.me ? `<p class="told">你抽到${cardName(g.card)}</p>` : `<p class="told">${nameOf(g.by)}抽走你的${cardName(g.card)}</p>`) : '';
  const n = t == null ? 0 : s.counts[t];
  $('.mid').innerHTML = `${g ? `<div class="gotcard ${moved ? 'pop ' + from(g.by) : ''}">${(g.pair ? s.pair.cards : [g.card]).map(c => `<div class="card" role="img" aria-label="${cardName(c)}">${face(c)}</div>`).join('')}</div>${told}` : ''}
    ${t == null ? '' : `<p>${mine ? `從${nameOf(t)}的手上抽一張` : `${nameOf(s.turn)}正在抽${nameOf(t)}的牌`}</p><div class="backs ${mine ? 'go' : ''}">${Array.from({ length: n }, (_, i) => `<button class="card" data-a="take" data-v="${i}" ${mine ? '' : 'disabled'} aria-label="抽第 ${i + 1} 張">${backFace(deck)}</button>`).join('')}</div>`}${feed()}`;
}
function midMemory(moved, mine) {
  const s = G.st, el = $('.mid');
  if (!$('.memo')) el.innerHTML = `<div class="memo">${s.tiles.map((_, i) => `<button class="flip" data-a="flip" data-v="${i}"></button>`).join('')}</div>`;
  app.querySelectorAll('.flip').forEach((b, i) => {
    const t = s.tiles[i], o = s.owner[i], key = `${t}|${o}`;
    b.disabled = !mine || o != null || (s.open.includes(i) && !s.miss);
    b.classList.toggle('miss', s.miss && s.open.includes(i));
    if (b.dataset.key === key) return;
    b.dataset.key = key;
    b.classList.toggle('open', t != null);
    b.classList.toggle('got', o != null);
    b.style.setProperty('--p', o != null ? SEAT_COLOR[o] : 'transparent');
    b.innerHTML = t == null ? '<span>?</span>' : petArt(deck, t) + (t === s.gold ? '<em>黃金</em>' : '');
    b.setAttribute('aria-label', t == null ? `第 ${i + 1} 張，蓋著` : `第 ${i + 1} 張，${[...deck.cast, ...deck.extra][t].name}`);
    b.classList.remove('turned'); void b.offsetWidth; b.classList.add('turned');
  });
}
function resetBid() {
  const s = G.st;
  if (s.phase !== 'bid') return;
  bid = s.last ? { q: s.last.q, f: s.last.f } : { q: 1, f: bid.f || 2 };
  while (!liar.valid(bid.q, bid.f, s) && bid.q < liar.totalDice(s)) bid.q++;
}
function midLiar(moved, mine) {
  const s = G.st, w = s.show, l = s.last, hit = d => liar.matches(d, w.f, s);
  if (w) {
    $('.mid').innerHTML = `<p class="told big">喊 ${w.q} 個 ${die(w.f)} 實際 <strong>${w.count}</strong> 個</p><ul class="reveal">${w.dice.map((ds, i) => (ds.length ? `<li>${avatar(G.seats[i].av)}<b>${nameOf(i)}</b><span>${ds.map(d => `<i class="${hit(d) ? 'hit' : ''}">${die(d)}</i>`).join('')}</span></li>` : '')).join('')}</ul>
      <p class="verdict">${w.count >= w.q ? `${nameOf(w.bidder)}沒有吹牛！` : `${nameOf(w.bidder)}吹牛被抓到！`}${nameOf(w.loser)}扣一條命</p>`;
    return;
  }
  $('.mid').innerHTML = `${l ? `<p>${who(l.seat)} 喊</span></p><div class="bidnow ${moved ? 'pop ' + from(l.seat) : ''}"><strong>${l.q}</strong> 個 ${die(l.f)}</div>` : `<p class="free">第 ${s.round} 輪，全場 ${liar.totalDice(s)} 顆骰子</p>`}
    ${s.dice.length ? `<div class="mydice"><small>你的骰子${s.twist === 'plain' ? '' : '（1 可以當任何點數）'}</small><div>${s.dice.map(die).join('')}</div></div>` : ''}
    ${mine ? `<div class="bidder"><button data-a="bq" data-v="-1" aria-label="少一個">−</button><strong>${bid.q} 個</strong><button data-a="bq" data-v="1" aria-label="多一個">＋</button></div><div class="faces" role="group" aria-label="選點數">${[2, 3, 4, 5, 6, 1].map(f => `<button data-a="bf" data-v="${f}" aria-pressed="${f === bid.f}">${die(f)}</button>`).join('')}</div>` : feed()}`;
}
function acts(mine) {
  const s = G.st, el = $('.acts');
  if (s.over) { el.innerHTML = ''; return; }
  if (G.game === 'memory') { el.innerHTML = ''; return; }
  if (G.game === 'ghost') { el.innerHTML = mine ? '<button class="btn sm main" data-a="lucky">隨便抽一張</button>' : ''; return; }
  if (G.game === 'liar') { el.innerHTML = mine && s.phase === 'bid' ? `<button class="btn sm hot still" data-a="open" ${s.last ? '' : 'disabled'}>抓吹牛！</button><button class="btn sm main" data-a="bid" ${liar.valid(bid.q, bid.f, s) ? '' : 'disabled'}>喊 ${bid.q} 個 ${bid.f}</button>` : ''; return; }
  if (G.game === 'nine') {
    const c = [...sel][0], none = !s.hand.some(x => nine.playable(x, s)), pm = c != null && nine.kindOf(c)[0] === '±', v = pm ? nine.kindOf(c).slice(1) : '';
    el.innerHTML = !mine ? '' : none ? '<button class="btn sm hot" data-a="bust">沒牌可出，認輸</button>' : pm ? `<button class="btn sm main" data-a="minus">減 ${v}</button><button class="btn sm main" data-a="play" ${nine.can(c, s) ? '' : 'disabled'}>加 ${v}</button>` : `<button class="btn sm main" data-a="play" ${c != null && nine.playable(c, s) ? '' : 'disabled'}>${c != null ? `出牌（${nine.tip(c)}）` : '選一張牌'}</button>`;
    return;
  }
  if (G.game === 'big2') {
    comboRow(mine);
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
// 大老二：自動列出手上的牌組，點一下選起來，再點換下一組
let combos = { key: '', list: [] };
function comboRow(mine) {
  const s = G.st, key = `${G.seed}|${s.ev?.n}|${s.hand.length}`;
  if (combos.key !== key) combos = { key, list: big2.groups(s.hand, s), at: {} };
  const cur = [...sel].sort((a, b) => a - b).join();
  $('.groups').innerHTML = combos.list.length ? combos.list.map(g => {
    const on = g.list.some(x => [...x.cards].sort((a, b) => a - b).join() === cur), ok = g.list.filter(x => x.ok).length;
    return `<button data-a="combo" data-v="${g.type}" aria-pressed="${on}" class="${g.type} ${mine && ok ? 'ok' : ''}">${big2.TYPE_NAME[g.type]}<b>${g.list.length}</b></button>`;
  }).join('') : '<span>這手牌沒有牌組，都是單張</span>';
}
function pickCombo(type) {
  const g = combos.list.find(x => x.type === type);
  if (!g) return;
  const i = combos.at[type] = ((combos.at[type] ?? -1) + 1) % g.list.length;
  sel = new Set(g.list[i].cards);
  refresh();
}
function sorted() {
  const s = G.st, h = [...s.hand];
  if (G.game === 'nine' || G.game === 'ghost') return h.sort((a, b) => a - b);
  if (G.game === 'uno') return h.sort((a, b) => a - b);
  return h.sort((a, b) => (sortBy === 'rank' ? big2.power(a, s.so) - big2.power(b, s.so) : s.so[a & 3] - s.so[b & 3] || a - b));
}
function hand(mine) {
  const el = $('.hand'), s = G.st, ids = sorted(), W = el.clientWidth, n = ids.length;
  if (!n && !el.children.length) { el.style.height = 0; return; }
  const cw = Math.round(Math.max(innerHeight < 620 ? 48 : 60, Math.min(G.game === 'big2' ? 96 : 116, W / Math.max(3.8, Math.min(n, 5.3)), innerHeight / (n > 9 ? 8 : 6.6)))), ch = Math.round(cw * 1.44);
  const max = Math.max(4, Math.floor((W - cw) / 31) + 1), rows = Math.max(1, Math.ceil(n / max)), per = Math.ceil(n / rows);
  const stepX = per > 1 ? Math.min(cw * 0.86, (W - cw) / (per - 1)) : 0, stepY = ch * (rows > 2 ? 0.42 : 0.5);
  el.style.height = (n ? ch + stepY * (rows - 1) : 0) + 'px';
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
      b.innerHTML = face(id) + (G.game === 'nine' ? `<span class="tip">${nine.tip(id)}</span>` : '');
      b.setAttribute('aria-label', cardName(id) + (G.game === 'nine' ? `，${nine.tip(id)}` : ''));
      b.style.animationDelay = (el.children.length && have.size + i > 0 && el.dataset.on ? 0 : i * 35) + 'ms';
    }
    const row = Math.floor(i / per), inRow = Math.min(per, n - row * per), x0 = (W - cw - stepX * (inRow - 1)) / 2;
    b.style.left = x0 + (i % per) * stepX + 'px';
    b.style.top = row * stepY + 'px';
    b.style.zIndex = i;
    b.setAttribute('aria-pressed', sel.has(id));
    b.classList.toggle('dim', mine && ((G.game === 'uno' && !uno.playable(id, s)) || (G.game === 'nine' && !nine.playable(id, s))));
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
  $('.over').innerHTML = `<div class="sheet"><h2>${s.over.loser === G.me ? '鬼牌在你手上！' : win ? '恭喜你贏了！' : `恭喜 ${esc(G.seats[w].name)} 獲勝！`}</h2>${win ? '<p class="note">太厲害了，今天手氣超旺！</p>' : ''}<ul class="feed cheers"></ul>
    <ul>${rows.map(({ p, i, d }) => `<li class="${i === w ? 'win' : ''}">${avatar(p.av)}<div class="info"><b>${esc(p.name)}${i === G.me ? '（你）' : ''}</b><div class="rest">${s.over.worth ? `<small>${s.out[i] ? '破產' : `總資產 $${s.over.worth[i]}，${s.counts[i]} 間店`}</small>` : s.over.note ? `<small>${s.over.note[i]}</small>` : s.hands[i].slice(0, 24).map(c => `<div class="card">${face(c)}</div>`).join('') || '<small>全部出完</small>'}</div></div>
      <div class="pts"><b class="${d < 0 ? 'neg' : ''}">${d > 0 ? '+' : ''}${d}</b><small>共 ${p.score}</small></div></li>`).join('')}</ul><div class="btns">${overBtns()}</div></div>`;
  drawCheers();
  if (win) confetti($('.over'));
}

// ---------- 大富翁 ----------
let walking = 0;
const spot = i => (i <= 6 ? [i, 0] : i <= 12 ? [6, i - 6] : i <= 18 ? [18 - i, 6] : [0, 24 - i]);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dayName = c => yi.STEMS[c.pillars[2][0]] + yi.ELEMENTS[c.day];
const elChip = (e, t = '') => `<b class="el" style="background:${EL_COLOR[e]}">${yi.ELEMENTS[e]}${t}</b>`;
const shopName = i => G.st.shops[B()[i].no];
const money = d => `${d > 0 ? '+' : '−'}$${Math.abs(d)}`;
// 棋盤中央的舞台：誰、走到哪、發生什麼、誰的錢變多變少
function stage(html, seat) { const el = $('.stage'); el.style.setProperty('--p', SEAT_COLOR[seat]); el.innerHTML = html; }
const face2 = (seat, i) => `<div class="cast"><figure>${avatar(G.seats[seat].av)}<figcaption>${nameOf(seat)}</figcaption></figure>${i == null ? '' : `<svg class="to" viewBox="0 0 24 24"><path d="M4 12h15M13 6l6 6-6 6"/></svg><figure class="place" ${B()[i].type === 'prop' ? `style="--g:${groupColor(B()[i])}"` : ''}>${tileArt(deck, B()[i], G.game === 'fate')}<figcaption>${B()[i].type === 'prop' ? shopName(i) : rich.LABELS[G.game][B()[i].type]}</figcaption></figure>`}</div>`;
function tellRich() {
  const s = G.st, ev = s.ev;
  if (!ev) return stage(`${face2(s.turn)}<p>${nameOf(s.turn)}先開始</p>`, s.turn);
  const h = ev.gua && yi.HEX[ev.gua.use], paid = ev.to != null && ev.to !== ev.seat ? `，給${nameOf(ev.to)}` : '';
  const gua = h ? `<div class="gua">${guaSvg(yi.HEX[ev.gua.from].lines, ev.gua.moving)}<div><strong>${h.full}</strong><span>${h.text}</span><small>${ev.gua.moving.length ? `${ev.gua.moving.length} 個動爻，變${yi.HEX[ev.gua.to].name}${ev.gua.use !== ev.gua.from ? '（看變卦）' : ''}` : '沒有動爻'}</small></div></div>` : '';
  stage(`${gua || face2(ev.seat, ev.path || ev.kind === 'action' ? s.pos[ev.seat] : null)}<p>${gua ? `${nameOf(ev.seat)}：` : ''}${esc(ev.txt)}${paid}</p>
    <div class="cash">${(ev.delta || []).map((d, i) => (d ? `<span class="${d > 0 ? 'plus' : 'minus'}">${nameOf(i)} ${money(d)}</span>` : '')).join('')}</div>`, ev.seat);
}
function recap(r) {
  const s = G.st, best = Math.max(...r.delta);
  splash(`<small>第 ${r.round} 輪結束</small><b>第 ${s.round} 輪開始${s.round === s.rounds ? '，最後一輪！' : ''}</b><ul>${r.delta.map((d, i) => `<li class="${s.out[i] ? 'gone' : ''}">${avatar(G.seats[i].av)}<span>${nameOf(i)}${d === best && d > 0 ? ' 賺最多' : ''}</span><em class="${d < 0 ? 'minus' : 'plus'}">${s.out[i] ? '破產' : d ? money(d) : '沒變'}</em></li>`).join('')}</ul>${s.charts ? `<p>${yi.gz(rich.liuNian(s))}年，${elChip(rich.inSeason(s), '當令')}</p>` : ''}`, 2700, 'recap');
}
async function richTable(fresh, old) {
  if (fresh) { walking = 0; $('.mid').innerHTML = ''; }
  const s = G.st, ev = s.ev, isNew = !fresh && ev && ev.n !== old.st.ev?.n, seed = G.seed;
  if (isNew && ev.path) {
    const run = walking = ev.n + 1, alive = () => walking === run && G?.seed === seed && G.t === 'game' && !!$('.board');
    // 棋子走完才更新錢和按鈕
    $('.acts').innerHTML = '';
    const box = $('.dice'), sum = ev.dice[0] + ev.dice[1];
    box.innerHTML = ev.dice.map(die).join('');
    box.classList.remove('roll'); void box.offsetWidth; box.classList.add('roll');
    app.querySelectorAll('.tile.here').forEach(t => t.classList.remove('here'));
    stage(`${face2(ev.seat)}<p>擲出 ${ev.dice.join(' ＋ ')}，走 ${sum} 格${ev.dice[0] === ev.dice[1] ? '（同點！）' : ''}</p>`, ev.seat);
    SFX.play();
    const t0 = performance.now(), total = walkTime(ev);
    await sleep(900);
    for (const at of ev.path) {
      if (!alive()) return;
      place(ev.seat, at);
      SFX.draw();
      await sleep(200);
    }
    await sleep(Math.max(100, Math.min(400, total - (performance.now() - t0))));
    if (!alive()) return;
    walking = 0;
  } else if (walking && !isNew) return; // 只是有人進出房間，等動畫跑完會一起更新
  else walking = 0;
  if (isNew) (SFX[ev.kind] || SFX.play)();
  draw(isNew);
  if (isNew) floatMoney(ev.delta);
  const now = G.st;
  if (isNew && ev.recap && !now.over) setTimeout(() => { if (G?.seed === seed && !G.st.over && G.t === 'game') recap(ev.recap); }, 1300);
  if (!now.over && now.turn === G.me && now.phase !== 'buy' && now.phase !== 'up' && (fresh || (isNew && (old.st.turn !== G.me || ev.path)))) cueTurn(fresh ? 2600 : ev.recap ? 4100 : 1300);
  showOver(fresh);
}
function floatMoney(delta) {
  delta?.forEach((d, i) => { if (d) $(`[data-seat="${i}"]`)?.insertAdjacentHTML('beforeend', `<span class="float ${d > 0 ? 'plus' : 'minus'}">${money(d)}</span>`); });
}
function place(seat, i) {
  const el = $(`.token[data-p="${seat}"]`), [x, y] = spot(i);
  if (el) { el.style.left = `${(x + 0.27 + (seat % 2) * 0.46) * 100 / 7}%`; el.style.top = `${(y + 0.27 + (seat >> 1) * 0.42) * 100 / 7}%`; }
}
function midRich() {
  const s = G.st;
  if (!$('.board')) {
    $('.mid').innerHTML = `<div class="board">${B().map((b, i) => { const [x, y] = spot(i); return `<button class="tile ${b.type}" data-a="tile" data-v="${i}" style="grid-area:${y + 1}/${x + 1};${b.type === 'prop' ? `--g:${groupColor(b)}` : ''}">${tileArt(deck, b, G.game === 'fate')}<span>${b.type === 'prop' ? shopName(i) : rich.LABELS[G.game][b.type]}</span><i></i>${b.el != null ? `<em>${yi.ELEMENTS[b.el]}</em>` : ''}</button>`; }).join('')}
      <div class="hub"><small></small><div class="dice">${(s.ev?.dice || [3, 5]).map(die).join('')}</div><div class="stage" aria-live="polite"></div>${s.charts ? '<button class="btn sm" data-a="chart">看命盤</button>' : ''}</div>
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
  app.querySelectorAll('.tile').forEach((el, i) => el.classList.toggle('here', !s.over && i === s.pos[(s.ev ?? s).seat ?? s.turn]));
  tellRich();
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
    : s.phase === 'jail' ? two(`付 $${rich.BAIL} 出來`, '休息一次', 'bail', 'rest', me$ >= rich.BAIL) : `<button class="btn sm main" data-a="rich" data-v="roll">${s.again ? '同點，再擲一次' : '擲骰子'}</button>`;
}
function tileInfo(i) {
  const b = B()[i], s = G.st;
  if (b.type !== 'prop') return openDlg(`<h2>${rich.LABELS[G.game][b.type]}</h2><p>${{ start: `經過就領 $${s.twist === 'bonus' ? 400 : 200}。`, chance: G.game === 'fate' ? '擲三枚銅錢六次，得一卦，照卦走。' : '抽一張機會卡，好壞看運氣。', jail: `路過沒事；被抓進來要付 $${rich.BAIL} 或休息一次。`, tax: `付 $${rich.TAX}。`, park: G.game === 'fate' ? '福德正神賜福，領 $80。' : '什麼事都不會發生，曬太陽。', gojail: G.game === 'fate' ? '直接去閉關。' : '直接被抓進禁閉室。', gift: '抽中 $50 到 $250。' }[b.type]}</p><button class="btn main" data-v="ok">知道了</button>`);
  const o = s.owner[i], at = lv => rich.rent(i, { ...s, level: s.level.map((l, k) => (k === i ? lv : l)) }, o === G.me ? null : G.me), om = rich.omens(i, s, o === G.me ? null : G.me);
  openDlg(`<div class="deed"><div class="card">${deedFace(deck, b, shopName(i))}</div><div><h2>${shopName(i)}</h2><p>${o != null ? `${esc(G.seats[o].name)}的店` : '還沒有人買'}</p><p>售價 $${rich.price(i, s, G.me)}，加蓋 $${rich.upCost(i, s)}</p>${b.el != null ? `<p>${elChip(b.el)} ${s.charts[G.me].like === b.el ? '你的喜用，八折。' : ''}${om.length ? `對你：${om.map(x => x.t).join('、')}` : ''}</p>` : ''}<ul>${[0, 1, 2, 3].map(l => `<li class="${o != null && s.level[i] === l ? 'cur' : ''}"><span>${l ? `加蓋 ${l} 層` : '空店面'}</span><b>$${at(l)}</b></li>`).join('')}</ul></div></div><button class="btn main" data-v="ok">關閉</button>`);
}

// ---------- 操作 ----------
function playNine(sign = 1) {
  const card = [...sel][0], seed = G.seed;
  if (card == null) return;
  if (nine.kindOf(card) !== 'point') return act({ k: 'play', card, sign });
  openDlg(`<h2>指定誰接著出？</h2><div class="emotes">${G.seats.map((p, i) => (i === G.me || G.st.out[i] ? '' : `<button class="btn" data-v="${i}">${esc(p.name)}</button>`)).join('')}</div>`, v => { if (G?.seed === seed) act({ k: 'play', card, to: +v }); });
}
function playSel() {
  if (G.game === 'nine') return playNine();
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
const refresh = () => {
  if (G.game === 'memory' || G.game === 'liar') return;
  const mine = G.st.turn === G.me && !G.st.over; acts(mine); hand(mine); };
function rules() {
  const g = G?.game || game, tw = G?.t === 'game' ? twistOf() : null;
  const RULES = {
    nine: `<p>輪流出一張牌往上加，不能超過 99。輪到你卻沒牌可出就出局，撐到最後的人贏。</p><ul><li><b>數字牌</b>：A 加 1，2、3、6、7、8、9 照數字加。</li><li><b>4</b>：迴轉。<b>5</b>：指定下一個人。<b>J</b>：跳過，不加。</li><li><b>10、Q</b>：加或減 10、20。<b>K</b>：直接頂到上限。</li><li><b>黑桃 A</b>：歸零。</li><li>出完會補一張，牌堆抽完就不補了；手牌用完也算出局。有人出局時數字不歸零。</li><li><b>算分</b>：每差一名多扣 5 分，扣的分都給冠軍。</li></ul>`,
    ghost: `<p>輪流從下一家手上抽一張，和自己的牌湊成一對就自動丟掉。手牌清空就安全，最後拿著鬼牌的人輸。</p><ul><li>點畫面中間蓋著的牌來抽，也可以按「隨便抽一張」。</li><li>抽到什麼，只有抽的人和被抽的人知道。</li><li><b>算分</b>：拿鬼牌的人扣 10 分，給第一個清空的人。</li></ul>`,
    memory: `<p>24 張牌裡藏著 12 對動物。一次翻兩張，一樣就得分，還能再翻一次。</p><ul><li>翻錯會蓋回去，記住位置，下次就是你的。</li><li>電腦也會記，但偶爾會忘記。</li><li><b>算分</b>：和第一名每差 1 分扣 2 分，都給第一名。</li></ul>`,
    liar: `<p>每個人只看得到自己的骰子。輪流喊「全場至少有幾個幾點」，一個比一個大；覺得上一個人吹牛就抓。</p><ul><li><b>怎麼算比較大</b>：個數多，或個數一樣但點數大。點數由小到大是 2、3、4、5、6、1。</li><li><b>1 點是萬用</b>，算點數時可以當任何點數。</li><li><b>抓吹牛</b>：全部打開來數。真的有那麼多，抓的人扣一條命；不夠，喊的人扣一條命。</li><li>命用完就出局，撐到最後的人贏。每差一名多扣 5 分。</li></ul>`,
  };
  const body = RULES[g] ? RULES[g] : g === 'fate' ? `<p>玩法和大富翁一樣：擲骰、買店、收過路費。多了八字、流年和易經卜卦。</p><ul>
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
    <li><b>算分</b>：剩幾張扣幾分，剩 10 張以上兩倍、13 張以上三倍；手上每留一張 2 再加倍。輸的分數都給贏家。</li><li><b>牌組列</b>：手牌上方會自動列出你有的同花順、鐵支、葫蘆等，點一下就選好，再點換下一組。亮起來的是現在能出的。</li></ul>`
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
  log: showLog, combo: pickCombo,
  minus: () => playNine(-1), bust: () => act({ k: 'bust' }),
  take: v => act({ k: 'take', i: +v }), lucky: () => act({ k: 'take', i: Math.floor(Math.random() * G.st.counts[G.st.target]) }),
  flip: v => act({ k: 'flip', i: +v }),
  open: () => act({ k: 'open' }), bid: () => act({ k: 'bid', ...bid }),
  bq(v) { bid.q = Math.max(1, Math.min(liar.totalDice(G.st), bid.q + +v)); midLiar(false, true); acts(true); },
  bf(v) { bid.f = +v; midLiar(false, true); acts(true); },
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
    else if (G.game === 'ghost') return;
    else if (sel.has(id)) { if (G.st.turn === G.me && (G.game === 'uno' ? uno.playable(id, G.st) : nine.kindOf(id)[0] !== '±' && nine.playable(id, G.st))) return playSel(); sel.clear(); } else sel = new Set([id]);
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
