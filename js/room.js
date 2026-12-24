// 房主端：保管完整牌局、驗證動作、開電腦玩家，並只把「你看得到的」傳給每個人。
import * as big2 from './big2.js';
import * as uno from './uno.js';
import * as rich from './rich.js';
import * as fate from './fate.js';
import * as nine from './nine.js';
import * as ghost from './ghost.js';
import * as memory from './memory.js';
import * as liar from './liar.js';
import { banter } from './banter.js';
import { newSeed, secure, shuffle } from './rng.js';

export const GAMES = { big2, uno, rich, fate, nine, ghost, memory, liar };
export const EMOTES = ['好牌！', '哈哈哈', '快點啦～', '救命啊', '嗚嗚嗚', '再來一局！', '就這樣？', '你完蛋了', '承讓承讓', '生日快樂！'];
const BOT_NAMES = ['麻糬', '布丁', '豆花', '芋圓', '湯圓', '鬆餅', '可可', '年糕', '仙草', '奶蓋', '車輪餅', '地瓜球'];
const TURN_MS = 45000;
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, n);

// 擲骰加棋子走完要多久，和 app.js 的動畫一致
export const walkTime = ev => 1300 + ev.path.length * 210;

export class Room {
  constructor({ code = null, hostId = null, me, game = 'big2', emit, turnMs = TURN_MS, speed = 1 }) {
    Object.assign(this, { code, hostId, game, emit, turnMs, speed, twist: true, state: null, phase: 'lobby', round: 0, timers: new Set(), talks: new Set(), deadline: 0 });
    this.names = shuffle(BOT_NAMES);
    this.seats = [this.human(me)];
    this.resize(4);
  }
  human({ name, av, token, conn = null }) {
    return { kind: 'human', name: clean(name, 10) || '玩家', av: av >>> 0, token, conn, off: false, mic: false, score: 0, emoteAt: 0 };
  }
  bot() {
    const name = this.names.shift();
    this.names.push(name);
    return { kind: 'bot', name, av: newSeed(), score: 0 };
  }
  resize(n) {
    const g = GAMES[this.game], humans = this.seats.filter(s => s.kind === 'human').length;
    n = Math.max(g.MIN, humans, Math.min(g.MAX, n | 0));
    while (this.seats.length < n) this.seats.push(this.bot());
    while (this.seats.length > n) this.seats.splice(this.seats.findLastIndex(s => s.kind === 'bot'), 1);
  }
  // ---- 房主設定 ----
  setGame(game) {
    if (this.phase !== 'lobby' || !GAMES[game]) return;
    if (this.seats.filter(s => s.kind === 'human').length > GAMES[game].MAX) return this.emit(this.seats[0], { t: 'err', m: `這個遊戲最多 ${GAMES[game].MAX} 人` });
    this.game = game;
    this.resetScores();
    this.resize(this.seats.length);
    this.sync();
  }
  setSize(n) { if (this.phase === 'lobby') { this.resize(n); this.resetScores(); this.sync(); } }
  setTwist(on) { if (this.phase === 'lobby') { this.twist = !!on; this.sync(); } }
  resetScores() { this.seats.forEach(s => { s.score = 0; }); this.round = 0; }
  // ---- 進出 ----
  join(conn, msg) {
    const token = clean(msg.token, 40);
    if (!token) return false;
    let seat = this.seats.find(s => s.token === token && s.conn);
    if (seat) {
      const old = seat.conn;
      seat.conn = conn;
      seat.off = false;
      seat.mic = false; // 重連後由對方重新回報
      if (old !== conn) old.close();
    } else {
      const who = this.human({ ...msg, token, conn });
      const i = this.seats.findIndex(s => s.kind === 'bot');
      if (i >= 0) { who.score = this.seats[i].score; this.seats[i] = who; } else if (this.phase === 'lobby' && this.seats.length < GAMES[this.game].MAX) this.seats.push(who); else return false;
      seat = who;
      this.toast(`${who.name} 加入了`);
    }
    this.schedule();
    this.sync();
    return true;
  }
  drop(conn, forGood = false) {
    const i = this.seats.findIndex(s => s.conn === conn);
    if (i < 0) return;
    const s = this.seats[i];
    if (forGood || this.phase === 'lobby') this.seats[i] = { ...this.bot(), score: s.score };
    else { s.off = true; s.mic = false; }
    this.toast(forGood || this.phase === 'lobby' ? `${s.name} 離開了，電腦補位` : `${s.name} 斷線了，電腦先代打`);
    this.schedule();
    this.sync();
  }
  // ---- 牌局 ----
  start() {
    if (this.phase === 'play') return;
    this.seats.forEach((s, i) => { if (s.off) this.seats[i] = { ...this.bot(), score: s.score }; });
    const g = GAMES[this.game], prev = this.state?.twist;
    let twist = 'none';
    if (this.twist) do twist = g.randomTwist(secure); while (twist === prev);
    this.state = g.create(this.seats.length, { twist });
    this.seed = newSeed();
    this.round++;
    this.phase = 'play';
    this.deadline = 0;
    this.schedule(2600);
    this.sync();
  }
  lobby() {
    this.clear();
    this.hush();
    this.phase = 'lobby';
    this.seats.forEach((s, i) => { if (s.off) this.seats[i] = { ...this.bot(), score: s.score }; });
    this.state = null;
    this.sync();
  }
  act(i, a) {
    if (this.phase !== 'play' || !a || typeof a !== 'object') return;
    const s = this.state, err = GAMES[this.game].act(s, i, a);
    if (err) return this.emit(this.seats[i], { t: 'err', m: err });
    if (s.over) {
      this.phase = 'over';
      this.seats.forEach((p, k) => { p.score += s.over.delta[k]; });
      this.clear();
    }
    // 喊 UNO、抓人不會重置目前玩家的倒數
    if (a.k !== 'uno' && a.k !== 'catch') this.deadline = 0;
    this.chat(s);
    this.schedule(); // 先排好倒數，再把剩餘時間一起送出去
    this.sync();
  }
  // 電腦對手的嗆聲：等動畫跑完再開口，不影響牌局進行
  chat(s) {
    const hit = s.over && this.seats[s.over.winner].kind === 'human' ? { k: 'congrats', to: s.over.winner } : s.over ? { k: 'win', by: s.over.winner, to: this.seats.map((_, i) => i).filter(i => i !== s.over.winner)[Math.floor(secure() * (this.seats.length - 1))] } : s.hit;
    if (!hit) return;
    this.hush();
    const wait = s.ev?.path ? walkTime(s.ev) : 0;
    for (const l of banter(hit, this.seats, q => q.kind === 'bot' || q.off)) {
      const t = setTimeout(() => { this.talks.delete(t); if (this.state === s) this.all({ t: 'say', seat: l.seat, txt: l.txt }); }, (wait + l.at) * this.speed);
      this.talks.add(t);
    }
    if (hit.k === 'birthday') this.all({ t: 'party', wait });
  }
  hush() { this.talks.forEach(clearTimeout); this.talks.clear(); }
  emote(i, n) {
    const s = this.seats[i], now = Date.now();
    if (!EMOTES[n] || now - s.emoteAt < 900) return;
    s.emoteAt = now;
    this.all({ t: 'emote', seat: i, i: n });
  }
  fromConn(conn, m) {
    const i = this.seats.findIndex(s => s.conn === conn);
    if (i < 0) return;
    if (m.t === 'act') this.act(i, m.a);
    else if (m.t === 'emote') this.emote(i, m.i);
    else if (m.t === 'mic') this.setMic(i, m.on);
  }
  setMic(i, on) { const s = this.seats[i]; if (s.mic !== !!on) { s.mic = !!on; this.sync(); } }
  after(ms, f) { const t = setTimeout(() => { this.timers.delete(t); f(); }, ms * this.speed); this.timers.add(t); }
  clear() { this.timers.forEach(clearTimeout); this.timers.clear(); }
  schedule(extra = 0) {
    this.clear();
    if (this.phase !== 'play') return;
    const s = this.state, g = GAMES[this.game], i = s.turn, p = this.seats[i], auto = q => q.kind === 'bot' || q.off;
    const go = () => {
      const a = g.bot(s, i);
      if (this.game === 'uno' && a.k === 'play' && s.hands[i].length === 2 && !s.called[i] && secure() < 0.8) this.act(i, { k: 'uno' });
      this.act(i, a);
    };
    // 大富翁要等棋子走完，才輪到下一個動作
    if (s.ev?.path) extra += walkTime(s.ev) + (s.ev.gua ? 2200 : 0);
    extra += s.ev?.hold || 0; // 讓大家看清楚剛剛發生什麼
    if (s.phase === 'show') { this.deadline = 0; return this.after(6500, () => this.act(i, { k: 'next' })); } // 吹牛開骰，看完自動下一輪
    const open = this.game === 'uno' && s.vuln != null;
    if (open) {
      const cop = this.seats.findIndex((q, k) => auto(q) && k !== s.vuln);
      if (cop >= 0 && secure() < 0.55) this.after(2300 + secure() * 900, () => this.act(cop, { k: 'catch' }));
    }
    if (auto(p)) { this.deadline = 0; this.after(extra + (open ? 3400 : 900) + secure() * 900, go); } else if (this.code) {
      this.deadline ||= Date.now() + extra + this.turnMs;
      this.after((this.deadline - Date.now()) / this.speed, () => { this.toast(`${p.name} 想太久，電腦幫忙出`); go(); });
    }
  }
  // ---- 廣播 ----
  all(m) { this.seats.forEach(s => { if (s.kind === 'human' && !s.off) this.emit(s, m); }); }
  toast(m) { this.all({ t: 'toast', m }); }
  sync() {
    const seats = this.seats.map(({ kind, name, av, score, off, mic }) => ({ kind, name, av, score, off: !!off, mic: !!mic }));
    // 真人的連線代號，讓大家可以直接通話
    const ids = this.code ? this.seats.map((s, i) => (s.kind === 'human' && !s.off ? (i ? s.conn.peer : this.hostId) : null)) : [];
    this.seats.forEach((s, me) => {
      if (s.kind !== 'human' || s.off) return;
      const base = { me, host: me === 0, code: this.code, ids, game: this.game, seats, twist: this.twist };
      this.emit(s, this.phase === 'lobby' ? { t: 'lobby', ...base } : {
        t: 'game', ...base, seed: this.seed, round: this.round, left: this.deadline ? this.deadline - Date.now() : 0, total: this.turnMs, st: GAMES[this.game].view(this.state, me),
      });
    });
  }
  // 真正的連線由 net 的 close() 稍後關掉，讓這則通知來得及送達
  destroy() { this.clear(); this.hush(); this.phase = 'closed'; this.seats.forEach(s => { if (s.conn && !s.off) this.emit(s, { t: 'closed' }); }); }
}
