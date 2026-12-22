import GLYPHS from './glyphs.json' with { type: 'json' };

/* Reads the clock, speed and altitude from the graphics along the bottom of the SpaceX webcast.
   The pictures stay in this browser: nothing is stored or sent. Digit shapes: flight-replay (MIT). */
const TW = 20, TH = 24, norm = (v) => { let m = 0; for (const x of v) m += x; m /= v.length; let s = 0; for (let i = 0; i < v.length; i++) { v[i] -= m; s += v[i] * v[i]; } s = Math.sqrt(s) || 1; for (let i = 0; i < v.length; i++) v[i] /= s; return v; };
const T = Object.entries(GLYPHS).map(([d, b]) => [d, norm(Float32Array.from(atob(b), (c) => c.charCodeAt(0)))]);

/** Best digit for the bright blob in a grey image, with its score (1 = perfect). */
function classify(g, W, b) {
  const v = new Float32Array(TW * TH), k = b.h / TH, x0 = b.x + b.w / 2 - TW / 2 * k; for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) { const x = x0 + (i + 0.5) * k - 0.5, y = b.y + (j + 0.5) * k - 0.5; if (x < b.x - 1 || x > b.x + b.w) continue; const xi = Math.max(0, Math.floor(x)), yi = Math.max(0, Math.floor(y)), fx = x - xi, fy = y - yi, o = yi * W + xi; v[j * TW + i] = Math.max(0, (g[o] * (1 - fx) + g[o + 1] * fx) * (1 - fy) + (g[o + W] * (1 - fx) + g[o + W + 1] * fx) * fy - 90); }
  norm(v); let best = ['', -1], next = -1; for (const [d, t] of T) { let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * t[i]; if (s > best[1]) { next = best[1]; best = [d, s]; } else if (s > next) next = s; } return { d: best[0], s: best[1], gap: best[1] - next };
}
/** Connected bright blobs. */
function blobs(g, W, H, level) {
  const seen = new Uint8Array(W * H), stack = [], out = [];
  for (let p = 0; p < W * H; p++) { if (seen[p] || g[p] < level) continue; let x0 = W, x1 = 0, y0 = H, y1 = 0, n = 0; stack.push(p); seen[p] = 1; while (stack.length) { const q = stack.pop(), x = q % W, y = (q / W) | 0; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (const r of [x ? q - 1 : -1, x < W - 1 ? q + 1 : -1, q - W, q + W]) if (r >= 0 && r < W * H && !seen[r] && g[r] >= level) { seen[r] = 1; stack.push(r); } } if (n > 5) out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n }); }
  return out;
}
/** g: grey pixels of the bottom part of the frame, W wide. Returns { t, left: {speed, alt}, right: {speed, alt} }. */
export function readStrip(g, W, H) {
  const all = blobs(g, W, H, 150), sets = [all, blobs(g, W, H, 120), blobs(g, W, H, 95), blobs(g, W, H, 70)], any = (f) => sets.some((s) => s.some(f)), lo = W * 0.0095, hi = W * 0.024, digits = all.filter((b) => b.h >= lo && b.h <= hi && b.w < b.h * 0.95 && b.w > b.h * 0.2 && b.x > 1 && b.x + b.w < W - 2 && b.y + b.h < H - 2).map((b) => ({ ...b, ...classify(g, W, b) })).filter((b) => b.s > 0.735 && b.gap > 0.03).sort((a, b) => a.x - b.x);
  const used = new Set(), res = { t: null, left: {}, right: {} };
  for (const a of digits) { if (used.has(a)) continue; const run = [a]; used.add(a); for (const b of digits) { const l = run[run.length - 1]; if (!used.has(b) && b.x > l.x && b.x - l.x - l.w < l.h * 0.95 && Math.abs(b.y + b.h - l.y - l.h) < l.h * 0.12 && Math.abs(b.h - l.h) < l.h * 0.14) { run.push(b); used.add(b); } }
    const L = run[run.length - 1], hgt = a.h, base = a.y + a.h, text = run.map((r) => r.d).join('');
    if (run.length === 6) { const colon = (i) => any((b) => b.x > run[i].x + run[i].w - 1 && b.x + b.w < run[i + 1].x + 1 && b.h < hgt * 0.35); if (colon(1) && colon(3)) { const t = +text.slice(0, 2) * 3600 + +text.slice(2, 4) * 60 + +text.slice(4); if (+text.slice(2, 4) < 60 && +text.slice(4) < 60) { const minus = all.some((b) => b.x < a.x && b.x > a.x - hgt * 1.3 && b.w > b.h * 2 && Math.abs(b.y - a.y - hgt / 2) < hgt * 0.3) && !all.some((b) => b.x < a.x && b.x > a.x - hgt * 1.3 && b.h > hgt * 0.35 && b.h < hgt * 0.75); res.t = minus ? -t : t; } } continue; }
    if (run.length > 5) continue;
    const dot = run.length > 1 && any((b) => b.h < hgt * 0.35 && b.w < hgt * 0.35 && Math.abs(b.y + b.h - base) < hgt * 0.15 && b.x > run[run.length - 2].x + run[run.length - 2].w - 2 && b.x + b.w < L.x + 2);
    const mid = (a.x + L.x + L.w) / 2; let wide = 0; // width of the unit under the number: KM/H is wider than KM
    for (const set of sets) { const u = set.filter((b) => b.y > base + hgt * 0.1 && b.y < base + hgt && b.h > hgt * 0.3 && b.h < hgt * 0.8 && Math.abs(b.x + b.w / 2 - mid) < hgt * 1.1); if (!u.length) continue; const span = Math.max(...u.map((b) => b.x + b.w)) - Math.min(...u.map((b) => b.x)); if (span > hgt * 0.7 && span < hgt * 2.1) { wide = span / hgt; break; } }
    if (!wide) continue;
    const v = dot ? +`${text.slice(0, -1)}.${text.slice(-1)}` : +text, side = mid < W / 2 ? res.left : res.right; if (!dot && wide > 1.2) side.speed = v / 3.6; else if (v < 500) side.alt = v * 1000; }
  return res;
}
/** Asks for a shared tab, then sends readings twice a second. Returns a stop function. */
export async function watchWebcast(onRead, onEnd) {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5, width: { ideal: 1920 } }, audio: false }), video = document.createElement('video'); video.srcObject = stream; video.muted = true; await video.play();
  const W = 1920, cv = document.createElement('canvas'), c = cv.getContext('2d', { willReadFrequently: true }); let on = true;
  const stop = () => { if (!on) return; on = false; clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); onEnd(); };
  const timer = setInterval(() => { const vw = video.videoWidth, vh = video.videoHeight; if (!vw) return; const fh = Math.min(vh, vw * 9 / 16), y = (vh + fh) / 2 - fh * 0.24; cv.width = W; cv.height = Math.round(W * 9 / 16 * 0.24); c.drawImage(video, 0, y, vw, fh * 0.24, 0, 0, W, cv.height); const d = c.getImageData(0, 0, W, cv.height).data, g = new Uint8Array(W * cv.height); for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11; onRead(readStrip(g, W, cv.height), Date.now()); }, 500);
  stream.getVideoTracks()[0].addEventListener('ended', stop); return stop;
}
