// Everything you see in the arena is drawn here, from simple shapes.
import { ARENAS, W, H, GROUND, QUEEN_LIVES, ROUNDS_TO_WIN, POD_TICKS, CLAIM_TICKS, podOpen, wrap } from './sim.js';
export const HUD = 40; // room kept above the arena for the scoreboard
let xmas = false; export const setChristmas = v => { xmas = v; };
export const TEAM = [{ name: 'Ember', c: '#ff7043', d: '#b93a1c', l: '#ffc2a6' }, { name: 'Frost', c: '#8ad4ff', d: '#2f7fb8', l: '#e0f5ff' }];
const INK = '#0c2624', CREAM = '#fbf1cf', TAU = Math.PI * 2;
let c; // current context
const ell = (x, y, a, b, f, r = 0) => { c.fillStyle = f; c.beginPath(); c.ellipse(x, y, a, b, r, 0, TAU); c.fill(); };
const poly = (pts, f) => { c.fillStyle = f; c.beginPath(); pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0], p[1])); c.closePath(); c.fill(); };
const rnd = s => { let v = s * 9301 + 49297; return () => ((v = (v * 9301 + 49297) % 233280) / 233280); };

// ---------- scenery, painted once per arena ----------
const SCENE = [{ sky: '#1f5a52', far: '#194b45', mid: '#133c38', moon: [610, 120, 78] }, { sky: '#1d4f63', far: '#194455', mid: '#133643', moon: [235, 150, 92] }, { sky: '#4d3550', far: '#412c46', mid: '#33233a', moon: [420, 170, 104] }];
const cache = new Map();
function scenery(ai, k) {
  const key = ai + '@' + k.toFixed(2) + xmas; if (cache.has(key)) return cache.get(key);
  if (cache.size > 2) cache.clear();
  const cv = document.createElement('canvas'); cv.width = Math.ceil(W * k); cv.height = Math.ceil(H * k);
  const keep = c; c = cv.getContext('2d'); c.scale(k, k);
  const S = SCENE[ai], A = ARENAS[ai], r = rnd(ai + 3);
  c.fillStyle = S.sky; c.fillRect(0, 0, W, H);
  const [mx, my, mr] = S.moon; c.globalAlpha = .1; ell(mx, my, mr * 1.7, mr * 1.7, CREAM); ell(mx, my, mr * 1.32, mr * 1.32, CREAM); c.globalAlpha = .85; ell(mx, my, mr, mr, '#f0e3b8');
  c.globalAlpha = .35; ell(mx - mr * .3, my - mr * .2, mr * .2, mr * .17, '#d3c18c'); ell(mx + mr * .35, my + mr * .25, mr * .28, mr * .23, '#d3c18c'); ell(mx + mr * .1, my - mr * .55, mr * .11, mr * .09, '#d3c18c'); c.globalAlpha = 1;
  for (let i = 0; i < 46; i++) { c.globalAlpha = .25 + r() * .4; ell(r() * W, r() * 250, 1.1, 1.1, CREAM); } c.globalAlpha = 1;
  for (const [col, n, w0] of [[S.far, 9, 22], [S.mid, 6, 38]]) for (let i = 0; i < n; i++) { // trunks and crowns
    const x = (i + r() * .7) * W / n, w = w0 * (.7 + r() * .6), top = 60 + r() * 130;
    poly([[x - w * .35, top], [x + w * .35, top], [x + w * .8, H], [x - w * .8, H]], col);
    for (let j = 0; j < 5; j++) ell(x + (r() - .5) * w * 3.4, top - r() * 55, w * (1 + r() * .7), w * (.7 + r() * .5), col);
  }
  c.fillStyle = S.mid; for (let x = -10; x < W; x += 11) { const h = 18 + r() * 34; c.beginPath(); c.moveTo(x, GROUND + 4); c.quadraticCurveTo(x + 3, GROUND - h * .6, x + (r() - .5) * 22, GROUND - h); c.quadraticCurveTo(x + 9, GROUND - h * .5, x + 12, GROUND + 4); c.fill(); }
  if (xmas) for (const [x, s] of PINES[ai]) pine(x, GROUND + 2, s, r);
  // ground
  c.fillStyle = '#3b2419'; c.fillRect(0, GROUND, W, H - GROUND); c.fillStyle = '#a9c24e'; c.fillRect(0, GROUND, W, 6);
  c.fillStyle = '#7f9a38'; for (let x = 0; x < W; x += 13) { c.beginPath(); c.arc(x + 6, GROUND + 6, 4 + r() * 3.5, 0, Math.PI); c.fill(); }
  for (let i = 0; i < 40; i++) ell(r() * W, GROUND + 15 + r() * 12, 2 + r() * 3, 1.5, '#573625');
  // branches
  for (const s of A.plats) {
    if (s.ground) continue;
    c.fillStyle = '#3b2419'; c.beginPath(); c.roundRect(s.x - 4, s.y + 1, s.w + 8, 14, 7); c.fill();
    c.fillStyle = '#6d452c'; c.beginPath(); c.roundRect(s.x - 4, s.y, s.w + 8, 10, 5); c.fill();
    c.fillStyle = '#a9c24e'; c.beginPath(); c.roundRect(s.x - 5, s.y - 1, s.w + 10, 5, 2.5); c.fill();
    c.fillStyle = '#7f9a38'; for (let x = s.x + 2; x < s.x + s.w - 4; x += 9 + r() * 9) { c.beginPath(); c.arc(x, s.y + 3, 2.5 + r() * 3, 0, Math.PI); c.fill(); }
    if (r() > .35) { const x = s.x + 10 + r() * (s.w - 20); ell(x, s.y + 17, 7, 3.2, '#7f9a38', .9); ell(x + 6, s.y + 15, 6, 3, '#a9c24e', -.5); }
  }
  if (xmas) winter(A, r);
  // lantern posts: where each side parks the beetle
  A.goal.forEach((x, t) => { c.fillStyle = '#3b2419'; c.fillRect(x - 2.5, GROUND - 58, 5, 58); c.fillRect(x - (t ? 18 : 0), GROUND - 58, 18, 4); const lx = x + (t ? -15 : 15); c.globalAlpha = .22; ell(lx, GROUND - 42, 20, 20, TEAM[t].c); c.globalAlpha = 1; c.fillStyle = INK; c.beginPath(); c.roundRect(lx - 7, GROUND - 53, 14, 20, 4); c.fill(); ell(lx, GROUND - 43, 5, 7, TEAM[t].c); ell(lx, GROUND - 42, 2.5, 4, TEAM[t].l); });
  const set = [cv]; // with lights on, keep one picture per twinkle pattern so each frame stays cheap
  if (xmas) { set.length = 0; for (let i = 0; i < 3; i++) { const q = document.createElement('canvas'); q.width = cv.width; q.height = cv.height; c = q.getContext('2d'); c.drawImage(cv, 0, 0); c.scale(k, k); lights(A, i); set.push(q); } }
  c = keep; cache.set(key, set); return set;
}

// ---------- Christmas: trees, snow and lights; looks only, nothing here changes the rules ----------
const PINES = [[[172, .95], [306, 1.35], [640, 1.15]], [[158, 1.2], [505, .95], [690, 1.1]], [[165, 1.05], [555, 1.3], [672, .9]]];
const BULB = ['#ffd166', '#ff5a45', '#7fd68a', '#fbf1cf'], SNOW = '#f2f8f7', SHADE = '#bcd8dc';
function pine(x, y, s, r) {
  c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = '#3b2419'; c.fillRect(-6, -18, 12, 18);
  [[-12, 46, 46], [-44, 37, 42], [-74, 27, 38]].forEach(([b, w, h], i) => {
    c.fillStyle = ['#1c6148', '#227253', '#2a8460'][i]; c.beginPath(); c.moveTo(0, b - h); c.lineTo(w, b); c.quadraticCurveTo(w / 2, b + 8, 0, b + 3); c.quadraticCurveTo(-w / 2, b + 8, -w, b); c.closePath(); c.fill();
    c.fillStyle = SNOW; c.beginPath(); c.moveTo(0, b - h); c.lineTo(w * .42, b - h * .56); c.quadraticCurveTo(w * .26, b - h * .42, w * .14, b - h * .56); c.quadraticCurveTo(0, b - h * .34, -w * .16, b - h * .56); c.quadraticCurveTo(-w * .28, b - h * .42, -w * .42, b - h * .56); c.closePath(); c.fill();
    for (let j = 0; j < 3 - (i > 1); j++) ell((j - (i > 1 ? .5 : 1)) * w * .55 + r() * 5, b - 7 - r() * 5, 3.4, 3.4, BULB[(i + j) % 3]);
  });
  const st = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 4 : 9.5; st.push([Math.cos(a) * q, -113 + Math.sin(a) * q]); }
  c.globalAlpha = .25; ell(0, -113, 17, 17, '#ffd84d'); c.globalAlpha = 1; poly(st, '#ffd84d'); c.restore();
}
function drift(x, y, w, r) { // a soft cap of snow with a scalloped lower edge
  c.fillStyle = SHADE; c.beginPath(); c.roundRect(x, y - 2, w, 8, 4); c.fill(); c.fillStyle = SNOW; c.beginPath(); c.roundRect(x, y - 3, w, 7, 3.5); c.fill();
  for (let i = x + 5; i < x + w - 5; i += 8 + r() * 8) { c.beginPath(); c.arc(i, y + 2.5, 3 + r() * 3, 0, Math.PI); c.fill(); }
}
function present(x, y, w, h, col, band) { c.fillStyle = col; c.fillRect(x, y - h, w, h); c.fillStyle = band; c.fillRect(x + w / 2 - 2, y - h, 4, h); ell(x + w / 2 - 4.5, y - h - 2.5, 4.5, 2.8, band, .4); ell(x + w / 2 + 4.5, y - h - 2.5, 4.5, 2.8, band, -.4); }
function winter(A, r) {
  drift(-6, GROUND, W + 12, r); c.globalAlpha = .55; for (let i = 0; i < 30; i++) ell(r() * W, GROUND + 13 + r() * 14, 3 + r() * 6, 1.4, SNOW); c.globalAlpha = 1;
  present(96, GROUND - 2, 20, 16, '#7a2f3f', '#e9c46a'); present(119, GROUND - 2, 15, 12, '#2d7a5c', SNOW); present(W - 122, GROUND - 2, 22, 14, '#2d7a5c', '#e9c46a'); present(W - 145, GROUND - 2, 15, 18, '#7a2f3f', SNOW);
  for (const s of A.plats) if (!s.ground) {
    drift(s.x - 5, s.y, s.w + 10, r);
    for (let x = s.x + 9; x < s.x + s.w - 6; x += 26 + r() * 34) { const h = 6 + r() * 8; poly([[x - 2.5, s.y + 12], [x + 2.5, s.y + 12], [x, s.y + 12 + h]], 'rgba(214,238,242,.8)'); }
  }
}
function lights(A, beat) { // a sagging string of bulbs under each branch, taking turns to glow
  const w = A.plats.filter(s => !s.ground).map(s => { const n = Math.max(2, Math.round(s.w / 42)), g = s.w / n, b = []; for (let i = 0; i < n; i++) for (const f of [.2, .5, .8]) b.push([s.x + (i + f) * g, s.y + 13 + 4 * f * (1 - f) * 9]); return { s, n, g, b }; });
  c.strokeStyle = 'rgba(8,24,22,.8)'; c.lineWidth = 1.2; c.beginPath(); for (const { s, n, g } of w) for (let i = 0; i < n; i++) { c.moveTo(s.x + i * g, s.y + 12); c.quadraticCurveTo(s.x + (i + .5) * g, s.y + 30, s.x + (i + 1) * g, s.y + 12); } c.stroke();
  for (const { b } of w) b.forEach(([x, y], i) => { const col = BULB[i % 4], on = (i + beat) % 3 > 0; if (on) { c.globalAlpha = .24; ell(x, y + 2, 5.6, 5.6, col); } c.globalAlpha = on ? 1 : .5; ell(x, y + 2, 2, 2.7, col); }); c.globalAlpha = 1;
}
const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion:reduce)').matches;
function snowfall(t) { if (still) t = 0; c.fillStyle = '#fff'; for (const big of [0, 1]) { c.globalAlpha = big ? .6 : .38; c.beginPath(); for (let i = 0; i < 34; i++) { const v = big ? 30 : 18, z = big ? 1.9 : 1.2, y = (i * 61.7 + t * (v + i % 5 * 3)) % (H + 10) - 5, x = wrap(i * 97.3 + big * 40 + Math.sin(t * .7 + i) * 14 + t * 5); c.moveTo(x + z, y); c.arc(x, y, z, 0, TAU); } c.fill(); } c.globalAlpha = 1; }

// ---------- things ----------
function dewdrop(x, y, s = 1) { c.globalAlpha = .22; ell(x, y, 9 * s, 9 * s, '#c9fff0'); c.globalAlpha = 1; c.fillStyle = '#7fe8d8'; c.beginPath(); c.moveTo(x, y - 8 * s); c.bezierCurveTo(x + 2 * s, y - 3 * s, x + 5.5 * s, y - 1 * s, x + 5.5 * s, y + 2 * s); c.arc(x, y + 2 * s, 5.5 * s, 0, Math.PI); c.bezierCurveTo(x - 5.5 * s, y - 1 * s, x - 2 * s, y - 3 * s, x, y - 8 * s); c.fill(); ell(x - 1.8 * s, y + 1 * s, 1.5 * s, 2 * s, '#fff'); }
function jar(x, y, t, n, goal) {
  const T = TEAM[t], w = 34, h = 44, f = goal ? n / goal : 0;
  c.globalAlpha = .18; ell(x, y - 24, 34, 34, T.c); c.globalAlpha = 1;
  c.fillStyle = 'rgba(230,255,250,.2)'; c.beginPath(); c.roundRect(x - w / 2, y - h, w, h, 9); c.fill();
  c.save(); c.beginPath(); c.roundRect(x - w / 2 + 2, y - h + 2, w - 4, h - 4, 8); c.clip(); c.fillStyle = '#7fe8d8'; c.fillRect(x - w / 2, y - h * f, w, h); c.fillStyle = '#c9fff0'; if (n) c.fillRect(x - w / 2, y - h * f, w, 2.5); c.restore();
  c.strokeStyle = T.c; c.lineWidth = 2.5; c.beginPath(); c.roundRect(x - w / 2, y - h, w, h, 9); c.stroke();
  c.fillStyle = T.c; c.beginPath(); c.roundRect(x - 14, y - h - 6, 28, 8, 3); c.fill();
  label(n, x, y - 16, 17, '#fff', 'center', INK);
}
export function label(s, x, y, size, col, align = 'center', line) { c.font = `${size}px Lilita, sans-serif`; c.textAlign = align; c.textBaseline = 'middle'; if (line) { c.lineJoin = 'round'; c.strokeStyle = line; c.lineWidth = size * .24; c.strokeText(s, x, y); } c.fillStyle = col; c.fillText(s, x, y); }
const bolt = (x, y, s, f) => poly([[x + 2 * s, y - 8 * s], [x - 5 * s, y + 1.5 * s], [x - .5 * s, y + 1.5 * s], [x - 2 * s, y + 8 * s], [x + 5 * s, y - 2 * s], [x + .5 * s, y - 2 * s]], f);
// The one "bring your dew here" sign, shared by cocoons and your jar: a soft ring that breathes outward
function beckon(x, y, r, t) {
  const f = still ? .35 : (t * .8) % 1; c.strokeStyle = '#d9fff6'; c.lineWidth = 2.6; c.globalAlpha = .75 * (1 - f); c.beginPath(); c.arc(x, y, r + f * 13, 0, TAU); c.stroke();
  c.globalAlpha = .2 + (still ? 0 : Math.sin(t * 5) * .06); ell(x, y, r + 3, r + 3, '#d9fff6'); c.globalAlpha = 1;
}
function pod(g, owner, t, left = 0, age = 9) {
  const no = age < .5 ? 1 - age / .5 : 0, red = no > .25; // refused: one small red bounce
  const x = g.x, y = g.y - (no && !still ? Math.abs(Math.sin(age * 12.6)) * 9 * no : 0), col = red ? '#f0705f' : owner < 0 ? CREAM : TEAM[owner].c, dk = red ? '#a02c24' : owner < 0 ? '#a08a52' : TEAM[owner].d, b = Math.sin(t * 2 + x) * .6;
  c.globalAlpha = .16; ell(x, y - 17, 25, 25, col); c.globalAlpha = 1;
  ell(x, y - 17, 13.5, 18 + b, dk); ell(x, y - 18, 11, 15.5 + b, col);
  c.strokeStyle = dk; c.lineWidth = 1.4; for (const k of [-9, 7]) { c.beginPath(); c.ellipse(x, y - 18 + k, 9.5, 3, 0, .15, Math.PI - .15); c.stroke(); }
  if (owner >= 0 && left > 0) { c.strokeStyle = TEAM[owner].c; c.lineWidth = 3; c.beginPath(); c.arc(x, g.y - 17, 20, -Math.PI / 2, -Math.PI / 2 + TAU * left / CLAIM_TICKS); c.stroke(); } // time left on the claim
  if (g.kind === 'swift') bolt(x, y - 18, .95, INK); else { ell(x - 4.6, y - 20, 4.8, 3.4, INK, .5); ell(x + 4.6, y - 20, 4.8, 3.4, INK, -.5); ell(x - 3.6, y - 14.5, 3, 2.6, INK, -.4); ell(x + 3.6, y - 14.5, 3, 2.6, INK, .4); }
}
function eyes(x, y, s, look = 1) { for (const d of [-1, 1]) { ell(x + d * 3.1 * s, y, 2.7 * s, 3.1 * s, '#fff'); ell(x + d * 3.1 * s + look * .9 * s, y + .4 * s, 1.4 * s, 1.8 * s, INK); } }
function speedLines(p, t) { c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1.5; for (let i = 0; i < 3; i++) { const o = (t * 60 + i * 9) % 14; c.beginPath(); c.moveTo(-14 - o, -5 - i * 6); c.lineTo(-21 - o, -5 - i * 6); c.stroke(); } }
function grub(p, T, t) {
  const w = Math.abs(p.vx) > 12 && !p.air ? Math.sin(t * 16) : 0, up = p.air ? -2 : 0;
  if (p.swift) speedLines(p, t);
  for (let i = 3; i > 0; i--) { const y = -7 + (w * (i % 2 ? 2 : -2)) + (p.air ? i * 1.6 : 0); ell(-i * 5 + 3, y, 7.2 - i * .7, 7.2 - i * .6, i % 2 ? T.d : T.c); ell(-i * 5 + 3, -1.2, 2, 1.6, INK); }
  ell(4, -11 + up, 9.6, 9.6, T.c); ell(5.5, -7.5 + up, 6, 4, T.l); eyes(6, -12.5 + up, 1);
  c.strokeStyle = T.d; c.lineWidth = 1.7; for (const d of [0, 5]) { c.beginPath(); c.moveTo(2 + d, -19 + up); c.quadraticCurveTo(1 + d, -24 + up, 4 + d * 1.4, -26 + up); c.stroke(); ell(4 + d * 1.4, -26 + up, 1.7, 1.7, T.l); }
  if (p.dew) dewdrop(-3, -30 + up + Math.sin(t * 5) * 1, 1.05);
}
function moth(p, T, t, queen) {
  const s = queen ? 1.22 : 1, beat = p.air ? Math.sin(t * 26 + p.s) : Math.sin(t * 3 + p.s) * .15 - .65, wy = beat * 9;
  c.save(); c.scale(s, s); if (p.swift) speedLines(p, t);
  for (const d of [-1, 1]) { // wings
    const fold = .62 + .38 * (1 - Math.abs(beat) * .5);
    c.fillStyle = d < 0 ? T.d : T.c; c.beginPath(); c.moveTo(0, -13); c.bezierCurveTo(d * 9 * fold, -27 - wy, d * 25 * fold, -25 - wy, d * 21 * fold, -12 - wy * .4); c.bezierCurveTo(d * 23 * fold, -3, d * 11 * fold, 2, 0, -8); c.fill();
    ell(d * 14 * fold, -16 - wy * .7, 3.8, 3.8, T.l); ell(d * 14 * fold, -16 - wy * .7, 1.8, 1.8, queen ? T.d : INK); if (queen) ell(d * 11 * fold, -5 - wy * .2, 2.4, 2.4, T.l);
  }
  ell(0, -8, 5.8, 9, T.l); c.fillStyle = T.d; c.fillRect(-5, -7.5, 10, 2.2); c.fillRect(-4.4, -3.4, 8.8, 2);
  ell(1.5, -17.5, 7.2, 6.8, T.l); eyes(3, -17.8, .92);
  if (queen) { poly([[-5.5, -22], [-6.5, -31], [-2.2, -27], [1.5, -33], [5, -27], [9.3, -31], [8.3, -22]], '#ffd84d'); ell(1.5, -26, 1.7, 1.7, '#e0453a'); }
  else { ell(1, -22.5, 6.8, 3.6, T.d); poly([[-1, -24], [1, -31], [3.4, -24]], T.d); }
  poly([[7, -10], [queen ? 25 : 23, -8.6], [7, -6.4]], CREAM); ell(7.5, -8.3, 2.4, 2.8, '#6d452c'); // thorn
  c.restore();
}
function beetle(b, t, busy) {
  const x = b.x, y = GROUND, k = busy ? Math.sin(t * 9) : 0; c.save(); c.translate(x, y); c.scale(b.face, 1);
  c.strokeStyle = INK; c.lineWidth = 3; c.lineCap = 'round'; for (let i = -1; i < 2; i++) { c.beginPath(); c.moveTo(i * 11, -8); c.lineTo(i * 14 + k * 3 * (i || 1), -1); c.stroke(); }
  c.globalAlpha = .2 + Math.sin(t * 3) * .05; ell(-4, -16, 36, 27, '#ffe46b'); c.globalAlpha = 1;
  ell(20, -12, 9.5, 8.5, INK); eyes(23, -14, .9); c.strokeStyle = INK; c.lineWidth = 2.4; c.beginPath(); c.moveTo(26, -18); c.quadraticCurveTo(34, -26, 30, -30); c.stroke();
  c.fillStyle = '#7c5a12'; c.beginPath(); c.ellipse(-3, -7, 25, 21, 0, Math.PI, TAU); c.fill(); c.fillStyle = '#f6c62f'; c.beginPath(); c.ellipse(-3, -8, 22, 18, 0, Math.PI, TAU); c.fill(); c.fillStyle = '#fff0a3'; c.beginPath(); c.ellipse(-7, -14, 11, 7.5, -.2, Math.PI, TAU); c.fill();
  c.strokeStyle = '#7c5a12'; c.lineWidth = 2; c.beginPath(); c.moveTo(-3, -26); c.lineTo(-3, -8); c.stroke(); for (const [a, b2] of [[-14, -13], [7, -16], [10, -11]]) ell(a, b2, 2.2, 2.2, '#7c5a12'); c.restore();
}

// ---------- sparks and floating words ----------
const bits = [];
export function burst(k, x, y, team) {
  const T = TEAM[team] || TEAM[0], add = (n, col, v, g = 260) => { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, q = v * (.35 + Math.random()); bits.push({ x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q - 40, g, r: 1.6 + Math.random() * 3, col, t: 0, l: .45 + Math.random() * .5 }); } };
  if (k === 'kill') add(16, T.c, 130), add(6, CREAM, 80); if (k === 'queen') add(34, T.c, 190), add(16, '#ffd84d', 150);
  if (k === 'pick') add(4, '#c9fff0', 50, 80); if (k === 'jar') { add(10, '#7fe8d8', 90); bits.push({ word: '+1', x, y: y - 34, vx: 0, vy: -30, g: 0, col: '#c9fff0', t: 0, l: .9 }); }
  if (k === 'morph') add(20, T.l, 120, 60); if (k === 'claim') add(10, T.c, 80, 60); if (k === 'clash') add(9, CREAM, 150); if (k === 'bop') add(9, T.c, 110); if (k === 'win') for (let i = 0; i < 5; i++) { x = 120 + i * 150; y = 90; add(12, i % 2 ? T.c : '#ffd84d', 200); }
}
export const clearBits = () => { bits.length = 0; };
function sparks(dt) { for (let i = bits.length; i--;) { const b = bits[i]; b.t += dt; if (b.t > b.l) { bits.splice(i, 1); continue; } b.vy += b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; c.globalAlpha = 1 - (b.t / b.l) ** 2; if (b.word) label(b.word, b.x, b.y, 20, b.col, 'center', INK); else ell(b.x, b.y, b.r, b.r, b.col); } c.globalAlpha = 1; }

function hud(m) {
  const A = ARENAS[m.arena];
  for (const t of [0, 1]) {
    const X = v => (t ? W - v : v), al = t ? 'right' : 'left', T = TEAM[t];
    c.fillStyle = 'rgba(9,30,28,.72)'; c.beginPath(); c.roundRect(t ? W - 296 : 6, 5, 290, 30, 10); c.fill();
    label(T.name, X(17), 21, 19, T.c, al);
    for (let i = 0; i < QUEEN_LIVES; i++) { const x = X(96 + i * 23), on = i < m.lives[t]; c.globalAlpha = on ? 1 : .25; poly([[x - 9, 28], [x - 10, 14], [x - 4.5, 19.5], [x, 11], [x + 4.5, 19.5], [x + 10, 14], [x + 9, 28]], on ? '#ffd84d' : CREAM); c.globalAlpha = 1; }
    if (m.goal) { dewdrop(X(178), 20, 1.05); label(`${m.jar[t]}/${m.goal}`, X(191), 21, 19, '#fff', al); }
    for (let i = 0; i < ROUNDS_TO_WIN; i++) { const x = X(258 + i * 20); c.strokeStyle = T.c; c.lineWidth = 2.5; c.beginPath(); c.arc(x, 20, 6.5, 0, TAU); c.stroke(); if (i < m.wins[t]) ell(x, 20, 6.5, 6.5, T.c); }
  }
  if (m.size === 1) return;
  // the beetle's progress between the two lanterns
  const a = A.goal[0], f = (m.beetle.x - a) / (A.goal[1] - a), bx = 330 + f * 180; c.fillStyle = 'rgba(9,30,28,.72)'; c.beginPath(); c.roundRect(314, 5, 212, 30, 10); c.fill();
  c.lineWidth = 4; c.lineCap = 'round'; c.strokeStyle = TEAM[0].c; c.beginPath(); c.moveTo(330, 20); c.lineTo(420, 20); c.stroke(); c.strokeStyle = TEAM[1].c; c.beginPath(); c.moveTo(420, 20); c.lineTo(510, 20); c.stroke();
  ell(bx, 20, 11, 9, '#7c5a12'); ell(bx, 19, 9, 7, '#f6c62f'); ell(bx - 2, 17, 4, 2.6, '#fff0a3');
}

// On long phones the score stands in the strips beside the arena instead of above it
function hudSide(m, v) {
  for (const t of [0, 1]) {
    const T = TEAM[t]; c.save(); c.translate(t ? v.r : v.l, v.y); c.scale(v.s, v.s);
    label(T.name, 0, 0, 17, T.c);
    for (let i = 0; i < QUEEN_LIVES; i++) { const x = (i - 1) * 19, on = i < m.lives[t]; c.globalAlpha = on ? 1 : .25; poly([[x - 7.5, 29], [x - 8.5, 17], [x - 3.8, 21.5], [x, 14.5], [x + 3.8, 21.5], [x + 8.5, 17], [x + 7.5, 29]], on ? '#ffd84d' : CREAM); c.globalAlpha = 1; }
    let y = 45; if (m.goal) { dewdrop(-20, y - 1, .85); label(`${m.jar[t]}/${m.goal}`, -11, y, 16, '#fff', 'left'); y += 20; }
    for (let i = 0; i < ROUNDS_TO_WIN; i++) { const x = (i - .5) * 18; c.strokeStyle = T.c; c.lineWidth = 2.2; c.beginPath(); c.arc(x, y, 5.2, 0, TAU); c.stroke(); if (i < m.wins[t]) ell(x, y, 5.2, 5.2, T.c); }
    c.restore();
  }
}

// ---------- the whole picture ----------
// view: {k: px per world unit, ox, oy: world origin on the canvas}
export function draw(ctx, m, o) {
  c = ctx; const { k, t, dt, me = -1, names = [], nope = {}, hudOn = true, ox = 0, oy = 0, edge = H } = o, A = ARENAS[m.arena];
  c.save(); c.translate(ox, oy); const pics = scenery(m.arena, k); c.drawImage(pics[Math.floor(t * 1.4) % pics.length], 0, 0); c.scale(k, k);
  c.beginPath(); c.rect(0, 0, W, H); c.clip();
  const mine = me >= 0 && m.phase === 'play' && !m.p[me].dead && m.p[me].dew ? m.p[me] : null; // I am carrying dew: show where it can go
  if (mine) { const j = A.jar[mine.team]; beckon(j[0], j[1] - 23, 27, t); A.pods.forEach((g, i) => { if (podOpen(m, mine, i)) beckon(g.x, g.y - 17, 25, t); }); }
  if (m.size > 1) A.jar.forEach((j, i) => jar(j[0], j[1], i, m.jar[i], m.goal));
  if (m.size > 1) A.pods.forEach((g, i) => pod(g, m.pods[i], t, m.podT[i], nope[i] == null ? 9 : t - nope[i]));
  if (m.size > 1) A.dew.forEach((d, i) => { if (!m.dew[i]) dewdrop(d[0], d[1] - 9 + Math.sin(t * 3 + i) * 1.5, .9); });
  if (m.size > 1) beetle(m.beetle, t, m.beetle.rider >= 0);
  const list = [...m.p].sort((a, b) => (a.s === me) - (b.s === me));
  for (const p of list) {
    if (p.dead > 0) continue; const T = TEAM[p.team];
    for (const x of [p.x, p.x < 40 ? p.x + W : p.x > W - 40 ? p.x - W : null]) {
      if (x == null) continue; c.save(); c.translate(x, p.y);
      if (p.s === me) { const b = Math.sin(t * 6) * 2, top = p.role === 'q' ? -54 : p.dew ? -50 : -42; c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2; c.beginPath(); c.ellipse(0, 0, 15, 4, 0, 0, TAU); c.stroke(); poly([[-7, top - 9 + b], [7, top - 9 + b], [0, top + b]], '#fff'); }
      else if (names[p.s]) label(names[p.s], 0, p.role === 'q' ? -56 : p.dew ? -52 : -43, 14, T.l, 'center', INK);
      if (p.inv > 0 && p.inv % 12 < 5) c.globalAlpha = .45;
      if (p.pod > 0) { c.save(); c.strokeStyle = '#fff'; c.lineWidth = 3.5; c.beginPath(); c.arc(0, -16, 24, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, p.pod / POD_TICKS)); c.stroke(); c.restore(); }
      if (p.stun > 12) label('?', 0, -36, 16, '#ffd84d', 'center', INK);
      c.scale(p.face < 0 ? -1.2 : 1.2, 1.2); if (p.role === 'g') grub(p, T, t); else moth(p, T, t, p.role === 'q'); c.restore();
    }
  }
  if (m.size > 1 && edge < GROUND - 14) { // the beetle is below the picture: mark where it is, ringed in its rider's colour
    const x = m.beetle.x, y = edge - 13, r = m.beetle.rider; ell(x, y, 13, 11, 'rgba(9,30,28,.8)'); if (r >= 0) { c.strokeStyle = TEAM[m.p[r].team].c; c.lineWidth = 2.5; c.beginPath(); c.ellipse(x, y, 13, 11, 0, 0, TAU); c.stroke(); }
    ell(x, y, 8.5, 6.5, '#7c5a12'); ell(x, y - .8, 7, 5.2, '#f6c62f'); poly([[x - 4, y + 7.5], [x + 4, y + 7.5], [x, y + 12]], '#f6c62f');
  }
  if (xmas) snowfall(t); sparks(dt); c.restore(); if (o.side) hudSide(m, o.side); else if (hudOn) { c.save(); c.translate(ox, oy - HUD * k); c.scale(k, k); hud(m); c.restore(); }
}
