// 連線：PeerJS（WebRTC 點對點）。房主的瀏覽器就是伺服器，公用的 PeerJS 服務只負責幫雙方牽線。
const PREFIX = 'maomao-cards-v1-';
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BEAT = 4000, DEAD = 20000;

let loading;
const lib = () => (loading ||= new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = new URL('../vendor/peerjs.min.js', import.meta.url);
  s.onload = ok;
  s.onerror = () => { loading = null; no(new Error('連線元件載入失敗')); };
  document.head.append(s);
}));
function opts() {
  // 只有在本機開發時，才能用 ?broker=埠號 指到自己的牽線伺服器
  const port = new URLSearchParams(location.search).get('broker');
  return port && ['localhost', '127.0.0.1'].includes(location.hostname) ? { host: location.hostname, port: +port, path: '/', debug: 1 } : { debug: 1 };
}
const msgOf = e => ({
  'peer-unavailable': '找不到這個房間，確認一下房號，或請房主重新開房',
  'browser-incompatible': '這個瀏覽器不支援連線對戰',
  network: '連不上牽線伺服器，請檢查網路', 'server-error': '牽線伺服器忙線中，等一下再試',
}[e?.type] || e?.message || '連線失敗');
const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map(b => ABC[b % 32]).join('');
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

const openPeer = id => new Promise((ok, no) => {
  const peer = id ? new window.Peer(id, opts()) : new window.Peer(opts());
  const t = setTimeout(() => { peer.destroy(); no(new Error('連不上牽線伺服器，請檢查網路')); }, 15000);
  peer.on('open', () => { clearTimeout(t); ok(peer); });
  peer.on('error', e => { clearTimeout(t); if (!peer.open) { peer.destroy(); no(e); } });
});

export async function host({ onHello, onMsg, onDrop }) {
  await lib();
  let peer, code;
  for (let i = 0; !peer; i++) {
    code = newCode();
    try { peer = await openPeer(PREFIX + code); } catch (e) { if (e.type !== 'unavailable-id' || i > 3) throw new Error(msgOf(e)); }
  }
  const links = new Map();
  const end = c => { if (links.delete(c)) onDrop(c); };
  peer.on('connection', c => {
    let ready = false;
    links.set(c, Date.now());
    c.on('data', m => {
      if (!m || typeof m !== 'object' || !links.has(c)) return;
      links.set(c, Date.now());
      if (m.t === 'ping') c.send({ t: 'pong' });
      else if (m.t === 'hello' && !ready) { ready = onHello(c, m); if (!ready) { c.send({ t: 'full' }); setTimeout(() => c.close(), 500); } }
      else if (m.t === 'bye') { links.delete(c); onDrop(c, true); c.close(); }
      else if (ready) onMsg(c, m);
    });
    c.on('close', () => end(c));
    c.on('error', () => end(c));
  });
  // 牽線伺服器斷了不影響已連上的人，但要接回去，新朋友才進得來
  peer.on('disconnected', () => setTimeout(() => { if (!peer.destroyed) peer.reconnect(); }, 2000));
  const beat = setInterval(() => { for (const [c, at] of links) if (Date.now() - at > DEAD) { c.close(); end(c); } }, BEAT);
  return { code, peer, close() { clearInterval(beat); peer.destroy(); } };
}

export async function join(code, hello, { onMsg, onState, onPeer }) {
  await lib();
  let peer, conn, beat, closed = false, tries = 0, welcomed = false;
  const stop = () => { closed = true; clearInterval(beat); peer?.destroy(); };
  const dial = async () => {
    peer = await openPeer();
    if (closed) return peer.destroy();
    onPeer(peer);
    await new Promise((ok, no) => {
      const t = setTimeout(() => no(new Error('連不到房主，可能是其中一方的網路擋住了點對點連線')), 20000);
      const fail = e => { clearTimeout(t); no(e); };
      peer.on('error', fail);
      const c = conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      let seen = Date.now();
      c.on('open', () => c.send({ t: 'hello', ...hello }));
      c.on('data', m => {
        seen = Date.now();
        if (!m || m.t === 'pong') return;
        if (m.t === 'full') { stop(); return fail(new Error('房間已經坐滿了')); }
        clearTimeout(t);
        welcomed = true;
        tries = 0;
        ok();
        onMsg(m);
      });
      c.on('error', fail);
      const lost = () => { if (c === conn && !closed) { conn = null; clearInterval(beat); if (welcomed) retry(); else fail(new Error('房主把連線關閉了')); } };
      c.on('close', lost);
      clearInterval(beat);
      beat = setInterval(() => {
        if (!c.open) return;
        if (Date.now() - seen > DEAD) { c.close(); return lost(); }
        c.send({ t: 'ping' });
      }, BEAT);
    });
  };
  const retry = async () => {
    if (closed) return;
    if (++tries > 6) { stop(); return onState('lost'); }
    onState('retry');
    peer.destroy();
    await new Promise(r => setTimeout(r, 1500 * tries));
    if (closed) return;
    try { await dial(); if (!closed) onState('ok'); } catch { retry(); }
  };
  try { await dial(); } catch (e) { stop(); throw new Error(msgOf(e)); }
  return {
    send(m) { if (conn?.open) conn.send(m); },
    close() { closed = true; if (conn?.open) conn.send({ t: 'bye' }); clearInterval(beat); setTimeout(() => peer.destroy(), 300); },
  };
}
