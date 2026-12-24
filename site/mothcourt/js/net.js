// Phones talk straight to each other (WebRTC). The free PeerJS broker only introduces them.
const PREFIX = 'mothcourt-2-', ABC = 'BCDFGHJKLMNPQRSTVWXZ';
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
let loading;
function lib() { return loading ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/peerjs.min.js'; s.onload = () => ok(window.Peer); s.onerror = () => { loading = null; no(new Error('offline')); }; document.head.append(s); }); }
const opts = () => ({ debug: 0, ...(window.MC_PEER || {}) });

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
  peer.on('disconnected', () => { if (!shut) setTimeout(() => { if (!shut && !peer.destroyed) try { peer.reconnect(); } catch {} }, 1500); });
  peer.on('error', e => { if (!['peer-unavailable', 'network', 'disconnected'].includes(e.type)) onTrouble?.(e.type); });
  const watch = setInterval(() => { const now = performance.now(); for (const [c, t] of conns) if (now - t > 9000) drop(c); }, 1500);
  return { code, count: () => conns.size,
    awake() { for (const c of conns.keys()) conns.set(c, performance.now()); }, // after this phone was asleep, give everyone a fresh start
    send(c, d) { if (c.open) try { c.send(d); } catch {} },
    // skip a phone whose line is backed up: the next snapshot replaces this one anyway
    all(d, skippable) { for (const c of conns.keys()) if (c.open && !(skippable && c.dataChannel?.bufferedAmount > 60000)) try { c.send(d); } catch {} },
    close() { shut = true; clearInterval(watch); for (const c of conns.keys()) try { c.close(); } catch {} setTimeout(() => peer.destroy(), 150); } };
}

export async function joinRoom(code, { onMessage, onLost }) {
  const Peer = await lib(), peer = new Peer(opts());
  const conn = await new Promise((ok, no) => {
    const t = setTimeout(() => { peer.destroy(); no(new Error('timeout')); }, 15000), fail = e => { clearTimeout(t); peer.destroy(); no(new Error(e.type || 'network')); };
    peer.on('error', fail);
    peer.on('open', () => { const c = peer.connect(PREFIX + code, { reliable: false, serialization: 'json' }); c.on('open', () => { clearTimeout(t); peer.off('error', fail); peer.on('error', () => {}); ok(c); }); });
  });
  let last = performance.now(), done = false;
  const lost = () => { if (done) return; done = true; clearInterval(watch); peer.destroy(); onLost(); };
  conn.on('data', d => { last = performance.now(); if (!done && d && typeof d === 'object') onMessage(d); }); conn.on('close', lost); conn.on('error', lost);
  const watch = setInterval(() => { if (performance.now() - last > 12000) lost(); }, 1000);
  return { quiet: () => performance.now() - last, send(d) { if (conn.open) try { conn.send(d); } catch {} }, close() { done = true; clearInterval(watch); try { conn.close(); } catch {} setTimeout(() => peer.destroy(), 150); } };
}
