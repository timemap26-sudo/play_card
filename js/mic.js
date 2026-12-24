// 真人語音：開麥的人直接把聲音傳給房裡每個真人（WebRTC），不經過房主轉送，也不錄音。
// 每通都是單向的，沒開麥的人只聽不說。
let peer = null, stream = null, ids = [], ac = null, meter = null;
const outs = new Map(), ins = new Map(), muted = new Set();

const listen = s => {
  try {
    ac ||= new AudioContext();
    if (ac.state === 'suspended') ac.resume();
    const a = ac.createAnalyser();
    a.fftSize = 512;
    ac.createMediaStreamSource(s).connect(a);
    return a;
  } catch { return null; }
};
const loud = a => {
  if (!a) return false;
  const d = new Uint8Array(a.fftSize);
  a.getByteTimeDomainData(d);
  return Math.sqrt(d.reduce((t, x) => t + (x - 128) ** 2, 0) / d.length) > 4;
};
let own = null;

function dropIn(id) {
  const x = ins.get(id);
  if (!x) return;
  ins.delete(id);
  x.audio.srcObject = null;
  x.call.close();
}
function answer(call, tries = 0) {
  // 只接同一個房間的人；名單可能比電話晚一點到，所以稍等再看
  if (!ids.includes(call.peer)) return tries < 6 ? setTimeout(answer, 500, call, tries + 1) : call.close();
  dropIn(call.peer);
  const x = { call, audio: new Audio(), level: null };
  x.audio.autoplay = true;
  x.audio.muted = muted.has(call.peer);
  ins.set(call.peer, x);
  call.on('stream', s => {
    if (x.audio.srcObject === s) return;
    x.audio.srcObject = s;
    x.audio.play().catch(() => {}); // 被瀏覽器擋下時，下次點畫面再播
    x.level = listen(s);
  });
  const gone = () => { if (ins.get(call.peer) === x) dropIn(call.peer); };
  call.on('close', gone);
  call.on('error', gone);
  call.answer();
}
function dial(id, tries = 0) {
  if (!stream || !peer?.open || outs.has(id) || !ids.includes(id)) return;
  const call = peer.call(id, stream);
  if (!call) return;
  outs.set(id, call);
  const gone = () => {
    if (outs.get(id) !== call) return;
    outs.delete(id);
    if (tries < 4) setTimeout(dial, 2000 * (tries + 1), id, tries + 1);
  };
  call.on('close', gone);
  call.on('error', gone);
}
export const isOn = () => !!stream;
export function attach(p) {
  // 重新連線會換一個 peer，舊的通話全部作廢
  [...outs.values()].forEach(c => c.close());
  outs.clear();
  [...ins.keys()].forEach(dropIn);
  peer = p;
  p.on('call', c => answer(c));
}
export function update(list) {
  ids = list.filter(id => id && id !== peer?.id);
  for (const [id, c] of [...outs]) if (!ids.includes(id)) { outs.delete(id); c.close(); }
  for (const id of [...ins.keys()]) if (!ids.includes(id)) dropIn(id);
  ids.forEach(id => dial(id));
}
export async function start() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('這個瀏覽器不能用麥克風，請改用 Safari 或 Chrome 開啟');
  let s;
  try { s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e) {
    throw new Error(e.name === 'NotFoundError' ? '找不到麥克風' : e.name === 'NotAllowedError' ? '麥克風沒有開放，請到瀏覽器設定允許這個網站使用' : '麥克風打不開，可能正被其他程式使用');
  }
  if (!peer) { s.getTracks().forEach(t => t.stop()); return; } // 等授權時已經離開房間
  stream = s;
  own = listen(s);
  ids.forEach(id => dial(id));
}
export function stop() {
  stream?.getTracks().forEach(t => t.stop());
  stream = own = null;
  const calls = [...outs.values()];
  outs.clear();
  calls.forEach(c => c.close());
}
export function close() {
  stop();
  [...ins.keys()].forEach(dropIn);
  muted.clear();
  ids = [];
  peer = null;
}
export const isMuted = id => muted.has(id);
export function mute(id) {
  if (muted.has(id)) muted.delete(id); else muted.add(id);
  const x = ins.get(id);
  if (x) x.audio.muted = muted.has(id);
}
export const resume = () => { if (ac?.state === 'suspended') ac.resume(); ins.forEach(x => { if (x.audio.paused && x.audio.srcObject) x.audio.play().catch(() => {}); }); };
// 定時回報誰正在講話；id 為 null 代表自己
export function onTalking(f) {
  clearInterval(meter);
  meter = setInterval(() => {
    if (!stream && !ins.size) return;
    if (stream) f(null, loud(own));
    ins.forEach((x, id) => f(id, !x.audio.muted && loud(x.level)));
  }, 160);
}
