// Tiny synthesised sounds, so there is nothing to download.
let ac, out, muted = false; try { muted = localStorage.getItem('mc-mute') === '1'; } catch {}
export const isMuted = () => muted;
export function setMuted(v) { muted = v; try { localStorage.setItem('mc-mute', v ? '1' : '0'); } catch {} }
export function unlock() { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (!out) { out = ac.createGain(); out.gain.value = .22; out.connect(ac.destination); } if (ac.state !== 'running') ac.resume().catch(() => {}); } catch {} }
function tone(f0, f1, len, type = 'square', vol = .5, wait = 0) { const t = ac.currentTime + wait, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g); g.connect(out); o.start(t); o.stop(t + len + .02); }
const S = {
  jump: () => tone(260, 480, .11, 'triangle', .5), flap: () => tone(190, 320, .07, 'triangle', .4), pick: () => tone(620, 980, .08, 'sine', .6),
  jar: () => { tone(660, 660, .08, 'sine', .7); tone(990, 990, .16, 'sine', .7, .08); }, kill: () => tone(420, 70, .22, 'sawtooth', .45),
  queen: () => { tone(520, 60, .6, 'sawtooth', .6); tone(260, 45, .7, 'square', .4, .08); }, clash: () => tone(1300, 700, .07, 'square', .3),
  morph: () => [440, 554, 659, 880].forEach((f, i) => tone(f, f, .1, 'triangle', .6, i * .06)), claim: () => tone(330, 660, .14, 'triangle', .5),
  mount: () => tone(180, 360, .18, 'square', .3), bop: () => tone(520, 140, .16, 'square', .4), go: () => { tone(523, 523, .1, 'square', .4); tone(784, 784, .25, 'square', .4, .12); },
  tick: () => tone(392, 392, .08, 'square', .3), win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, f, .16, 'square', .35, i * .12)),
};
export function play(k) { if (muted || !ac || ac.state !== 'running' || !S[k]) return; try { S[k](); } catch {} }
export function buzz(ms) { try { navigator.vibrate?.(ms); } catch {} }
