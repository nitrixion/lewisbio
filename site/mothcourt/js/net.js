// Phones talk straight to each other (WebRTC). The free PeerJS broker only introduces them.
// If they can't reach each other, relay.js carries the messages instead.
import { relayHost, relayJoin } from './relay.js';
const PREFIX = 'mothcourt-4-', ABC = 'BCDFGHJKLMNPQRSTVWXZ';
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
let loading;
function lib() { return loading ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/peerjs.min.js'; s.onload = () => ok(window.Peer); s.onerror = () => { loading = null; no(new Error('offline')); }; document.head.append(s); }); }
// PeerJS's own default list still names relay servers that no longer exist, so give our own
const opts = () => ({ debug: 0, config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }] }, ...(window.MC_PEER || {}) });

export async function openRoom({ onJoin, onMessage, onLeave, onTrouble }) {
  const Peer = await lib(); let peer, code;
  for (let tries = 0; ; tries++) {
    code = Array.from({ length: 4 }, () => ABC[Math.random() * ABC.length | 0]).join('');
    peer = new Peer(PREFIX + code, opts());
    const err = await new Promise(ok => { const t = setTimeout(() => ok('timeout'), 12000); peer.once('open', () => { clearTimeout(t); ok(null); }); peer.once('error', e => { clearTimeout(t); ok(e.type); }); });
    if (!err) break; peer.destroy(); if (err !== 'unavailable-id' || tries > 4) throw new Error(err);
  }
  const conns = new Map(); let shut = false;
  const drop = c => { if (!conns.has(c)) return; conns.delete(c); try { c.close(); } catch {} onLeave(c); };
  peer.on('connection', c => {
    c.on('open', () => { conns.set(c, performance.now()); onJoin(c); });
    c.on('data', d => { if (!conns.has(c)) return; conns.set(c, performance.now()); if (d && typeof d === 'object') onMessage(c, d); });
    c.on('close', () => drop(c)); c.on('error', () => drop(c));
  });
  const heard = (c, d) => { if (!conns.has(c)) return; conns.set(c, performance.now()); onMessage(c, d); };
  const relay = relayHost(code, { onOpen: c => { conns.set(c, performance.now()); onJoin(c); }, onData: heard });
  peer.on('disconnected', () => { if (!shut) setTimeout(() => { if (!shut && !peer.destroyed) try { peer.reconnect(); } catch {} }, 1500); });
  peer.on('error', e => { if (!['peer-unavailable', 'network', 'disconnected'].includes(e.type)) onTrouble?.(e.type); });
  const watch = setInterval(() => { const now = performance.now(); for (const [c, t] of conns) if (now - t > 9000) drop(c); }, 1500);
  return { code, count: () => conns.size,
    awake() { for (const c of conns.keys()) conns.set(c, performance.now()); }, // after this phone was asleep, give everyone a fresh start
    send(c, d) { if (c.open) try { c.send(d); } catch {} },
    // skip a phone whose line is backed up: the next snapshot replaces this one anyway
    all(d, skippable) { relay.all(d, skippable); for (const c of conns.keys()) if (c.open && !('relay' in c) && !(skippable && c.dataChannel?.bufferedAmount > 60000)) try { c.send(d); } catch {} },
    close() { shut = true; clearInterval(watch); for (const c of conns.keys()) try { c.close(); } catch {} setTimeout(() => { relay.close(); peer.destroy(); }, 150); } };
}

// Try the direct route first. If it isn't up after a few seconds, or fails, try the relay as well; whichever opens first is used.
function direct(code, Peer) {
  const peer = new Peer(opts()); let off = false;
  const done = new Promise((ok, no) => {
    peer.on('error', e => { if (!off) no(new Error(e.type || 'network')); });
    peer.on('open', () => { if (off) return; const c = peer.connect(PREFIX + code, { reliable: false, serialization: 'json' }); c.on('open', () => { if (off) return; ok({ relay: false, get open() { return c.open; }, send: d => c.send(d), close() { try { c.close(); } catch {} setTimeout(() => peer.destroy(), 150); }, listen(on, gone) { c.on('data', on); c.on('close', gone); c.on('error', gone); } }); }); c.on('error', () => no(new Error('no-route'))); });
  });
  return { done, cancel() { off = true; peer.destroy(); } };
}
export async function joinRoom(code, { onMessage, onLost, onStage }) {
  const conn = await new Promise((ok, no) => {
    let a = null, b = null, over = false, why = '', bWhy = ''; const all = setTimeout(() => end(null), 22000), second = setTimeout(tryRelay, 5000);
    function end(c) { if (over) { c?.close(); return; } over = true; clearTimeout(all); clearTimeout(second); if (c) { (c.relay ? a : b)?.cancel(); ok(c); } else { a?.cancel(); b?.cancel(); no(Object.assign(new Error(why === 'peer-unavailable' && bWhy !== 'relay-down' ? why : 'no-route'), { detail: [why || 'direct-timeout', bWhy || 'relay-timeout'].join(', ') })); } }
    function tryRelay() { if (over || b) return; clearTimeout(second); onStage?.('relay'); b = relayJoin(code, why === 'peer-unavailable' ? 4500 : 9000); b.done.then(c => { c.listen = (on, gone) => { c.on = on; c.gone = gone; }; end(c); }, e => { bWhy = e.message; if (why) end(null); }); }
    lib().then(Peer => { if (over) return; a = direct(code, Peer); a.done.then(end, e => { why = e.message; if (bWhy) end(null); else if (b && why === 'peer-unavailable') setTimeout(() => { bWhy ||= 'relay-no-host'; end(null); }, 3500); else tryRelay(); }); }, () => { why = 'offline'; tryRelay(); });
  });
  let last = performance.now(), done = false;
  const lost = () => { if (done) return; done = true; clearInterval(watch); conn.close(); onLost(); };
  const watch = setInterval(() => { if (performance.now() - last > 12000) lost(); }, 1000);
  conn.listen(d => { last = performance.now(); if (!done && d && typeof d === 'object') onMessage(d); }, lost);
  return { relayed: conn.relay, quiet: () => performance.now() - last, send(d) { if (conn.open) try { conn.send(d); } catch {} }, close() { done = true; clearInterval(watch); conn.close(); } };
}
