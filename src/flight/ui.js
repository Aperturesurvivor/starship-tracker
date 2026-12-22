import { geoOf, RAD } from './math.js';

const $ = (s) => document.querySelector(s), two = (n) => String(n).padStart(2, '0');
export const clockText = (t) => { const s = Math.floor(Math.abs(t < 0 ? Math.ceil(-t) : t)); return `T${t < 0 ? '-' : '+'}${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; };
const inWords = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h} h ${m} min` : m ? `${m} min ${s % 60} s` : `${s % 60} s`; };
const SOURCE = {
  before: 'The vehicle is on the launch mount.',
  reference: (n) => `Speed and altitude: measured on Flight 15, fitted to the Flight ${n} timeline.`,
  webcast: 'Speed and altitude: read from the webcast.',
  orbit: 'Orbit: calculated from public figures. Attitude: estimated.',
  estimate: 'Return path and attitude: estimated from the published timeline.',
  done: 'The flight is complete.',
};
const nf = new Intl.NumberFormat('en-US');

export function createUI({ onSeek, onPlay, onRate, onLive, onFocus, onWebcast }) {
  const bar = $('#time'), ticks = $('#ticks'), jump = $('#jump'), map = $('#map'), c = map.getContext('2d'); let ev = [], keys = [], flight = null, info = null, land = null, dragging = false, pathAt = 1e9, path = [];
  const put = (id, s) => { const e = $(id); if (e.textContent !== s) e.textContent = s; };
  /** The slider gives each event the same space, so a 22 hour coast does not hide the launch. */
  const toT = (u) => { const x = u * (keys.length - 1), i = Math.min(keys.length - 2, Math.floor(x)); return keys[i] + (keys[i + 1] - keys[i]) * (x - i); };
  const toU = (t) => { if (t <= keys[0]) return 0; for (let i = 0; i < keys.length - 1; i++) if (t < keys[i + 1]) return (i + (t - keys[i]) / (keys[i + 1] - keys[i])) / (keys.length - 1); return 1; };
  bar.addEventListener('input', () => onSeek(toT(+bar.value / 10000))); bar.addEventListener('pointerdown', () => { dragging = true; }); addEventListener('pointerup', () => { dragging = false; });
  jump.addEventListener('change', () => { if (jump.value !== '') onSeek(+jump.value); jump.value = ''; });
  $('#play').addEventListener('click', onPlay); $('#live').addEventListener('click', onLive); $('#rate').addEventListener('change', (e) => onRate(+e.target.value));
  if (navigator.mediaDevices?.getDisplayMedia && matchMedia('(pointer: fine)').matches) { $('#webcast').hidden = false; $('#webcast').addEventListener('click', onWebcast); }
  document.querySelectorAll('[data-focus]').forEach((b) => b.addEventListener('click', () => onFocus(b.dataset.focus)));
  // On a phone the notes move from the header into the panel that More opens.
  const small = matchMedia('(max-width: 760px), (max-height: 480px)'), home = $('#source').parentNode, seat = () => (small.matches ? $('section.fly') : home).append($('#source')); seat(); small.addEventListener('change', seat);
  const img = new Image(); img.onload = () => { const W = map.width, H = map.height, o = document.createElement('canvas'); o.width = W; o.height = H; const k = o.getContext('2d'); k.imageSmoothingQuality = 'high'; k.drawImage(img, 0, 0, W, H); const d = k.getImageData(0, 0, W, H); for (let i = 0; i < d.data.length; i += 4) { const v = d.data[i] / 255; d.data[i] = 24 + v * 92; d.data[i + 1] = 34 + v * 88; d.data[i + 2] = 46 + v * 76; d.data[i + 3] = 215; } k.putImageData(d, 0, 0); land = o; }; img.src = new URL('./land.png', import.meta.url).href;
  const xy = (g) => [(g.lon + 180) / 360 * map.width, (90 - g.lat) / 180 * map.height];
  function drawMap(S, focus) {
    if (!land) return; const t = S.t; c.clearRect(0, 0, map.width, map.height); c.drawImage(land, 0, 0);
    if (Math.abs(t - pathAt) > 45) { pathAt = t; path = []; for (let x = Math.max(0, t - 2700); x <= Math.min(flight.T.catch, t + 2700); x += 30) path.push([x, xy(flight.ground(x))]); }
    c.lineWidth = 2; for (const past of [true, false]) { c.strokeStyle = past ? '#fff' : '#fff8'; c.beginPath(); let p = null; for (const [x, a] of path) { if ((x <= t) !== past) { p = null; continue; } p && Math.abs(p[0] - a[0]) < map.width / 2 ? c.lineTo(...a) : c.moveTo(...a); p = a; } c.stroke(); }
    const [x, y] = xy(geoOf(S[focus].dir)); c.fillStyle = '#ffb454'; c.beginPath(); c.arc(x, y, 5.5, 0, 7); c.fill();
  }
  return {
    load(f, i) { flight = f; info = i; ev = f.events; keys = [-20, ...ev.map((e) => e[1]), f.T.catch + 20]; pathAt = 1e9;
      put('#name', `Starship ${i.name}`); ticks.replaceChildren(...ev.map(([n, t], k) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.style.left = `${(k + 1) / (keys.length - 1) * 100}%`; b.addEventListener('click', () => onSeek(t)); return b; }));
      jump.replaceChildren(new Option('Go to event', ''), ...ev.map(([n, t]) => new Option(`${n}, ${clockText(t)}`, t))); },
    update(S, clock, near, focus) {
      const F = S[focus], t = S.t, T = flight.T; put('#clock', clockText(t)); put('#phase', focus === 'booster' && t > T.sep ? (t < T.boostOn ? 'Booster turn' : t < T.boostOff ? 'Boostback burn' : t < T.landOn ? 'Booster descent' : t < T.land ? 'Booster landing burn' : 'Booster in the arms') : flight.phase(t));
      const km = Math.max(0, F.h) / 1000; put('#alt', `${km < 10 ? km.toFixed(1) : nf.format(Math.round(km))} km`); put('#speed', `${nf.format(Math.round(F.speed * 3.6))} km/h`);
      const q = F.q, nx = 2 * (q[0] * q[1] - q[3] * q[2]), ny = 1 - 2 * (q[0] ** 2 + q[2] ** 2), nz = 2 * (q[1] * q[2] + q[3] * q[0]); put('#pitch', `${Math.round(Math.asin(Math.max(-1, Math.min(1, ny))) / RAD)}°`); put('#head', ny > 0.995 ? 'Vertical' : `${Math.round((Math.atan2(nx, -nz) / RAD + 360) % 360)}°`);
      const src = t < 0 ? SOURCE.before : t > T.catch ? SOURCE.done : focus === 'booster' && t > T.sep ? S.sourceB === 'webcast' ? SOURCE.webcast : 'Booster path and attitude: estimated from Flight 15 data and the published timeline.' : SOURCE[S.source]; put('#source', clock.webcast ?? (typeof src === 'function' ? src(info.number) : src)); put('#webcast', clock.reading ? 'Stop the webcast reader' : 'Read the webcast');
      const nx2 = ev.find((e) => e[1] > t); put('#next', nx2 ? `${nx2[0]} in ${inWords(nx2[1] - t)}` : '');
      if (!dragging) bar.value = toU(t) * 10000; bar.setAttribute('aria-valuetext', clockText(t)); put('#play', clock.playing ? 'Pause' : 'Play'); $('#live').disabled = clock.live || !clock.canLive; put('#live', clock.live ? 'At live time' : small.matches ? 'Go to live' : 'Go to live time'); $('#rate').value = clock.live ? 1 : clock.rate;
      document.querySelectorAll('[data-focus]').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.focus === clock.camera); b.disabled = (b.dataset.focus === 'pad' && !near) || (b.dataset.focus === 'booster' && t > 7200); });
      drawMap(S, focus); },
  };
}
