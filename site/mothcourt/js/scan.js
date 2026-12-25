// Reads a room's QR code with the camera, or from a photo when the live camera isn't available.
let loading, stream = null, timer = 0;
const lib = () => (loading ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/jsqr.js'; s.onload = () => ok(window.jsQR); s.onerror = () => { loading = null; no(new Error('offline')); }; document.head.append(s); }));
const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
// our invite links end in #ABCD
const codeIn = text => (/mothcourt|localhost|127\.0\.0\.1/i.test(text) && /#([A-Za-z]{4})$/.exec(text.trim()) || [])[1]?.toUpperCase() || null;

function look(read, src, w, h, zoom) { // zoom 1 is the whole picture; more looks closer at the middle, for a TV across the room
  const cw = w / zoom, ch = h / zoom, k = Math.min(1, 720 / Math.max(cw, ch)); cv.width = Math.max(1, cw * k | 0); cv.height = Math.max(1, ch * k | 0);
  cx.drawImage(src, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cv.width, cv.height); const d = cx.getImageData(0, 0, cv.width, cv.height);
  return read(d.data, d.width, d.height, { inversionAttempts: 'dontInvert' })?.data || null;
}
export function stopCamera() { clearTimeout(timer); timer = 0; stream?.getTracks().forEach(t => t.stop()); stream = null; }
// calls onText('room', CODE) once, or onText('other') while it sees a QR code that isn't ours
export async function startCamera(video, onText) {
  stopCamera(); if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocamera');
  const [read, s] = await Promise.all([lib(), navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })]);
  stream = s; video.srcObject = s; await video.play().catch(() => {}); let n = 0; const t0 = performance.now();
  const tick = () => {
    if (stream !== s) return; const w = video.videoWidth, h = video.videoHeight;
    if (!w) { if (performance.now() - t0 > 5000) { stopCamera(); return onText('dark'); } } // some iPhones give the installed app a black picture
    else { const text = look(read, video, w, h, [1, 2, 3][n++ % 3]); if (text) { const c = codeIn(text); if (c) { stopCamera(); return onText('room', c); } onText('other'); } }
    timer = setTimeout(tick, 90);
  }; tick();
}
export async function readPhoto(file) {
  const [read, img] = await Promise.all([lib(), new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); })]);
  let other = false; try { for (const z of [1, 1.5, 2, 3, 4]) { const t = look(read, img, img.naturalWidth, img.naturalHeight, z); if (t) { const c = codeIn(t); if (c) return c; other = true; } } } finally { URL.revokeObjectURL(img.src); }
  throw new Error(other ? 'other' : 'none');
}
