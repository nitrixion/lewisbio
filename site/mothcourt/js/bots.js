// Computer players. They press the same four buttons a person does.
import { ARENAS, W, GROUND, HZ, LEFT, RIGHT, DOWN, JUMP, dxTo, wrap } from './sim.js';

// ---------- a walking map for grubs: which platform leads to which ----------
const navs = new Map();
export function nav(ai) {
  if (navs.has(ai)) return navs.get(ai);
  const P = ARENAS[ai].plats, n = P.length, E = P.map(() => []);
  const spans = s => (s.ground ? [[0, W]] : [[s.x, s.x + s.w]]);
  for (let a = 0; a < n; a++) for (let b = 1; b < n; b++) {
    const rise = P[a].y - P[b].y; if (a === b || rise <= 0 || rise > 70) continue;
    const l = Math.max(P[a].ground ? 0 : P[a].x, P[b].x), r = Math.min(P[a].ground ? W : P[a].x + P[a].w, P[b].x + P[b].w);
    if (r - l >= 14) E[a].push({ to: b, up: 1, l: l + 5, r: r - 5 });
    else if (r - l > -45) { const right = P[b].x > P[a].x; E[a].push({ to: b, up: 1, l: right ? P[a].x + P[a].w - 8 : P[a].x + 4, r: right ? P[a].x + P[a].w - 4 : P[a].x + 8, side: right ? 1 : -1 }); }
  }
  for (let a = 1; a < n; a++) { // drop through the floor
    const runs = {};
    for (let x = P[a].x + 6; x < P[a].x + P[a].w - 5; x += 6) {
      let best = 0; for (let b = 1; b < n; b++) if (P[b].y > P[a].y && x > P[b].x && x < P[b].x + P[b].w && (best === 0 || P[b].y < P[best].y)) best = b;
      (runs[best] ||= []).push(x);
    }
    for (const b in runs) E[a].push({ to: +b, up: 0, l: runs[b][0], r: runs[b][runs[b].length - 1] });
  }
  const next = P.map((_, goal) => { // breadth-first back from each goal
    const d = Array(n).fill(1e9), via = Array(n).fill(null); d[goal] = 0;
    for (let k = 0; k < n; k++) for (let a = 0; a < n; a++) for (const e of E[a]) { const c = d[e.to] + (e.up ? 1.3 : 1); if (c < d[a] - 1e-9) { d[a] = c; via[a] = e; } }
    return { d, via };
  });
  const out = { next, at: (x, y) => { let i = P.findIndex(s => !s.ground && Math.abs(s.y - y) < 3 && x >= s.x - 6 && x <= s.x + s.w + 6); return i < 0 ? 0 : i; } };
  navs.set(ai, out); return out;
}

const LEVEL = { easy: { think: 26, slip: .3, flap: 16, dodge: .45 }, normal: { think: 13, slip: .1, flap: 11, dodge: .75 }, hard: { think: 6, slip: 0, flap: 8, dodge: 1 } };
export function newBot(level = 'normal') { return { lv: LEVEL[level] || LEVEL.normal, job: '', until: 0, wait: 0, bits: 0, cool: 0, tx: 0, ty: 0, tag: null }; }
const pick = a => a[Math.random() * a.length | 0];
const far = (a, x, y) => Math.abs(dxTo(a.x, x)) + Math.abs(a.y - y);

export function think(m, p, b) {
  if (m.phase !== 'play' || p.dead) { b.job = ''; return 0; }
  if (b.cool > 0) b.cool--;
  if (--b.wait <= 0) { b.wait = b.lv.think + (Math.random() * 5 | 0); plan(m, p, b); }
  return p.role === 'g' ? walk(m, p, b) : fly(m, p, b);
}

function plan(m, p, b) {
  const A = ARENAS[m.arena], foes = m.p.filter(q => q.team !== p.team && !q.dead), mates = m.p.filter(q => q.team === p.team && !q.dead && q !== p), bt = m.beetle;
  b.tag = null; b.sit = 0;
  const go = (x, y) => { b.tx = x; b.ty = y; };
  if (p.role === 'g') {
    const hurry = p.team ? bt.x < 250 : bt.x > W - 250; // the other side is close to parking the beetle
    if (!b.job || m.clock > b.until) {
      const armed = mates.filter(q => q.role === 'k').length, r = Math.random();
      b.job = r < (armed ? .05 : .25) ? 'knight' : r < .58 ? 'jar' : 'ride';
      if (m.jar[p.team] >= m.goal - Math.ceil(m.goal / 4)) b.job = 'jar';
      b.swiftFirst = Math.random() < .22; b.until = m.clock + (14 + Math.random() * 12) * HZ;
    }
    const foeRider = bt.rider >= 0 && m.p[bt.rider].team !== p.team, mateRider = bt.rider >= 0 && !foeRider;
    let job = b.job; if (hurry && foeRider && !p.dew) job = 'ride'; if (job === 'ride' && mateRider && !p.ride) job = 'jar';
    if (p.ride) { const scary = foes.some(q => q.role !== 'g' && far(p, q.x, q.y) < 60); b.hop = scary && Math.random() < .08; return; }
    if (job === 'ride' && !p.dew) { b.sit = 1; return go(bt.x, GROUND); }
    if (!p.dew) {
      let best = -1, bd = 1e9; const N = nav(m.arena), here = N.at(p.x, p.y);
      A.dew.forEach((d, i) => { if (m.dew[i]) return; const c = N.next[N.at(d[0], d[1])].d[here] * 60 + Math.abs(dxTo(p.x, d[0])) * .6 + (i * 37 + p.s * 53) % 50; if (c < bd) { bd = c; best = i; } });
      if (best >= 0) go(...A.dew[best]); return;
    }
    const want = b.swiftFirst && !p.swift ? 'swift' : job === 'knight' ? 'wing' : '';
    const pods = want ? A.pods.filter((g, i) => g.kind === want && (m.pods[i] < 0 || m.pods[i] === p.team)) : [];
    if (pods.length) { const g = pods.sort((x, y) => far(p, x.x, x.y) - far(p, y.x, y.y))[0]; return go(g.x, g.y); }
    return go(...A.jar[p.team]);
  }
  // winged: queens and knights
  const armed = foes.filter(q => q.role !== 'g');
  const danger = armed.find(q => !q.inv && far(p, q.x, q.y) < (p.role === 'q' ? 120 : 80) && q.y < p.y + (p.role === 'q' ? 12 : -6));
  if (danger && Math.random() < b.lv.dodge * (m.size === 1 ? .5 : p.role === 'q' ? 1 : .6)) return go(wrap(p.x - Math.sign(dxTo(p.x, danger.x) || 1) * 110), Math.max(52, Math.min(p.y, danger.y) - 60));
  if (p.role === 'q') {
    const free = A.pods.map((g, i) => [g, i]).filter(([g, i]) => m.pods[i] !== p.team).sort((x, y) => far(p, x[0].x, x[0].y) - far(p, y[0].x, y[0].y))[0];
    if (free && far(p, free[0].x, free[0].y) < 330 && Math.random() < .2) return go(free[0].x, free[0].y - 6);
  }
  // a queen guards her half and picks her fights; knights roam, and only some go hunting for the crown
  const home = A.queen[p.team], hunter = p.role === 'k' && (p.s + m.round + (m.clock / 1500 | 0)) % 3 === 0;
  const score = q => {
    let c = far(p, q.x, q.y) + (q.ride ? -210 : 0) + (q.dew ? -50 : 0) + (q.inv ? 200 : 0);
    if (q.role === 'q') c += hunter ? -20 : 230;
    if (p.role === 'q' && m.size > 1) { c += Math.max(0, Math.abs(dxTo(home[0], q.x)) - 190) * 1.5; if (q.role !== 'g') c += q.y > p.y + 14 ? 40 : 260; }
    return c;
  };
  const t = foes.sort((x, y) => score(x) - score(y))[0];
  if (p.role === 'q' && (!t || m.size > 1 && score(t) > 330)) return go(home[0] + Math.sin(m.clock / 90) * 60, home[1] - 34);
  if (t) { b.tag = t.s; go(t.x, t.y); }
}

function walk(m, p, b) {
  if (p.ride) { if (b.hop) { b.hop = 0; return JUMP; } return 0; }
  const A = ARENAS[m.arena], P = A.plats, N = nav(m.arena);
  if (p.air) { let o = p.vy < 0 && b.bits & JUMP ? JUMP : 0; const tx = b.airX ?? p.x, d = dxTo(p.x, tx); if (Math.abs(d) > 5) o |= d > 0 ? RIGHT : LEFT; return b.bits = o; }
  const here = p.pf, goal = b.sit ? 0 : N.at(b.tx, b.ty); let o = 0;
  if (here === goal) {
    let d = dxTo(p.x, b.tx);
    if (!P[here].ground) d = b.tx - p.x;
    if (b.sit) { b.airX = m.beetle.x; if (Math.abs(d) > 30) o = d > 0 ? RIGHT : LEFT; else if (!p.held) o = JUMP; }
    else { b.airX = b.tx; if (Math.abs(d) > 4) o = d > 0 ? RIGHT : LEFT; }
    return b.bits = o;
  }
  const e = N.next[goal].via[here]; if (!e) return b.bits = 0;
  const tx = Math.max(e.l, Math.min(e.r, p.x)), d = P[here].ground ? dxTo(p.x, tx) : tx - p.x;
  if (Math.abs(d) > 3) return b.bits = d > 0 ? RIGHT : LEFT;
  if (e.up) { b.airX = e.side ? (e.side > 0 ? P[e.to].x + 16 : P[e.to].x + P[e.to].w - 16) : tx; if (Math.random() < b.lv.slip * .2) return b.bits = 0; return b.bits = p.held ? 0 : JUMP; }
  b.airX = tx; return b.bits = DOWN;
}

function fly(m, p, b) {
  let { tx, ty } = b; const t = b.tag != null ? m.p[b.tag] : null;
  if (t && !t.dead) { tx = t.x + (b.lv.think < 20 ? t.vx * .12 : 0); ty = t.y - (t.role === 'g' ? 2 : 20); }
  const d = dxTo(p.x, tx); let o = Math.abs(d) > 5 ? (d > 0 ? RIGHT : LEFT) : 0;
  if (p.y > ty + 3 && b.cool <= 0 && p.vy > -90) { b.cool = b.lv.flap; return o | JUMP; }
  if (p.y < ty - 26 && Math.abs(d) < 120) o |= DOWN;
  return o;
}
