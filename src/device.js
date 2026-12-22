/* What this device can draw. Level 0 is the full picture, 1 has no ambient occlusion and smaller shadow maps, 2 also leaves out the glow and the frame averaging. */
const KEY = 'draw-level', BUSY = 'draw-busy', query = import.meta.env.MODE === 'check' ? new URLSearchParams(location.search) : null, asked = import.meta.env.MODE === 'check' ? query.get('level') : null;
const get = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set = (k, v) => { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); return true; } catch { return false; } };
const phone = matchMedia('(pointer: coarse)').matches;
let start = get(KEY) === null ? (phone ? 1 : 0) : +get(KEY);
if (get(BUSY)) { start = Math.min(2, start + 1); set(KEY, start); } // the last load stopped before the end: the device closed the page
set(BUSY, '1'); addEventListener('pagehide', () => set(BUSY, null));
export const level = Math.min(2, asked === null ? start : +asked || 0), settled = () => set(BUSY, null);

/* Load steps and errors for the test build (`vite build --mode check`). The public build has none of this. */
let add = null, line = null;
if (import.meta.env.MODE === 'check') {
  const t0 = performance.now(), lines = []; let live = '';
  const show = () => { if (!query.has('debug')) return; let p = document.getElementById('report'); if (!p) { p = document.createElement('pre'); p.id = 'report'; p.style.cssText = 'position:fixed;z-index:9;left:16px;top:44%;padding:12px;background:#000c;font:12px/1.45 monospace;white-space:pre-wrap;pointer-events:none'; document.body.append(p); } p.textContent = [`level ${level}`, live, ...lines].filter(Boolean).join('\n'); };
  add = (s) => { lines.push(`${((performance.now() - t0) / 1000).toFixed(1)} s  ${s}`); if (lines.length > 14) lines.splice(1, 1); show(); }; line = (s) => { live = s; show(); };
  addEventListener('error', (e) => add(`error: ${e.message}`)); addEventListener('unhandledrejection', (e) => add(`error: ${e.reason?.message ?? e.reason}`));
}
export const note = add, speed = line;

/** True if a frame can be drawn into this texture format. The extension list alone is not proof. */
export function canDraw(gl, internal, format, type) {
  while (gl.getError() && !gl.isContextLost());
  const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, internal, 4, 4, 0, format, type, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); gl.deleteFramebuffer(f); gl.deleteTexture(t);
  while (gl.getError() && !gl.isContextLost());
  return ok;
}

/** Loads the page again one level lower. Returns false if there is no lower level. */
export function stepDown() {
  if (level >= 2 || asked !== null) return false;
  if (!set(KEY, level + 1)) return false;
  set(BUSY, null); setTimeout(() => location.reload(), 600); return true;
}

/** True if the canvas holds no picture at all. */
export function isBlank(canvas) {
  const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, 0, 0, 48, 48);
  const d = x.getImageData(0, 0, 48, 48).data; let top = 0; for (let i = 0; i < d.length; i += 4) top = Math.max(top, d[i], d[i + 1], d[i + 2]); return top < 2;
}

/** Opens a WebGL 2 context that works. Some phones hand out a context that is already lost, so each try is tested, and later tries wait and ask for less. */
export async function openContext(canvas) {
  const base = { alpha: false, depth: true, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false };
  const tries = [[0, phone ? base : { ...base, powerPreference: 'high-performance' }], [150, base], [600, { antialias: false }], [1500, { antialias: false, powerPreference: 'low-power' }], [3000, undefined], [5000, undefined]];
  for (const [i, [wait, attributes]] of tries.entries()) {
    if (wait) { await new Promise((r) => setTimeout(r, wait)); const next = canvas.cloneNode(false); canvas.replaceWith(next); canvas = next; }
    let why = ''; if (import.meta.env.MODE === 'check') canvas.addEventListener('webglcontextcreationerror', (e) => { why = e.statusMessage; });
    const gl = canvas.getContext('webgl2', attributes), works = () => !!gl && !gl.isContextLost() && !!gl.getShaderPrecisionFormat(gl.VERTEX_SHADER, gl.HIGH_FLOAT) && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    let ok = works(); if (ok) { await new Promise((r) => setTimeout(r, phone ? 60 : 0)); ok = works(); }
    if (import.meta.env.MODE === 'check') note(`context try ${i + 1}: ${ok ? 'works' : gl ? 'already lost' : 'refused'} ${why}`);
    if (ok) return { canvas, context: gl };
  }
  throw Object.assign(new Error('The phone does not give this page any graphics. Close Safari fully (swipe it up in the app switcher), open it again, and load this page.'), { name: 'NoContext' });
}
