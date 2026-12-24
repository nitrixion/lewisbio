// Moth Court rules. No drawing, no networking: the host runs this, and tests run it in Node.
export const W = 840, H = 440, GROUND = 412, HZ = 60;
export const LEFT = 1, RIGHT = 2, DOWN = 4, JUMP = 8;
export const QUEEN_LIVES = 3, ROUNDS_TO_WIN = 2;
// Ten seats: 0-4 Ember, 5-9 Frost, a queen first on each side. A match uses the first `size` seats of each side.
export const PER = 5, SEATS = PER * 2, JAR_GOALS = [0, 0, 8, 12, 15, 19]; // drops to fill the jar, by team size
export const DUSK = 110 * HZ; // after this the beetle hurries, so no round drags on
export const teamOf = s => (s < PER ? 0 : 1);
export const isQueenSeat = s => s % PER === 0;
export const POD_TICKS = 30, CLAIM_TICKS = 8 * HZ; // half a second to change; a queen's claim wears off after eight
export const inPlay = (s, size) => s % PER < size;

const DT = 1 / HZ;
export const wrap = x => ((x % W) + W) % W;
export const dxTo = (a, b) => { let d = b - a; if (d > W / 2) d -= W; if (d < -W / 2) d += W; return d; };

// ---------- arenas: the left half is written out, the right half is its mirror ----------
function arena(name, d) {
  const plats = [{ x: -60, y: GROUND, w: W + 120, ground: true }];
  for (const [x, y, w] of d.mid || []) plats.push({ x, y, w });
  for (const [x, y, w] of d.half) { plats.push({ x, y, w }); plats.push({ x: W - x - w, y, w }); }
  const both = list => list.flatMap(([x, y]) => [[x, y], [W - x, y]]);
  const pods = [];
  for (const [kind, x, y] of d.pods) { pods.push({ kind, x, y }); if (x !== W / 2) pods.push({ kind, x: W - x, y }); }
  return { name, plats, dew: [...both(d.dew), ...(d.dewMid || [])], pods, jar: [d.jar, [W - d.jar[0], d.jar[1]]],
    queen: [d.queen, [W - d.queen[0], d.queen[1]]], spawn: [d.spawn, [W - d.spawn[0], d.spawn[1]]], goal: [46, W - 46] };
}
export const ARENAS = [
  arena('Old Oak', {
    mid: [[340, 346, 160], [360, 218, 120], [365, 92, 110]],
    half: [[90, 346, 150], [0, 282, 110], [225, 282, 125], [110, 218, 140], [0, 154, 95], [235, 154, 120], [105, 92, 130]],
    jar: [180, 218], queen: [170, 92], spawn: [140, 218],
    pods: [['wing', 420, 218], ['wing', 45, 154], ['swift', 295, 154]],
    dew: [[120, 346], [145, 346], [170, 346], [25, 282], [50, 282], [255, 282], [280, 282], [305, 282], [205, 412], [235, 412]],
    dewMid: [[380, 346], [407, 346], [433, 346], [460, 346], [405, 92], [435, 92]],
  }),
  arena('Reed Pond', {
    mid: [[290, 282, 260], [380, 154, 80]],
    half: [[40, 346, 120], [215, 346, 120], [110, 282, 105], [0, 218, 130], [215, 218, 130], [100, 154, 130], [280, 92, 110], [0, 92, 110]],
    jar: [165, 154], queen: [50, 92], spawn: [130, 154],
    pods: [['wing', 420, 282], ['wing', 335, 92], ['swift', 60, 218]],
    dew: [[60, 346], [85, 346], [110, 346], [240, 346], [265, 346], [290, 346], [20, 412], [250, 218], [275, 218], [300, 218]],
    dewMid: [[405, 154], [435, 154], [330, 282], [355, 282], [485, 282], [510, 282]],
  }),
  arena('Broken Bridge', {
    mid: [[375, 282, 90], [330, 154, 180]],
    half: [[150, 346, 190], [30, 282, 120], [230, 282, 95], [110, 218, 120], [290, 218, 70], [0, 154, 120], [190, 154, 100], [70, 92, 130], [270, 92, 100]],
    jar: [60, 154], queen: [135, 92], spawn: [90, 154],
    pods: [['wing', 420, 154], ['wing', 170, 218], ['swift', 275, 282]],
    dew: [[180, 346], [205, 346], [230, 346], [255, 346], [60, 282], [85, 282], [110, 282], [300, 92], [325, 92], [220, 154]],
    dewMid: [[400, 282], [420, 282], [440, 282], [360, 154], [480, 154]],
  }),
];

// ---------- movement: shared by the host and by each phone's own prediction ----------
const GRAV = { g: 760, k: 620, q: 620 };
export function speedOf(p) { return p.role === 'q' ? 168 : p.role === 'k' ? (p.swift ? 190 : 156) : (p.swift ? 160 : 122); }

export function move(p, bits, A) {
  if (p.dead > 0 || p.ride) return 0;
  let did = 0;
  const stunned = p.stun > 0; if (stunned) { p.stun--; bits = 0; }
  const dir = (bits & RIGHT ? 1 : 0) - (bits & LEFT ? 1 : 0), winged = p.role !== 'g';
  const max = speedOf(p), acc = (p.air ? 900 : 1500) * DT;
  const want = dir * max;
  if (!stunned) p.vx += Math.max(-acc, Math.min(acc, want - p.vx)); else p.vx *= .97;
  if (dir) p.face = dir;
  const press = (bits & JUMP) && !p.held; p.held = bits & JUMP ? 1 : 0;
  if (p.drop > 0) p.drop--;
  if (p.air) p.coy = Math.max(0, p.coy - 1); else p.coy = 6;
  if (press) p.buf = 6; else if (p.buf > 0) p.buf--;
  if (winged) {
    if (p.buf === 6) { p.vy = Math.max(-250, Math.min(p.vy, 40) - 215); p.air = 1; p.buf = 0; did = 1; }
  } else if (p.buf > 0 && p.coy > 0) { p.vy = -347; p.air = 1; p.coy = 0; p.buf = 0; did = 1; }
  if ((bits & DOWN) && !p.air && p.pf !== 0) { p.drop = 12; p.air = 1; p.coy = 0; }
  let g = GRAV[p.role];
  if (!winged && p.vy < 0 && !(bits & JUMP)) g *= 2.1;
  if (winged && (bits & DOWN)) g *= 2.1;
  p.vy = Math.min(p.vy + g * DT, winged ? (bits & DOWN ? 430 : 235) : 360);
  const y0 = p.y; p.x = wrap(p.x + p.vx * DT); p.y += p.vy * DT;
  if (p.y < 46) { p.y = 46; if (p.vy < 0) p.vy = 0; }
  const was = p.air; p.air = 1;
  if (p.vy >= 0) for (let i = 0; i < A.plats.length; i++) {
    const s = A.plats[i];
    if (y0 > s.y + .6 || p.y < s.y) continue;
    if (!s.ground && (p.drop > 0 || (winged && (bits & DOWN)))) continue;
    if (p.x < s.x - 5 || p.x > s.x + s.w + 5) continue;
    p.y = s.y; p.vy = 0; p.air = 0; p.pf = i; if (was && p.role === 'g') did |= 2; break;
  }
  return did;
}

// ---------- match ----------
export function newMatch(arenaIdx = 0, size = 4) {
  const m = { arena: arenaIdx, size, goal: JAR_GOALS[size], round: 0, wins: [0, 0], ev: [], evId: 0 };
  newRound(m); return m;
}
export function newRound(m) {
  const A = ARENAS[m.arena];
  Object.assign(m, { phase: 'count', t: 3 * HZ, clock: 0, winner: -1, how: '', jar: [0, 0], lives: [QUEEN_LIVES, QUEEN_LIVES],
    dew: A.dew.map(() => 0), pods: A.pods.map(() => -1), podT: A.pods.map(() => 0), beetle: { x: W / 2, rider: -1, face: 1 } });
  m.p = Array.from({ length: SEATS }, (_, s) => spawn(m, { s, team: teamOf(s), kills: m.p?.[s].kills || 0, brought: m.p?.[s].brought || 0 }));
  for (const p of m.p) if (!inPlay(p.s, m.size)) { p.off = 1; p.dead = 1; } // empty seat
}
function spawn(m, p) {
  const A = ARENAS[m.arena], q = isQueenSeat(p.s), at = (q ? A.queen : A.spawn)[p.team];
  return Object.assign(p, { role: q ? 'q' : 'g', swift: 0, dew: 0, x: at[0] + (q ? 0 : (p.s % PER - 2.5) * 18), y: at[1], vx: 0, vy: 0,
    face: p.team ? -1 : 1, air: 0, pf: A.plats.findIndex(s => s.y === at[1] && at[0] >= s.x && at[0] <= s.x + s.w),
    dead: 0, inv: q ? 130 : 60, ride: 0, pod: 0, stun: 0, held: 0, drop: 0, coy: 0, buf: 0 });
}
function say(m, k, x, y, team) { m.ev.push([++m.evId, k, Math.round(x), Math.round(y), team]); if (m.ev.length > 10) m.ev.shift(); }
function win(m, team, how) { if (m.phase !== 'play') return; m.phase = 'end'; m.t = 4.5 * HZ; m.winner = team; m.how = how; m.wins[team]++; say(m, 'win', W / 2, 200, team); }

function kill(m, a, b) {
  if (b.ride) { m.beetle.rider = -1; b.ride = 0; }
  a.kills++; b.dead = (b.role === 'q' ? 2.2 : 2.6) * HZ | 0; b.dew = 0; b.pod = 0;
  say(m, b.role === 'q' ? 'queen' : 'kill', b.x, b.y - 12, b.team);
  if (b.role === 'q' && --m.lives[b.team] <= 0) win(m, 1 - b.team, 'crown');
}
// cocoons: touching the shell is enough, and these two answers are also what the screen shows
export const touchesPod = (p, g) => near(p, g, 26, 24);
export const podOpen = (m, p, i) => p.role === 'g' && !p.ride && !!p.dew && (m.pods[i] < 0 || m.pods[i] === p.team) && !(ARENAS[m.arena].pods[i].kind === 'swift' && p.swift);
const near = (a, b, rx, ry) => Math.abs(dxTo(a.x, b.x)) < rx && Math.abs(a.y - b.y) < ry;

// inputs: one bitmask per seat
export function step(m, inputs) {
  const A = ARENAS[m.arena];
  if (m.phase === 'count') { if (--m.t <= 0) { m.phase = 'play'; m.t = 0; say(m, 'go', W / 2, 200, 0); } return; }
  if (m.phase === 'over') return;
  if (m.phase === 'end') {
    if (--m.t <= 0) {
      if (Math.max(...m.wins) >= ROUNDS_TO_WIN) m.phase = 'over';
      else { m.round++; m.arena = (m.arena + 1) % ARENAS.length; newRound(m); }
    }
    return;
  }
  m.clock++;
  const order = m.clock & 1 ? m.p : [...m.p].reverse(); // take turns going first, so neither side wins ties
  const bt = m.beetle;
  for (const p of order) {
    if (p.off) continue;
    const bits = inputs[p.s] | 0;
    if (p.inv > 0) p.inv--;
    if (p.dead > 0) { if (--p.dead <= 0) spawn(m, p); continue; }
    if (p.ride) {
      if ((bits & JUMP) && !p.held) { p.ride = 0; bt.rider = -1; p.vy = -300; p.air = 1; p.drop = 0; p.noRide = 25; }
      p.held = bits & JUMP ? 1 : 0;
    }
    move(p, bits, A);
    if (p.noRide > 0) p.noRide--;
  }
  // beetle
  if (bt.rider >= 0) {
    const r = m.p[bt.rider], dir = r.team ? 1 : -1;
    bt.x += dir * (r.swift ? 23 : 17) * (m.clock > DUSK ? 2 : 1) * DT; bt.face = dir;
    r.x = bt.x; r.y = GROUND - 26; r.vx = r.vy = 0; r.face = dir; r.air = 0; r.pf = 0;
    if (r.team ? bt.x >= A.goal[1] : bt.x <= A.goal[0]) win(m, r.team, 'beetle');
  }
  for (const p of order) {
    if (p.dead > 0) continue;
    if (p.role === 'q') { A.pods.forEach((g, i) => { if (!touchesPod(p, g)) return; if (m.pods[i] !== p.team) { m.pods[i] = p.team; say(m, 'claim', g.x, g.y - 16, p.team); } m.podT[i] = CLAIM_TICKS; }); continue; }
    if (p.role !== 'g' || p.ride) continue;
    // hop onto the beetle from above; landing on an enemy rider bops them off
    if (!p.dew && p.vy > 0 && !(p.noRide > 0) && p.y > GROUND - 34 && p.y < GROUND - 8 && Math.abs(p.x - bt.x) < 26) {
      const r = bt.rider >= 0 ? m.p[bt.rider] : null;
      if (!r) { bt.rider = p.s; p.ride = 1; p.stun = 0; say(m, 'mount', p.x, p.y, p.team); }
      else if (r.team !== p.team) {
        r.ride = 0; r.stun = 40; r.vy = -230; r.vx = r.team ? -190 : 190; r.air = 1; r.noRide = 70; bt.rider = -1;
        p.vy = -240; p.noRide = 20; say(m, 'bop', p.x, p.y, p.team);
      }
      continue;
    }
    if (!p.dew) {
      for (let i = 0; i < A.dew.length; i++) if (!m.dew[i] && Math.abs(dxTo(p.x, A.dew[i][0])) < 15 && Math.abs(p.y - A.dew[i][1]) < 20) { m.dew[i] = 20 * HZ; p.dew = 1; say(m, 'pick', p.x, p.y - 10, p.team); break; }
    } else {
      const j = A.jar[p.team];
      if (Math.abs(p.x - j[0]) < 20 && Math.abs(p.y - j[1]) < 26) { p.dew = 0; p.pod = 0; p.brought++; say(m, 'jar', j[0], j[1] - 20, p.team); if (++m.jar[p.team] >= m.goal) win(m, p.team, 'jar'); continue; }
      const gi = A.pods.findIndex((g, i) => touchesPod(p, g) && podOpen(m, p, i));
      if (gi >= 0) {
        if (++p.pod >= POD_TICKS) { p.pod = 0; p.dew = 0; if (A.pods[gi].kind === 'wing') { p.role = 'k'; p.inv = 20; } else p.swift = 1; say(m, 'morph', p.x, p.y - 12, p.team); }
      } else if (p.pod > 0) p.pod--; // stepping off drains slowly instead of starting over
    }
  }
  for (let i = 0; i < m.dew.length; i++) if (m.dew[i] > 0) m.dew[i]--;
  for (let i = 0; i < m.pods.length; i++) if (m.podT[i] > 0 && --m.podT[i] === 0) m.pods[i] = -1;
  // fights
  for (let i = 0; i < m.size; i++) for (let j = PER; j < PER + m.size; j++) {
    const a = m.p[i], b = m.p[j];
    if (a.dead || b.dead || a.inv || b.inv || !near(a, b, 21, 23)) continue;
    const ha = a.role !== 'g', hb = b.role !== 'g';
    if (!ha && !hb) continue;
    if (!hb) { kill(m, a, b); continue; } if (!ha) { kill(m, b, a); continue; }
    const d = dxTo(a.x, b.x) >= 0 ? 1 : -1, up = b.y - a.y; // up > 0: a is higher
    const fa = a.face === d, fb = b.face === -d;
    if (up > 11) kill(m, a, b); else if (up < -11) kill(m, b, a);
    else if (fa && !fb) kill(m, a, b); else if (fb && !fa) kill(m, b, a);
    else { a.vx = -d * 260; b.vx = d * 260; a.vy = Math.min(a.vy, -90); b.vy = Math.min(b.vy, -90); a.air = b.air = 1; a.stun = b.stun = 9; a.inv = b.inv = 8; say(m, 'clash', a.x + d * 10, a.y - 12, 0); }
  }
}

// ---------- compact snapshots for the network ----------
const R = v => Math.round(v * 10) / 10, ROLE = 'gkq';
export const packPlayer = p => [ROLE.indexOf(p.role), p.swift, p.dew, R(p.x), R(p.y), R(p.vx), R(p.vy), p.face, p.air, p.dead, p.inv, p.ride, p.pod, p.stun, p.held, p.drop, p.coy, p.buf, p.pf, p.kills, p.brought];
export function unpackPlayer(a, s) {
  const [r, swift, dew, x, y, vx, vy, face, air, dead, inv, ride, pod, stun, held, drop, coy, buf, pf, kills, brought] = a;
  return { s, team: teamOf(s), role: ROLE[r], swift, dew, x, y, vx, vy, face, air, dead, inv, ride, pod, stun, held, drop, coy, buf, pf, kills, brought };
}
export const pack = m => ({ a: m.arena, z: m.size, o: m.goal, r: m.round, h: m.phase, t: m.t, c: m.clock, w: m.winner, y: m.how, n: m.wins, j: m.jar, l: m.lives,
  d: m.dew.map(v => (v ? 1 : 0)).join(''), g: m.pods, q: m.podT, b: [R(m.beetle.x), m.beetle.rider, m.beetle.face], p: m.p.map(packPlayer), e: m.ev });
export const unpack = s => ({ arena: s.a, size: s.z, goal: s.o, round: s.r, phase: s.h, t: s.t, clock: s.c, winner: s.w, how: s.y, wins: s.n, jar: s.j, lives: s.l,
  dew: [...s.d].map(Number), pods: s.g, podT: s.q, beetle: { x: s.b[0], rider: s.b[1], face: s.b[2] }, p: s.p.map(unpackPlayer), ev: s.e });
