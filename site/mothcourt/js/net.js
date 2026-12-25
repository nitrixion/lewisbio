// Phones talk straight to each other (WebRTC). The free PeerJS broker only introduces them.
// If they can't reach each other, relay.js carries the messages instead.
import { relayHost, relayJoin } from './relay.js';
const PREFIX = 'mothcourt-5-', ABC = 'BCDFGHJKLMNPQRSTVWXZ';
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
// a short diary of what the connection did, for when something goes wrong; route types only, never addresses
const diary = [], born = performance.now(); let who = 0;
const note = t => { diary.push(((performance.now() - born) / 1000).toFixed(1) + 's ' + t); if (diary.length > 80) diary.shift(); };
export const netReport = () => ['Moth Court connection report', navigator.userAgent, ...diary].join('\n');
function watchIce(c, name) { const pc = c.peerConnection; if (!pc) return; pc.addEventListener('iceconnectionstatechange', () => note(name + ' route ' + pc.iceConnectionState));
  pc.getStats?.().then(st => { for (const r of st.values()) if (r.type === 'candidate-pair' && (r.nominated || r.selected) && r.state === 'succeeded') return note(`${name} path ${st.get(r.localCandidateId)?.candidateType} to ${st.get(r.remoteCandidateId)?.candidateType}`); }).catch(() => {}); }
// Moves and pictures go down a second, "fast" lane that drops late messages instead of queueing them up behind a Wi-Fi hiccup.
function fastLane(c, onData) { try { const f = c.peerConnection.createDataChannel('fast', { negotiated: true, id: 200, ordered: false, maxRetransmits: 0 }); f.onmessage = e => { let d; try { d = JSON.parse(e.data); } catch { return; } if (d && typeof d === 'object') onData(d); }; c.fast = f; } catch { note('no fast lane'); } }
function sendFast(c, d, text) { const f = c.fast; if (f?.readyState === 'open') { if (f.bufferedAmount < 6000) try { f.send(text || JSON.stringify(d)); } catch {} } else if (c.open && !(c.dataChannel?.bufferedAmount > 6000)) try { c.send(d); } catch {} }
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
  const drop = (c, why) => { if (!conns.has(c)) return; conns.delete(c); note(`${c.tag} dropped: ${why || 'closed'}`); try { c.close(); } catch {} onLeave(c); };
  peer.on('connection', c => {
    c.on('open', () => { c.tag = 'phone ' + ++who; note(c.tag + ' in, direct'); watchIce(c, c.tag); fastLane(c, d => heard(c, d)); conns.set(c, performance.now()); onJoin(c); });
    c.on('data', d => { if (!conns.has(c)) return; conns.set(c, performance.now()); if (d && typeof d === 'object') onMessage(c, d); });
    c.on('close', () => drop(c, 'closed')); c.on('error', e => drop(c, e.type || 'error'));
  });
  const heard = (c, d) => { if (!conns.has(c)) return; conns.set(c, performance.now()); onMessage(c, d); };
  const relay = relayHost(code, { onOpen: c => { c.tag = 'phone ' + ++who; note(c.tag + ' in, relay'); conns.set(c, performance.now()); onJoin(c); }, onData: heard });
  note('room open'); peer.on('open', () => note('introducer back'));
  peer.on('disconnected', () => { note('introducer lost'); if (!shut) setTimeout(() => { if (!shut && !peer.destroyed) try { peer.reconnect(); } catch {} }, 1500); });
  peer.on('error', e => { if (!['peer-unavailable', 'network', 'disconnected'].includes(e.type)) onTrouble?.(e.type); });
  const watch = setInterval(() => { const now = performance.now(); for (const [c, t] of conns) if (now - t > 9000) drop(c, 'silent 9s'); }, 1500);
  return { code, count: () => conns.size,
    awake() { for (const c of conns.keys()) conns.set(c, performance.now()); }, // after this phone was asleep, give everyone a fresh start
    send(c, d) { if (c.open) try { c.send(d); } catch {} },
    // skip a phone whose line is backed up: the next snapshot replaces this one anyway
    all(d, skippable) { relay.all(d, skippable); const text = skippable && JSON.stringify(d); if (skippable) { for (const c of conns.keys()) if (!('relay' in c)) sendFast(c, d, text); return; } for (const c of conns.keys()) if (c.open && !('relay' in c)) try { c.send(d); } catch {} },
    drop: c => drop(c, 'replaced by a newer connection'),
    close() { shut = true; clearInterval(watch); this.all({ t: 'over' }); setTimeout(() => { for (const c of conns.keys()) try { c.close(); } catch {} }, 250); setTimeout(() => { relay.close(); peer.destroy(); }, 450); } };
}

function direct(code, Peer) {
  const peer = new Peer(opts()); let off = false;
  const done = new Promise((ok, no) => {
    peer.on('error', e => { if (!off) no(new Error(e.type || 'network')); });
    peer.on('open', () => { if (off) return; const c = peer.connect(PREFIX + code, { reliable: false, serialization: 'json' }); c.on('open', () => { if (off) return; watchIce(c, 'direct'); let hear = null; fastLane(c, d => hear?.(d)); ok({ relay: false, sendFast: d => sendFast(c, d), get open() { return c.open; }, send: d => c.send(d), close() { try { c.close(); } catch {} setTimeout(() => peer.destroy(), 150); }, listen(on, gone) { hear = on; c.on('data', on); c.on('close', gone); c.on('error', gone); } }); }); c.on('error', () => no(new Error('no-route'))); });
  });
  return { done, cancel() { off = true; peer.destroy(); } };
}
// Try the direct route, and the relay too if that isn't up quickly. Whichever opens first is used. `both`: don't wait, go for speed.
function dial(code, both, onStage) {
  let a = null, b = null, over = false, why = '', bWhy = '', ok, no; const done = new Promise((y, n) => { ok = y; no = n; });
  const all = setTimeout(() => end(null), 22000), second = setTimeout(tryRelay, both ? 0 : 3500);
  function stop() { over = true; clearTimeout(all); clearTimeout(second); }
  function end(c) { if (over) { c?.close(); return; } stop(); if (c) { (c.relay ? a : b)?.cancel(); ok(c); } else { a?.cancel(); b?.cancel(); no(Object.assign(new Error(why === 'peer-unavailable' && bWhy !== 'relay-down' ? why : 'no-route'), { detail: [why || 'direct-timeout', bWhy || 'relay-timeout'].join(', ') })); } }
  function tryRelay() { if (over || b) return; clearTimeout(second); onStage?.('relay'); b = relayJoin(code, why === 'peer-unavailable' ? 4500 : 9000); b.done.then(c => { c.listen = (on, gone) => { c.on = on; c.gone = gone; }; end(c); }, e => { bWhy = e.message; if (why) end(null); }); }
  lib().then(Peer => { if (over) return; a = direct(code, Peer); a.done.then(end, e => { why = e.message; if (over) return; note('direct failed: ' + why); if (bWhy) end(null); else if (b && why === 'peer-unavailable') setTimeout(() => { bWhy ||= 'relay-no-host'; end(null); }, 3500); else tryRelay(); }); }, () => { why = 'offline'; tryRelay(); });
  return { done, cancel() { if (over) return; stop(); a?.cancel(); b?.cancel(); } };
}

// A joined room looks after itself: if the line goes quiet for 3 seconds it dials again by every route while the game stays on screen.
export async function joinRoom(code, { onMessage, onLost, onStage, onBack }) {
  note('joining'); let conn; try { conn = await dial(code, false, onStage).done; } catch (e) { note('join failed: ' + (e.detail || e.message)); throw e; } note('joined, ' + (conn.relay ? 'relay' : 'direct'));
  let last = performance.now(), done = false, gone = false, redial = null, since = 0, next = 0;
  const attach = c => c.listen(d => { if (done || c !== conn) return; last = performance.now(); if (d && typeof d === 'object') onMessage(d); }, () => { if (c === conn && !done) { gone = true; note('line closed'); } });
  attach(conn);
  const tick = setInterval(() => {
    const now = performance.now(), quiet = now - last;
    if (!gone && quiet < 1500) { if (redial) { note('line came back by itself'); redial.cancel(); redial = null; } since = 0; return; }
    if (!gone && quiet < 3000) return; since ||= now; if (now - since > 60000) { note('gave up'); stop(); return onLost(); }
    if (redial || now < next) return; note(`quiet ${(quiet / 1000).toFixed(1)}s, dialling again`); const r = redial = dial(code, true);
    r.done.then(c => { if (done || redial !== r) return c.close(); redial = null; const old = conn; conn = c; gone = false; since = 0; last = performance.now(); try { old.close(); } catch {} attach(c); note('back, ' + (c.relay ? 'relay' : 'direct')); onBack(); }, e => { if (redial === r) { redial = null; next = performance.now() + 1500; note('redial failed: ' + (e.detail || e.message)); } });
  }, 500);
  const seen = () => { if (!document.hidden) { note('screen on'); last = Math.max(last, performance.now() - 2000); since = 0; } else note('screen off'); }; document.addEventListener('visibilitychange', seen);
  const stop = () => { done = true; clearInterval(tick); document.removeEventListener('visibilitychange', seen); redial?.cancel(); try { conn.close(); } catch {} };
  return { get relayed() { return conn.relay; }, quiet: () => performance.now() - last, kick(why) { note(why); gone = true; }, sendFast(d) { if (conn.open) try { conn.sendFast(d); } catch {} }, send(d) { if (conn.open) try { conn.send(d); } catch {} }, close: stop };
}
