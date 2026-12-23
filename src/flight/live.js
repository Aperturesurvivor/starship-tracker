/* Which flight to show, and its exact liftoff time. Source: Launch Library 2 by The Space Devs. */
const API = 'https://ll.thespacedevs.com/2.3.0/launches/?search=Starship&ordering=-net&limit=5&mode=detailed', KEEP = 9 * 60e3;
/** The last flight this copy knows, used when the network has no answer. */
export const KNOWN = { name: 'Flight 16', number: 16, T0: Date.UTC(2026, 11, 21, 21, 13, 56), timeline: {} };
/** Share of the sky with cloud. Flight 16 flew in a clear sky; other flights get a mixed one. */
export const COVER = { 16: 0 };
// Launch Library event names, matched to the model's events.
const NAMES = [[/max[- ]?q/i, 'maxq'], [/^meco|main engine cutoff/i, 'meco'], [/stage separation|hot[- ]?stag/i, 'sep'], [/seco|second (stage )?engine cutoff/i, 'seco'], [/entry interface|atmospheric (re-?)?entry/i, 'entry']];
const seconds = (s) => { const m = /^(-)?P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/.exec(s ?? ''); return m ? (m[1] ? -1 : 1) * ((+m[2] || 0) * 86400 + (+m[3] || 0) * 3600 + (+m[4] || 0) * 60 + (+m[5] || 0)) : null; };

function read(list) {
  const all = (Array.isArray(list) ? list : []).map((l) => { const n = +(/Flight\s+(\d+)/i.exec(l?.name ?? '')?.[1] ?? 0), T0 = Date.parse(l?.net), status = l?.status?.abbrev ?? '', exact = (l?.net_precision?.abbrev ?? 'SEC') === 'SEC' || l?.net_precision?.abbrev === 'MIN';
    const timeline = {}; if (n > 16) for (const e of l?.timeline ?? []) { const k = NAMES.find(([r]) => r.test(e?.type?.abbrev ?? '') || r.test(e?.type?.description ?? '')), s = seconds(e?.relative_time); if (k && s > 0) timeline[k[1]] = s; }
    return { name: `Flight ${n}`, number: n, T0, status, exact, timeline }; }).filter((l) => l.number >= 16 && Number.isFinite(l.T0)).sort((a, b) => a.T0 - b.T0);
  const now = Date.now(), flown = all.filter((l) => l.T0 <= now && !/^(Go|TBD|TBC|Hold)$/i.test(l.status)).pop(), next = all.find((l) => l.T0 > now && l.exact && l.T0 - now < 864e5);
  return next ?? flown ?? null;
}
export async function currentFlight(force = false) {
  try { const k = JSON.parse(localStorage.getItem('flight') ?? 'null'); if (!force && k && Date.now() - k.at < KEEP) return read(k.list) ?? KNOWN; } catch { /* storage is blocked or damaged */ }
  try { const r = await fetch(API, { signal: AbortSignal.timeout(9000) }); if (!r.ok) throw new Error(r.status); const { results } = await r.json(); const list = results.map(({ name, net, status, net_precision, timeline }) => ({ name, net, status, net_precision, timeline })); try { localStorage.setItem('flight', JSON.stringify({ at: Date.now(), list })); } catch { /* no storage */ } return read(list) ?? KNOWN; } catch { return KNOWN; }
}
/** Offset between this device's clock and the web server's clock (ms). Small offsets are left alone: the header has whole seconds. */
export async function clockOffset() { try { const a = Date.now(), r = await fetch(location.href, { method: 'HEAD', cache: 'no-store' }), b = Date.now(), s = Date.parse(r.headers.get('date')); if (!s || +r.headers.get('age')) return 0; const d = s + 500 - (a + b) / 2; return Math.abs(d) > 1500 ? d : 0; } catch { return 0; } }
