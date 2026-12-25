import * as S from './sim.js';
import { newBot, think } from './bots.js';
import { draw, burst, clearBits, TEAM, HUD, setChristmas } from './draw.js';
import { play, unlock, buzz, isMuted, setMuted } from './sound.js';
import { openRoom, joinRoom, cleanCode, netReport } from './net.js';
import { startCamera, stopCamera, readPhoto } from './scan.js';

const $ = id => document.getElementById(id), { W, H, HZ, LEFT, RIGHT, DOWN, JUMP } = S;
const PREVIEW = document.documentElement.hasAttribute('data-preview');
const store = { get(k) { try { return localStorage.getItem('mc-' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('mc-' + k, v); } catch {} } };
const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 10) || 'Friend';
let PID = Math.random().toString(36).slice(2); try { PID = sessionStorage.getItem('mc-pid') || PID; sessionStorage.setItem('mc-pid', PID); } catch {} // lets a reloaded phone get its seat back

// ---------- app state ----------
let size = Math.min(5, Math.max(1, +store.get('size') || 4)); // players on each side
let seats = Array(S.SEATS).fill(null);      // {name, id, conn} for people; null seats are computer players
let mySeat = 1, level = store.get('level') || 'normal';
let room = null, link = null, code = ''; // room: I host. link: I joined someone.
let m = null, bots = [], remote = [], running = false, paused = false, lastEv = 0, playing = false;
let tv = false, countAt = 0, countShown = 0, overAt = 0, emptyAt = 0; // tv: this computer hosts and shows the game but does not play
let matchNo = 0, shuffled = false; // which match this is, and whether spots were just mixed up
let tvRoom = false, readies = [], countLeft = 0;                   // the same, as told to a phone that joined
let snaps = [], pred = null, pending = [], err = [0, 0], tickN = 0, hinted = '';
let seq = Date.now(); // numbers my inputs. It only ever goes up, even across matches and reloads, so the host can't mistake new ones for old
let ackSeen = 0, ackAt = 0, strikes = 0, hello = null, rev = 0, revSeen = 0, lobbyKey = '';

// ---------- screens ----------
if (location.hostname === 'localhost') window.mothDebug = () => ({ m, pred, err, snaps: snaps.length, seats: seats.map(p => p?.name), mySeat, running, tv, countShown, remote: remote.map(r => r && [r.q.length, r.ack, r.last]), pend: pending.length, v: snaps[snaps.length - 1] });
function show(id) { document.body.dataset.at = id || 'game'; for (const s of ['home', 'joining', 'lobby']) $(s).hidden = s !== id; $('attract').hidden = !id; document.body.classList.toggle('playing', !id); $('game').hidden = !!id; playing = !id; if (id) scrollTo(0, 0); layout(); }
function leave(msg) {
  attempt++; busy = shuffled = false; $('dojoin').disabled = false; room?.close(); link?.close(); if (mySeat < 0) mySeat = 1; tv = tvRoom = false; countAt = countShown = overAt = emptyAt = 0; document.body.classList.remove('tv', 'idle'); room = link = null; code = ''; running = false; m = null; seats = Array(S.SEATS).fill(null); $('sheet').hidden = true;
  if (location.hash) history.replaceState(null, '', location.pathname); wake(false); try { screen.orientation?.unlock?.(); } catch {}
  if (msg) { $('joinmsg').textContent = msg; show('joining'); } else show('home');
}
const nick = () => cleanName($('nick').value);
$('nick').value = store.get('name') || ['Fern', 'Bramble', 'Clover', 'Thistle', 'Sorrel', 'Nettle'][Math.random() * 6 | 0];
$('nick').addEventListener('change', () => store.set('name', nick()));

$('solo').onclick = () => { unlock(); store.set('name', nick()); seats = Array(S.SEATS).fill(null); seats[mySeat] = { name: nick(), id: 'me' }; lobby(); };
$('host').onclick = async () => {
  unlock(); store.set('name', nick()); const b = $('host'); b.disabled = true; b.textContent = 'Opening room…';
  try {
    room = await openRoom({ onJoin() {}, onMessage: hostHears, onLeave: hostLoses, onTrouble: t => { $('lobbymsg').textContent = 'Connection trouble (' + t + ').'; } });
    code = room.code; seats = Array(S.SEATS).fill(null); seats[mySeat] = { name: nick(), id: 'me' }; await drawInvite(); lobby(); wake(true);
  } catch { toast('Could not open a room. Check your internet and try again.'); }
  b.disabled = false; b.textContent = 'Host friends';
};
$('tvhost').onclick = async () => {
  unlock(); goFull(); const b = $('tvhost'), was = b.textContent; b.disabled = true; b.textContent = 'Opening room…';
  try {
    room = await openRoom({ onJoin() {}, onMessage: hostHears, onLeave: hostLoses, onTrouble: t => { $('lobbymsg').textContent = 'Connection trouble (' + t + ').'; } });
    code = room.code; tv = true; mySeat = -1; seats = Array(S.SEATS).fill(null); document.body.classList.add('tv'); $('tvcode').textContent = code; $('tvurl').textContent = (location.host + location.pathname).replace(/\/$/, ''); await drawInvite(); lobby(); wake(true);
  } catch { toast('Could not open a room. Check your internet and try again.'); }
  b.disabled = false; b.textContent = was;
};
$('join').onclick = () => { unlock(); $('joinmsg').textContent = ''; $('useapp').hidden = true; $('scan').hidden = !canScan; show('joining'); if ($('scan').hidden) $('code').focus(); };
$('code').addEventListener('input', () => { $('code').value = cleanCode($('code').value); });
$('code').addEventListener('keydown', e => { if (e.key === 'Enter') $('dojoin').click(); });
$('dojoin').onclick = () => { unlock(); goBig(); connect(cleanCode($('code').value)); };
document.querySelectorAll('.back').forEach(b => { b.onclick = () => leave(); });
document.querySelectorAll('.shut').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
$('how').onclick = () => { $('howto').showModal(); paintHow(); };
const muteLabel = () => { $('mute').textContent = isMuted() ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', isMuted()); };
$('mute').onclick = () => { setMuted(!isMuted()); unlock(); muteLabel(); play('pick'); }; muteLabel();
// Christmas look: on by itself through the season, or whenever the player says so
{ const now = new Date(), season = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 6), saved = store.get('xmas'); let on = saved ? saved === '1' : season;
  const put = () => { setChristmas(on); $('xmas').textContent = on ? 'Christmas on' : 'Christmas off'; $('xmas').setAttribute('aria-pressed', on); }; $('xmas').onclick = () => { on = !on; store.set('xmas', on ? '1' : '0'); put(); }; put(); }
function toast(s) { $('preview').hidden = false; $('preview').textContent = s; }

// ---------- lobby ----------
function lobby() {
  if (!link) setSize(size, true);
  const solo = !room && !link; $('invite').hidden = !code; $('level').hidden = $('size').hidden = !!link; $('lobbytitle').hidden = !!room; $('start').hidden = !!link || tv; $('ready').hidden = !tvRoom; $('tvstatus').hidden = !tv; $('lobbymsg').hidden = tv; $('share').hidden = tv;
  $('invitenote').textContent = tv ? `Point your phone's camera here to join. Or go to ${$('tvurl').textContent} and type the code.` : 'Friends scan this, or open your link.';
  $('lobbytitle').textContent = 'Pick your spot'; $('lobbymsg').textContent = link ? `${size} against ${size}. The host starts the game.` : solo ? '' : 'Empty spots are played by bots.';
  $('report2').hidden = solo; show('lobby'); drawSeats();
}
function drawSeats() {
  const box = $('seats'); box.replaceChildren(); const el = (t, cl, tx) => { const e = document.createElement(t); if (cl) e.className = cl; e.textContent = tx; return e; };
  TEAM.forEach((T, i) => box.append(el('h3', 't' + i, T.name)));
  for (let r = 0; r < size; r++) for (const s of [r, r + S.PER]) {
    const p = seats[s], b = el('button', 'seat' + (p ? ' on' : '') + (s === mySeat ? ' me' : '') + (isReady(s) ? ' rdy' : ''), '');
    b.append(el('span', '', p ? p.name : 'Bot'), el('small', '', S.isQueenSeat(s) ? 'Queen' : 'Grub')); b.onclick = () => sit(s); box.append(b);
  }
  if (link && $('lobbymsg').textContent) $('lobbymsg').textContent = tvRoom ? readyText(true) : `${size} against ${size}. The host starts the game.`;
  $('lobbymsg').classList.toggle('loud', tvRoom && (countLeft > 0 || isReady(mySeat)));
  if (tvRoom) { const on = isReady(mySeat); $('ready').textContent = on ? 'Wait, not ready' : 'Ready'; $('ready').classList.toggle('alt', on); $('ready').classList.toggle('big', !on); }
  if (tv) $('tvstatus').textContent = readyText(false);
  document.querySelectorAll('#size button').forEach(b => { b.setAttribute('aria-pressed', +b.dataset.n === size); b.disabled = seats.filter(Boolean).length > b.dataset.n * 2; });
  document.querySelectorAll('#level button').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === level));
}
// ---------- ready up (games hosted on a TV) ----------
const isReady = s => (link ? !!readies[s] : !!seats[s]?.ready);
function readyText(phone) {
  const all = seats.map((p, s) => s).filter(s => seats[s]), n = all.filter(isReady).length, left = link ? countLeft : countShown;
  if (left > 0) return `Starting in ${left}`; if (!all.length) return 'Waiting for players';
  if (phone && !isReady(mySeat)) return shuffled ? 'New spots for everyone! Tap Ready, or pick another spot.' : 'Tap Ready when you are set. Bots fill the empty spots.'; return `${n} of ${all.length} ready`;
}
$('ready').onclick = () => { unlock(); play('pick'); link?.send({ t: 'ready', v: !isReady(mySeat) }); };
// The match starts five seconds after everyone is ready. Anyone new, or anyone who changes their mind, stops the count.
function readyCheck() {
  if (!tv || !room) return; const now = performance.now(), people = seats.filter(p => p?.conn), all = people.length > 0 && people.every(p => p.ready);
  if (running) {
    if (people.length) emptyAt = 0; else { emptyAt ||= now; if (now - emptyAt > 15000) { emptyAt = 0; return toLobby(); } }
    if (m?.phase !== 'over') { overAt = 0; return; } overAt ||= now; if (all || now - overAt > 15000) { shuffleSeats(); toLobby(); } return;
  }
  if (!all) { if (countAt) { countAt = countShown = 0; tellLobby(); } return; }
  countAt ||= now + 5000; const left = Math.max(0, Math.ceil((countAt - now) / 1000)); if (!left) { countAt = countShown = 0; return startMatch(); }
  if (left !== countShown) { countShown = left; play('tick'); tellLobby(); }
}
setInterval(readyCheck, 200);
function sit(s) { if (tv) return; play('pick'); if (link) return link.send({ t: 'seat', s }); if (seats[s]) return; seats[s] = seats[mySeat]; seats[mySeat] = null; mySeat = s; tellLobby(); }
// change how many play on each side; anyone left without a seat moves to the nearest free one
function setSize(n, quiet) {
  if (seats.filter(Boolean).length > n * 2) n = Math.ceil(seats.filter(Boolean).length / 2);
  size = n; seats.forEach((p, s) => {
    if (!p || S.inPlay(s, n)) return; const free = seats.map((q, i) => i).filter(i => !seats[i] && S.inPlay(i, n)).sort((a, b) => (S.teamOf(a) !== S.teamOf(s)) - (S.teamOf(b) !== S.teamOf(s)) || S.isQueenSeat(a) - S.isQueenSeat(b));
    seats[free[0]] = p; seats[s] = null; if (s === mySeat) mySeat = free[0]; else remote[free[0]] = { q: [], last: 0, ack: 0 };
  });
  if (!quiet) { store.set('size', n); play('pick'); tellLobby(); }
}
$('size').onclick = e => { const n = +e.target.dataset?.n; if (n && !e.target.disabled) setSize(n); };
$('level').onclick = e => { const l = e.target.dataset?.l; if (l) { level = l; store.set('level', l); drawSeats(); } };
async function drawInvite() {
  const url = location.origin + location.pathname + '#' + code; $('roomcode').textContent = code;
  try { const { default: qrcode } = await import('../vendor/qrcode.mjs'); const q = qrcode(0, 'M'); q.addData(url); q.make(); $('qr').innerHTML = q.createSvgTag({ scalable: true, margin: 0 }); } catch { $('qr').hidden = true; }
  $('share').onclick = async () => {
    try { if (navigator.share) return await navigator.share({ title: 'Moth Court', text: 'Play Moth Court with me. Room ' + code, url }); await navigator.clipboard.writeText(url); $('share').textContent = 'Link copied'; setTimeout(() => { $('share').textContent = 'Send invite'; }, 1800); }
    catch (e) { if (e.name !== 'AbortError') $('lobbymsg').textContent = url; }
  };
}
$('start').onclick = () => { unlock(); goBig(); startMatch(); };

// ---------- hosting ----------
const lobbyFor = c => ({ t: 'lobby', seats: seats.map(p => p && p.name), you: seats.findIndex(p => p && p.conn === c), on: running, code, size, tv, rd: seats.map(p => !!p?.ready), n: countShown, rv: ++rev, no: matchNo, sh: shuffled });
function tellLobby() { drawSeats(); if (room) for (const p of seats) if (p?.conn) room.send(p.conn, lobbyFor(p.conn)); }
// newcomers go to the smaller side, as grubs first
function nextSeat() { const n = [0, 1].map(t => seats.filter((p, s) => p && S.teamOf(s) === t).length); return seats.map((p, s) => s).filter(s => !seats[s] && S.inPlay(s, size)).sort((a, b) => heldSeat(a) - heldSeat(b) || n[S.teamOf(a)] - n[S.teamOf(b)] || S.teamOf(b) - S.teamOf(a) || S.isQueenSeat(a) - S.isQueenSeat(b) || a - b)[0] ?? -1; }
function hostHears(c, d) {
  let s = seats.findIndex(p => p && p.conn === c);
  if (d.t === 'hi' && s >= 0) { remote[s] = { q: [], last: 0, ack: 0 }; room.send(c, lobbyFor(c)); } // it wants a fresh start
  else if (d.t === 'hi' && s < 0) {
    const pid = String(d.id || '').slice(0, 20), old = seats.findIndex(p => p && p.conn && p.id === pid); // same phone coming back
    const h = held.get(pid); held.delete(pid); const mine = h && h.no === matchNo && S.inPlay(h.seat, size) && !seats[h.seat] ? h.seat : -1;
    s = old >= 0 ? old : mine >= 0 ? mine : Number.isInteger(d.want) && d.want >= 0 && d.want < S.SEATS && S.inPlay(d.want, size) && !seats[d.want] && !heldSeat(d.want) ? d.want : nextSeat();
    if (s < 0 && tv && !running && size < S.PER) { setSize(size + 1, true); s = nextSeat(); } // make room for one more
    if (s < 0) return room.send(c, { t: 'full' });
    const was = old >= 0 ? seats[old] : null; seats[s] = { name: cleanName(d.name), id: pid, conn: c, ready: was ? was.ready : mine >= 0 && h.ready }; remote[s] = { q: [], last: 0, ack: 0 }; if (was) room.drop(was.conn); tellLobby(); if (!was) play('claim');
  } else if (d.t === 'seat' && s >= 0 && !running && Number.isInteger(d.s) && d.s >= 0 && d.s < S.SEATS && S.inPlay(d.s, size) && !seats[d.s]) { seats[d.s] = seats[s]; seats[s] = null; remote[d.s] = { q: [], last: 0, ack: 0 }; tellLobby(); }
  else if (d.t === 'in' && s >= 0 && Array.isArray(d.a)) {
    const r = remote[s] ||= { q: [], last: 0, ack: 0 }; let top = r.q.length ? r.q[r.q.length - 1][0] : r.ack;
    for (const e of d.a.slice(0, 12)) if (Array.isArray(e) && Number.isInteger(e[0]) && e[0] > top) { top = e[0]; r.q.push([e[0], e[1] & 15]); }
  } else if (d.t === 'ready' && s >= 0 && tv && (!running || m?.phase === 'over')) { seats[s].ready = !!d.v; tellLobby(); readyCheck(); }
  else if (d.t === 'bye' && s >= 0) hostLoses(c, true);
}
const held = new Map(); // someone who drops keeps their spot for a minute; a bot minds it meanwhile
const heldSeat = s => { const now = performance.now(); for (const [id, h] of held) if (now > h.until) held.delete(id); return [...held.values()].some(h => h.seat === s); };
function hostLoses(c, bye) { const s = seats.findIndex(p => p && p.conn === c); if (s < 0) return; if (!bye) held.set(seats[s].id, { seat: s, no: matchNo, ready: !!seats[s].ready, until: performance.now() + 60000 }); seats[s] = null; remote[s] = null; tellLobby(); }
// After a match everyone gets a new random spot: sides stay even, and last match's queens sit out the crown if anyone else can wear it.
function shuffleSeats() {
  const any = a => a[Math.random() * a.length | 0], people = seats.map((p, s) => p && Object.assign(p, { wasQueen: S.isQueenSeat(s) })).filter(Boolean); if (!people.length) return;
  for (let i = people.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [people[i], people[j]] = [people[j], people[i]]; }
  people.sort((a, b) => b.wasQueen - a.wasQueen); // last match's queens go to opposite sides
  const first = Math.random() < .5 ? 0 : 1, sides = [[], []], next = Array(S.SEATS).fill(null); people.forEach((p, i) => sides[(i + first) % 2].push(p));
  sides.forEach((list, t) => {
    const could = list.length < size ? [...list, null] : list, fresh = could.filter(p => !p?.wasQueen), queen = list.length ? any(fresh.length ? fresh : could) : null; // null: a bot takes the crown
    const free = Array.from({ length: size - 1 }, (_, i) => i + 1); if (queen) next[t * S.PER] = queen;
    for (const p of list) if (p !== queen) next[t * S.PER + free.splice(Math.random() * free.length | 0, 1)[0]] = p;
  });
  held.clear(); seats = next; if (mySeat >= 0) mySeat = seats.findIndex(p => p?.id === 'me'); remote = seats.map(() => ({ q: [], last: 0, ack: 0 })); shuffled = true;
}
function startMatch() {
  m = S.newMatch(Math.random() * S.ARENAS.length | 0, size); bots = seats.map(() => newBot(level)); remote = seats.map(() => ({ q: [], last: 0, ack: 0 }));
  for (const p of seats) if (p) p.ready = false;
  matchNo++; shuffled = false; running = true; paused = false; enter(); tellLobby();
}
function enter() { lastEv = 0; clearBits(); nope = {}; touching = {}; snaps = []; pred = null; pending = []; ackAt = performance.now(); strikes = 0; err = [0, 0]; hinted = ''; acc = 0; $('sheet').hidden = true; show(null); wake(true); }
function hostTick(bits) {
  const inp = m.p.map((p, s) => {
    if (s === mySeat) return bits; if (!S.inPlay(s, size)) return 0; if (!seats[s]) return think(m, p, bots[s]);
    const r = remote[s]; if (!r) return 0; while (r.q.length > 7) r.ack = r.q.shift()[0]; if (r.q.length) [r.ack, r.last] = r.q.shift(); return r.last;
  });
  S.step(m, inp); if (room && ++tickN % 3 === 0) room.all({ t: 's', s: S.pack(m), k: remote.map(r => r?.ack || 0), ...(tickN % 30 === 0 && { n: seats.map(p => p && p.name) }) }, true);
}

// ---------- joining ----------
let busy = false, attempt = 0; // connecting right now; a newer attempt, or leaving, cancels an older one
async function connect(c, want = -1) {
  if (c.length !== 4) { $('joinmsg').textContent = 'The code is four letters.'; return false; }
  const my = ++attempt; $('dojoin').disabled = true; $('joinmsg').textContent = 'Connecting…'; $('report').hidden = true; store.set('name', nick());
  revSeen = 0; lobbyKey = ''; hello = again => link?.send({ t: 'hi', name: nick(), id: PID, want: again ? mySeat : want });
  try {
    busy = true; code = c; const mine = () => my === attempt, got = await joinRoom(c, { onStage: () => { if (mine()) $('joinmsg').textContent = 'Trying another route…'; }, onMessage: d => { if (mine()) clientHears(d); }, onBack: () => { if (mine()) hello(true); }, onLost: () => { if (mine()) leave('Lost the host. They may have closed the game.'); } });
    if (!mine()) { got.close(); return false; }
    link = got; busy = false; hello(false); wake(true); await drawInvite(); if (link) $('joinmsg').textContent = ''; $('dojoin').disabled = false; return true;
  } catch (e) {
    if (my !== attempt) return false; busy = false; code = ''; $('joinmsg').textContent = { 'peer-unavailable': 'No open room with that code. Check it with the host. If it is right, close and reopen the game to update it.', 'no-route': `Couldn't reach the host. Try the same Wi-Fi as the host, and turn off any VPN. (${e.detail})` }[e.message] || 'Could not connect. Check your internet and try again.';
    $('dojoin').disabled = false; $('report').hidden = false; return false;
  }
}
function clientHears(d) {
  if (d.t === 'over') { leave('The host closed the game.'); return; }
  if (d.t === 'full') { leave('That game is full.'); return; }
  if (d.t === 'lobby') { if (!Array.isArray(d.seats) || d.rv <= revSeen) return; revSeen = d.rv; // messages can arrive out of order: keep only the newest
    const { rv, ...rest } = d, key = JSON.stringify(rest) + running; if (key === lobbyKey) return; lobbyKey = key; size = Math.min(5, Math.max(1, d.size | 0 || 4)); tvRoom = !!d.tv; readies = Array.isArray(d.rd) ? d.rd : []; if (d.n && d.n !== countLeft) buzz(25); countLeft = d.n | 0; seats = d.seats.slice(0, S.SEATS).map(n => (n ? { name: cleanName(n) } : null)); if (d.you >= 0) mySeat = d.you; shuffled = !!d.sh; if (d.on && (!running || d.no !== matchNo)) { matchNo = d.no; running = true; m = null; enter(); } else if (!d.on) { running = false; m = null; if ($('lobby').hidden) lobby(); else drawSeats(); } return; }
  if (d.t !== 's' || !running) return;
  let s; try { s = S.unpack(d.s); } catch { return; }
  const last = snaps[snaps.length - 1]; if (last && last.arena === s.arena && last.round === s.round && s.phase === last.phase && s.clock < last.clock) return; // arrived out of order
  s.at = performance.now(); snaps.push(s); if (snaps.length > 12) snaps.shift(); if (d.n) seats = d.n.map(n => (n ? { name: cleanName(n) } : null));
  const me = s.p[mySeat], ack = d.k[mySeat] || 0; pending = ack ? pending.filter(p => p[0] > ack) : pending.slice(-6);
  // the host should be confirming my inputs. If it isn't, ask for a fresh start, and if that doesn't help, dial again
  if (ack !== ackSeen || s.phase !== 'play') { ackSeen = ack; ackAt = s.at; strikes = 0; } else if (s.at - ackAt > 1500) { ackAt = s.at; if (++strikes < 3) hello(true); else { strikes = 0; link.kick('host not hearing my inputs'); } }
  const was = pred && [pred.x + err[0], pred.y + err[1]]; pred = { ...me };
  if (s.phase === 'play') for (const p of pending) S.move(pred, p[1], S.ARENAS[s.arena]);
  if (was && !me.dead) { const ex = S.dxTo(pred.x, was[0]), ey = was[1] - pred.y; err = Math.hypot(ex, ey) < 70 ? [ex, ey] : [0, 0]; }
  events(s.ev);
}
function clientTick(bits) {
  seq++; pending.push([seq, bits]); if (pending.length > 90) pending.shift();
  const s = snaps[snaps.length - 1]; if (pred && s?.phase === 'play') { const did = S.move(pred, bits, S.ARENAS[s.arena]); if (did & 1) play(pred.role === 'g' ? 'jump' : 'flap'); }
  err[0] *= .86; err[1] *= .86; if (seq % (link?.relayed ? 3 : 2) === 0) link?.sendFast({ t: 'in', a: pending.slice(-8) });
}
function clientView(now) { // others are shown ~100 ms in the past, smoothly; I am shown right now
  if (!snaps.length) return null; const at = now - (link?.relayed ? 190 : 105); let i = snaps.length - 1; while (i > 0 && snaps[i].at > at) i--;
  const a = snaps[i], b = snaps[i + 1], last = snaps[snaps.length - 1]; if (a.arena !== last.arena || a.round !== last.round) return last;
  const f = b ? Math.max(0, Math.min(1, (at - a.at) / (b.at - a.at || 1))) : 0;
  const v = { ...last, p: last.p.map((p, s) => { const A = a.p[s], B = b ? b.p[s] : A; if (A.dead || B.dead) return { ...B, dead: A.dead && B.dead ? 1 : A.dead ? 1 : 0, x: A.x, y: A.y }; const dx = S.dxTo(A.x, B.x), jump = Math.abs(dx) > 60; return { ...B, x: jump ? B.x : S.wrap(A.x + dx * f), y: jump ? B.y : A.y + (B.y - A.y) * f }; }) };
  if (b) v.beetle = { ...b.beetle, x: a.beetle.x + (b.beetle.x - a.beetle.x) * f };
  if (pred && !pred.ride) v.p[mySeat] = { ...pred, x: S.wrap(pred.x + err[0]), y: pred.y + err[1] };
  return v;
}

// ---------- sounds and sparks ----------
function events(list) { for (const [id, k, x, y, t] of list) { if (id <= lastEv) continue; if (lastEv || id < 12) { burst(k, x, y, t); if (!tvRoom) play(k); if (k === 'queen') buzz(60); if (k === 'win') buzz(120); } lastEv = id; } }

// ---------- controls ----------
let pad = 0, tap = 0, keys = 0, turned = false; const kn = $('knob'), ring = $('ring');
const local = e => (turned ? [e.clientY, innerWidth - e.clientX] : [e.clientX, e.clientY]);
{
  let id = null, o = [0, 0]; const z = $('padL');
  const move = e => { if (e.pointerId !== id) return; const [x, y] = local(e); let dx = x - o[0], dy = y - o[1]; const l = Math.hypot(dx, dy); if (l > 44) { o[0] += dx * (1 - 44 / l); o[1] += dy * (1 - 44 / l); dx *= 44 / l; dy *= 44 / l; ring.style.left = o[0] + 'px'; ring.style.top = o[1] + 'px'; } kn.style.transform = `translate(${dx * .7}px,${dy * .7}px)`; pad = (dx < -9 ? LEFT : dx > 9 ? RIGHT : 0) | (dy > 24 && dy > Math.abs(dx) * .9 ? DOWN : 0); };
  z.addEventListener('pointerdown', e => { e.preventDefault(); unlock(); document.body.classList.remove('keys'); id = e.pointerId; try { z.setPointerCapture(id); } catch {} o = local(e); ring.style.left = o[0] + 'px'; ring.style.top = o[1] + 'px'; kn.style.transform = ''; pad = 0; });
  z.addEventListener('pointermove', move); const up = e => { if (e.pointerId !== id) return; id = null; pad = 0; kn.style.transform = ''; restPads(); }; for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) z.addEventListener(k, up);
  const r = $('padR'), on = new Set();
  r.addEventListener('pointerdown', e => { e.preventDefault(); unlock(); document.body.classList.remove('keys'); on.add(e.pointerId); try { r.setPointerCapture(e.pointerId); } catch {} tap = 1; fresh = 1; $('btn').classList.add('on'); });
  const off = e => { on.delete(e.pointerId); if (!on.size) { tap = 0; $('btn').classList.remove('on'); } }; for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) r.addEventListener(k, off);
}
let fresh = 0; // a new press always registers, even if the last finger is still down or the tap was very short
const KEY = { ArrowLeft: LEFT, KeyA: LEFT, ArrowRight: RIGHT, KeyD: RIGHT, ArrowDown: DOWN, KeyS: DOWN, ArrowUp: JUMP, KeyW: JUMP, Space: JUMP };
addEventListener('keydown', e => { if (!playing) return; if (e.key === 'Escape') return $('quit').click(); const k = KEY[e.code]; if (!k || !$('sheet').hidden) return; e.preventDefault(); document.body.classList.add('keys'); unlock(); keys |= k; });
addEventListener('keyup', e => { const k = KEY[e.code]; if (k) keys &= ~k; });
addEventListener('blur', () => { keys = 0; });
let lastJump = 0;
function bitsNow() { let b = pad | keys | (tap ? JUMP : 0); if (fresh) { if (lastJump) { b &= ~JUMP; lastJump = 0; return b; } b |= JUMP; fresh = 0; } lastJump = b & JUMP; return b; }
for (const k of ['touchmove', 'gesturestart', 'contextmenu', 'dblclick']) document.addEventListener(k, e => { if (playing) e.preventDefault(); }, { passive: false });

// ---------- layout: always landscape, even if the phone's rotation is locked ----------
let gw = 0, gh = 0, view = { k: 1, ox: 0, oy: 0 }, dpr = 1; const stage = $('stage'), sx = stage.getContext('2d', { alpha: false }), att = $('attract'), ax = att.getContext('2d', { alpha: false });
const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;visibility:hidden;padding:var(--st) var(--sr) var(--sb) var(--sl)'; document.body.append(probe);
function restPads() { ring.style.left = view.pl + 'px'; ring.style.top = gh - 70 + 'px'; }
const SEEN = 420; let camY = null; // the arena without the bottom strip of soil, where nothing happens
function followY(v, dt) {
  if (!view.pan) { camY = null; return view.oy; } const { max, tall } = view.pan, me = v.p[mySeat], aim = me && !me.dead ? Math.max(0, Math.min(max, me.y - 14 - tall / 2)) : camY ?? max;
  camY = camY == null ? aim : camY + (aim - camY) * Math.min(1, dt * 5); return view.oy - Math.round(Math.min(max, camY) * view.k);
}
if (location.hostname === 'localhost') window.mothView = () => ({ ...view, oy: view.oy - Math.round((camY || 0) * view.k), dpr, gw, gh });
function layout() {
  dpr = Math.min(2.5, devicePixelRatio || 1);
  if (!playing) { const r = att.getBoundingClientRect(); if (r.width) { att.width = r.width * dpr; att.height = r.height * dpr; } return; }
  turned = !tv && innerHeight > innerWidth && matchMedia('(pointer:coarse)').matches; gw = turned ? innerHeight : innerWidth; gh = turned ? innerWidth : innerHeight;
  const g = $('game'); g.style.width = gw + 'px'; g.style.height = gh + 'px'; g.style.transform = turned ? `translateX(${innerWidth}px) rotate(90deg)` : '';
  const cs = getComputedStyle(probe), v = s => parseFloat(cs['padding' + s]) || 0, L = turned ? v('Top') : v('Left'), R = turned ? v('Bottom') : v('Right'), B = turned ? v('Left') : v('Bottom'), T = turned ? v('Right') : v('Top');
  // Side strips just wide enough for thumbs and the notch. Sideways, the notch only takes the middle of an edge, so controls sit in the corners. Upright, the status bar takes that whole end, so everything moves past it.
  const touch = !tv && matchMedia('(pointer:coarse)').matches, gl = turned ? Math.max(70, L + 60) : touch ? Math.max(70, L + 4) : L + 8, gr = touch ? Math.max(70, R + 4) : R + (tv ? 8 : 60), wide = (gw - gl - gr) / W;
  const top = Math.min(wide, (gh - T - 4) / (H + HUD)), side = Math.min(wide, (gh - T) / SEEN * 1.25), beside = touch && side > top * 1.01, k = beside ? side : top; // score beside the arena when that makes it bigger
  const x0 = gl + (gw - gl - gr - W * k) / 2, tall = (gh - T) / k, y0 = beside ? T + Math.max(0, gh - T - H * k) / 2 : T + HUD * k + (gh - T - (H + HUD) * k) * (gh - (H + HUD) * k > 60 ? .4 : 1);
  view = { k: k * dpr, ox: Math.round(x0 * dpr), oy: Math.round(y0 * dpr), side: beside ? { l: (turned ? L + (x0 - L) / 2 : Math.max(35, x0 / 2)) * dpr, r: (gw - Math.max(35, x0 / 2)) * dpr, y: (T + 62) * dpr, s: dpr } : null,
    pan: beside && tall < SEEN ? { max: SEEN - tall, tall } : null }; // browser bars leave too little height: fill the width and follow the player up and down
  view.pl = turned ? L + 45 : 45; stage.width = gw * dpr; stage.height = gh * dpr; restPads(); const bt = $('btn'), q = $('quit'), f = $('fullgame'); bt.style.right = '45px'; bt.style.top = gh - 70 + 'px';
  q.style.right = f.style.right = touch ? '14px' : '10px'; q.style.top = T + 6 + 'px'; f.style.top = T + (beside ? 142 : 54) + 'px';
  const j = $('tvjoin'); j.style.top = y0 + 421 * k + 'px'; j.style.fontSize = 15 * k + 'px'; $('hint').style.fontSize = tv ? 24 * k + 'px' : '';
}
addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(layout, 250));
const root = document.documentElement, fullNow = () => !!(document.fullscreenElement || document.webkitFullscreenElement), canFull = () => !!(root.requestFullscreen || root.webkitRequestFullscreen) && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled) !== false;
async function goFull() { try { await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen()); if (playing) await screen.orientation?.lock?.('landscape'); } catch {} }
// Android goes full screen by itself when a game starts, unless the player has turned that off
function goBig() { if (!matchMedia('(pointer:coarse)').matches || ios || standalone() || PREVIEW || !canFull() || fullNow() || store.get('full') === '0') return; goFull(); }
function toggleFull() {
  if (!canFull()) { $('insttitle').textContent = 'Play full screen'; $('instwhy').hidden = false; return installSteps(); } // iPhone
  if (fullNow()) { store.set('full', '0'); try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch {} } else { store.set('full', '1'); goFull(); }
}
function fullButtons() { const on = fullNow(), show = canFull() ? on || !standalone() : ios && !standalone() && !PREVIEW; document.body.classList.toggle('isfull', on); for (const b of document.querySelectorAll('.full')) b.hidden = !show; if (!canFull()) $('fullgame').hidden = true; $('fullhome').textContent = on ? 'Exit full screen' : 'Full screen'; $('fullgame').setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen'); }
$('fullhome').onclick = $('fullgame').onclick = toggleFull;
for (const k of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(k, () => { fullButtons(); layout(); setTimeout(layout, 300); });
let lock = null; async function wake(on) { try { if (on) { if (document.visibilityState === 'visible') lock = await navigator.wakeLock?.request('screen'); } else { await lock?.release(); lock = null; } } catch {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (playing || room || link) wake(true); room?.awake(); then = performance.now(); acc = 0; } });

// ---------- pause, results, hints ----------
function sheet(title, body, a, fa, b, fb) { $('sheettitle').textContent = title; $('sheetbody').textContent = body; $('sheetA').textContent = a || ''; $('sheetA').disabled = false; $('sheetA').hidden = !a; $('sheetA').onclick = fa; $('sheetB').textContent = b || ''; $('sheetB').hidden = !b; $('sheetB').onclick = fb; $('sheet').hidden = false; }
const byeAndLeave = () => { link?.send({ t: 'bye' }); leave(); };
$('quit').onclick = () => { if (!$('sheet').hidden && $('sheettitle').textContent !== 'Paused') return; if (!$('sheet').hidden) { $('sheet').hidden = true; paused = false; return; } paused = !room && !link; sheet('Paused', paused ? '' : 'The game keeps going for everyone else.' + (link ? `\nConnection: ${link.relayed ? 'through a relay' : 'direct'}` : ''), tv ? 'Keep watching' : 'Keep playing', () => { $('sheet').hidden = true; paused = false; }, tv ? 'Close the room' : 'Leave', byeAndLeave); };
function toLobby() { running = false; m = null; $('sheet').hidden = true; tellLobby(); lobby(); }
const HOW = { crown: 'took the crown', jar: 'filled the jar', beetle: 'rode the beetle home' };
function results(v) {
  const w = v.wins[0] > v.wins[1] ? 0 : 1, best = [...v.p].sort((a, b) => b.kills + b.brought * .7 - a.kills - a.brought * .7)[0], nm = s => (s === mySeat ? 'You' : seats[s]?.name || TEAM[S.teamOf(s)].name + ' bot'), me = v.p[mySeat];
  if (tv) return sheet(TEAM[w].name + ' wins the court', `${v.wins[0]} to ${v.wins[1]}\nStar of the match: ${nm(best.s)}\nReady up on your phones to play again`);
  if (tvRoom) return sheet(TEAM[w].name + ' wins the court', `${v.wins[0]} to ${v.wins[1]}\nYou: ${me.kills} knockouts, ${me.brought} dew\nStar of the match: ${nm(best.s)}`, 'Ready to play again', () => { link?.send({ t: 'ready', v: true }); $('sheetA').textContent = 'Waiting for others'; $('sheetA').disabled = true; }, 'Leave', byeAndLeave);
  sheet(TEAM[w].name + ' wins the court', `${v.wins[0]} to ${v.wins[1]}\nYou: ${me.kills} knockouts, ${me.brought} dew\nStar of the match: ${nm(best.s)}`, link ? '' : 'Play again', () => { shuffleSeats(); startMatch(); }, link ? 'Leave' : 'Change spots', link ? byeAndLeave : () => { shuffleSeats(); toLobby(); });
}
function hints(v) {
  const p = v.p[mySeat]; let h = '', key = '';
  if (v.phase === 'count') { const n = Math.ceil(v.t / HZ); key = 'c' + n + v.round; h = v.t > 2 * HZ ? (!p ? `Round ${v.round + 1}: ${S.ARENAS[v.arena].name}` : v.size === 1 ? 'Queens only. First to three knockouts' : p.role === 'q' ? `You're the ${TEAM[p.team].name} queen. Tap to fly, hit from above` : `You're a ${TEAM[p.team].name} grub. Grab dew`) : String(n); if (key !== hinted && v.t <= 2 * HZ && !tvRoom) play('tick'); }
  if (v.phase === 'count' && v.round === 0 && turned && !fullNow() && (ios || !standalone()) && v.t > 2 * HZ) { key = 'turn'; h = 'Turn your phone sideways for a bigger picture'; }
  else if (v.phase === 'end') { key = 'e' + v.round; h = `${TEAM[v.winner].name} ${HOW[v.how]}`; }
  else if (v.phase === 'play') {
    if (!p) { if (v.clock > S.DUSK && v.clock < S.DUSK + 150) { key = 'dusk'; h = 'The beetle is speeding up'; } }
    else if (p.dead > 0) { key = 'dead'; h = p.role === 'q' ? `Queen down. ${v.lives[p.team]} left` : 'Back in a moment'; }
    else if (!told.dew && p.role === 'g' && p.dew) { key = 'dew'; h = `Take it to the ${TEAM[p.team].name} jar, or any cocoon with a ring`; }
    else if (!told.wing && p.role === 'k') { key = 'wing'; h = 'You have wings. Hit from above'; }
    else if (!told.ride && p.ride) { key = 'ride'; h = 'Hold on. Jump to get off'; }
    else if (v.clock > S.DUSK && v.clock < S.DUSK + 150) { key = 'dusk'; h = 'The beetle is speeding up'; }
  }
  if (key !== hinted) { hinted = key; clearTimeout(hints.t); const el = $('hint'); el.textContent = h || el.textContent; el.classList.toggle('off', !h); if (key in told) hints.t = setTimeout(() => { told[key] = 1; el.classList.add('off'); }, 2600); }
  if (!p) return; const lab = p.role === 'g' ? (p.ride ? 'Hop off' : 'Jump') : 'Flap'; const sp = $('btn').firstElementChild; if (sp.textContent !== lab) sp.textContent = lab;
}
// when I walk my grub into a cocoon that won't take it, that cocoon bounces red, once per touch
let nope = {}, touching = {};
function refusals(v, t) { if (mySeat < 0) return; const me = v.p[mySeat], ok = v.phase === 'play' && !me.dead && me.role === 'g' && !me.ride; S.ARENAS[v.arena].pods.forEach((g, i) => { const on = ok && S.touchesPod(me, g); if (on && !touching[i] && !S.podOpen(v, me, i)) nope[i] = t; touching[i] = on; }); }
const told = { dew: 0, wing: 0, ride: 0 };

// ---------- the loop ----------
let acc = 0, then = performance.now(), demo = S.newMatch(0), demoBots = Array.from({ length: S.SEATS }, () => newBot('normal')), cam = W / 2, shown = ''; demo.t = 1;
function frame(now) {
  requestAnimationFrame(frame); let dt = Math.min(.25, (now - then) / 1000); then = now; if (document.hidden) return;
  if (!playing) {
    acc = Math.min(acc + dt, .1); while (acc >= 1 / HZ) { acc -= 1 / HZ; S.step(demo, demo.p.map((p, i) => think(demo, p, demoBots[i]))); } if (demo.phase === 'over' || demo.phase === 'end' && demo.t < 60) { demo = S.newMatch((demo.arena + 1) % 3); demo.t = 1; }
    if ($('lobby').hidden === false && (tv || innerHeight > innerWidth)) return; // the lobby covers it on a phone
    const star = demo.p[0].dead ? demo.p[S.PER] : demo.p[0], k = Math.max(att.height / H, att.width / W) * (att.width < att.height * 1.6 ? 1.06 : 1), half = att.width / k / 2; const aim = Math.max(half, Math.min(W - half, star.x)); cam += (aim - cam) * .03; cam = Math.max(half, Math.min(W - half, cam));
    draw(ax, demo, { k, t: now / 1000, dt, ox: -(cam - half) * k, oy: att.height - H * k, hudOn: false }); return;
  }
  if (!running) return; if (!paused) acc += dt; let n = 0;
  while (acc >= 1 / HZ && n < 15) { acc -= 1 / HZ; n++; const b = $('sheet').hidden ? bitsNow() : 0; if (link) clientTick(b); else if (m) { const q = m.p[mySeat], was = q?.vy; hostTick(b); if (q && m.phase === 'play' && !q.dead && was - q.vy > 100 && (b & JUMP)) play(q.role === 'g' ? 'jump' : 'flap'); } }
  if (n === 15) acc = 0;
  const v = link ? clientView(now) : m;
  sx.setTransform(1, 0, 0, 1, 0, 0); sx.fillStyle = '#0c2624'; sx.fillRect(0, 0, stage.width, stage.height);
  if (!v) { $('hint').textContent = 'Joining the match…'; $('hint').classList.remove('off'); return; }
  if (!link) events(m.ev);
  refusals(v, now / 1000);
  const oy = followY(v, paused ? 0 : dt);
  draw(sx, v, { ...view, oy, edge: view.pan ? (gh * dpr - oy) / view.k : H, nope, t: now / 1000, dt: paused ? 0 : dt, me: mySeat, names: seats.map(p => p?.name) });
  if (link && link.quiet() > 2500) { hinted = '?'; $('hint').textContent = 'Reconnecting…'; $('hint').classList.remove('off'); } else hints(v);
  if (v.phase === 'over') { if (shown !== 'over') { shown = 'over'; results(v); } } else { if (shown === 'over') $('sheet').hidden = true; shown = v.phase; }
}
let still = 0; addEventListener('pointermove', () => { document.body.classList.remove('idle'); clearTimeout(still); still = setTimeout(() => { if (tv) document.body.classList.add('idle'); }, 2500); });
$('report').onclick = $('report2').onclick = async e => { const b = e.currentTarget, was = b.textContent; try { await navigator.clipboard.writeText(netReport()); b.textContent = 'Copied'; } catch { b.textContent = 'Could not copy'; } setTimeout(() => { b.textContent = was; }, 1800); };
setInterval(() => { if (link && !running && !$('lobby').hidden) { const q = link.quiet() > 3000; if (q) $('lobbymsg').textContent = 'Reconnecting…'; else if ($('lobbymsg').textContent === 'Reconnecting…') { $('lobbymsg').textContent = '…'; drawSeats(); } }
  if (room) tellPing(); if (link && !running) link.send({ t: 'ping' }); }, 1000);
function tellPing() { room.all({ t: 'ping' }); for (const p of seats) if (p?.conn) room.send(p.conn, lobbyFor(p.conn)); } // a steady reminder of who sits where puts right anything a phone missed
requestAnimationFrame(frame);

function paintHow() { const x = $('howart').getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 680, 150); const w = S.newMatch(0); w.phase = 'play'; w.dew = w.dew.map(() => 1); w.jar = [9, 0]; const cut = (sx0, sy0, dx) => { const cv = document.createElement('canvas'); cv.width = 210; cv.height = 150; const c2 = cv.getContext('2d'); draw(c2, w, { k: 2.1, t: 1, dt: 0, ox: -sx0 * 2.1, oy: -sy0 * 2.1, hudOn: false }); x.drawImage(cv, dx, 0); }; Object.assign(w.p[S.PER], { x: 505, y: 130, air: 1, inv: 0, face: -1 }); w.p.forEach((p, i) => { p.inv = 0; if (i !== S.PER) p.dead = 1; }); Object.assign(w.p[1], { dead: 0, ride: 1, x: 420, y: S.GROUND - 26 }); cut(455, 85, 0); cut(130, 155, 235); cut(370, 355, 470); }

// ---------- installing ----------
const standalone = () => matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches && !fullNow() || navigator.standalone === true;
let ask = null; const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), inApp = /FBAN|FBAV|Instagram|Line\/|Snapchat|TikTok|musical_ly/.test(ua);
if (PREVIEW) { document.querySelectorAll('.online').forEach(e => { e.hidden = true; }); $('preview').hidden = false; }
else {
  $('install').hidden = standalone();
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; $('install').hidden = false; }); addEventListener('appinstalled', () => { $('install').hidden = true; });
  $('install').onclick = async () => { $('insttitle').textContent = 'Install Moth Court'; $('instwhy').hidden = true;
    if (ask) { ask.prompt(); const r = await ask.userChoice.catch(() => null); ask = null; if (r?.outcome === 'accepted') $('install').hidden = true; return; }
    installSteps();
  };
}
// ---------- scanning a room's QR code, so the installed app can join without going through the browser ----------
const NOPE = { other: 'That QR code is not a Moth Court room.', dark: 'The camera is not showing a picture. Take a photo instead, or type the code.', none: 'No QR code found in that photo. Try moving closer.' };
function gotCode(c) { stopCamera(); $('scanner').close(); $('code').value = c; buzz(40); connect(c); }
const canScan = !PREVIEW && matchMedia('(pointer:coarse)').matches;
$('scan').onclick = async () => {
  unlock(); goBig(); $('viewport').hidden = false; $('scanmsg').textContent = 'Point the camera at the code on the TV or the host\'s phone.'; $('scanner').showModal();
  try { await startCamera($('cam'), (k, c) => { if (k === 'room') gotCode(c); else { $('scanmsg').textContent = NOPE[k]; if (k === 'dark') $('viewport').hidden = true; } }); if (!$('scanner').open) stopCamera(); }
  catch (e) { $('viewport').hidden = true; $('scanmsg').textContent = e.name === 'NotAllowedError' ? 'The camera is blocked for this app. Take a photo instead, or type the code.' : 'The live camera is not available here. Take a photo instead, or type the code.'; }
};
$('photo').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; $('scanmsg').textContent = 'Reading the photo…'; try { gotCode(await readPhoto(f)); } catch (x) { $('scanmsg').textContent = NOPE[x.message] || NOPE.none; } };
$('scanstop').onclick = () => $('scanner').close(); $('scanner').addEventListener('close', stopCamera);
$('addapp').onclick = () => { $('insttitle').textContent = 'Install Moth Court'; $('instwhy').hidden = false; installSteps(); };
// arrived by invite link: join straight away here, or, on an iPhone's browser, from the full-screen app
function invited(c) { $('scan').hidden = true; $('code').value = c; show('joining'); $('joinmsg').textContent = 'You are invited. Tap Join.'; $('appcode').textContent = c; $('useapp').hidden = !(ios && !standalone() && !canFull()); }
function installSteps() {
    const SHARE = '<svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"/></svg>';
    const steps = inApp ? ['You are inside another app. Open its menu and choose to open this page in ' + (ios ? 'Safari' : 'Chrome') + '.', 'Then tap Install again.'] : ios ? [`Tap Share ${SHARE}. On newer iPhones it may be inside the ••• menu.`, 'Scroll down and tap <strong>Add to Home Screen</strong>.', 'Tap <strong>Add</strong>. Moth Court is now on your home screen.'] : ['Open this page in Chrome and tap the ⋮ menu.', 'Tap <strong>Add to Home screen</strong>, then <strong>Install</strong>.'];
    $('steps').innerHTML = steps.map(s => `<li>${s}</li>`).join(''); $('installer').showModal();
}
if (!PREVIEW) {
  if ('serviceWorker' in navigator) {
    // an installed app can stay in memory for days: look for a new version when it comes back, and switch when nothing is going on
    let had = !!navigator.serviceWorker.controller; let stale = false; const swap = () => { if (stale && !playing && !room && !link && !busy) location.reload(); };
    navigator.serviceWorker.addEventListener('controllerchange', () => { stale = had; had = true; swap(); }); setInterval(swap, 3000);
    navigator.serviceWorker.register('sw.js').then(r => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
  }
  const c = cleanCode(location.hash.slice(1)); if (c.length === 4) invited(c);
  addEventListener('hashchange', () => { const h = cleanCode(location.hash.slice(1)); if (h.length !== 4 || room || h === code) return; if (link && playing && link.quiet() < 3000) return; if (link || playing || busy) leave(); invited(h); }); // a new code also gets you out of a room that has ended
}
fullButtons(); layout(); document.fonts?.load('20px Lilita').catch(() => {});
