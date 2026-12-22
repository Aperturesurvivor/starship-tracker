/* The loading bar. Each step reports real work: files that arrived, parts that are built, and shaders that the browser finished.
   The bar moves with a CSS transform, so it stays smooth while the page builds. It never moves back. */
const box = document.getElementById('load'), word = document.getElementById('wait'), pct = document.getElementById('pct'), fill = document.getElementById('fill'), bar = document.getElementById('bar'); let now = 0, from = 0, to = 1;

const put = (f, time) => {
  now = Math.max(now, Math.min(1, f)); fill.style.transitionDuration = `${time}s`; fill.style.transform = `scaleX(${now})`; const n = Math.round(now * 100); pct.textContent = `${n}%`; bar.setAttribute('aria-valuenow', n);
};
/** Moves the bar to a part (0 to 1) of the current stretch. */
export const progress = (f, text, time = 0.45) => { if (text) word.textContent = text; put(from + (to - from) * f, time); };
/** Starts a stretch of the bar. A stretch that starts at 0 empties the bar first. */
export const stretch = (a, b) => { from = a; to = b; if (a === 0) { now = 0; put(0, 0); fill.getBoundingClientRect(); } };
/** Shows a message in place of the bar, for a page that cannot continue. */
export const stop = (text) => { box.classList.add('stopped'); word.textContent = text; };
