/* Rasterises Natural Earth land (public domain, npm world-atlas) to 1-bit PNG masks.
   usage: node tools/bake-land.mjs <node_modules with world-atlas and topojson-client> */
import { readFileSync, writeFileSync } from 'node:fs'; import { deflateSync, crc32 } from 'node:zlib'; import { createRequire } from 'node:module';
const base = process.argv[2], { feature } = createRequire(base + '/')('topojson-client');
function bake(file, W, H, [lon0, lat0, lon1, lat1], out) {
  const t = JSON.parse(readFileSync(`${base}/world-atlas/${file}`)), g = feature(t, t.objects.land), polys = (g.features ?? [g]).flatMap((f) => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
  const rows = Array.from({ length: H }, () => []);
  // Rings that cross the date line are unwrapped, then drawn at three offsets; a ring round the pole is closed along the pole.
  const rings = polys.flatMap((p) => p).map((r) => { const o = [r[0].slice()]; for (let i = 1; i < r.length; i++) { const l = o[i - 1][0]; o.push([r[i][0] - 360 * Math.round((r[i][0] - l) / 360), r[i][1]]); } const turn = o[o.length - 1][0] - o[0][0]; if (Math.abs(turn) > 180) o.push([o[o.length - 1][0], -91], [o[0][0], -91], o[0].slice()); return o; });
  for (const shift of [-360, 0, 360]) for (const r of rings) for (let i = 0; i < r.length - 1; i++) { let [x0, y0] = r[i], [x1, y1] = r[i + 1]; x0 += shift; x1 += shift; const X = (x) => (x - lon0) / (lon1 - lon0) * W, Y = (y) => (lat1 - y) / (lat1 - lat0) * H; x0 = X(x0); x1 = X(x1); y0 = Y(y0); y1 = Y(y1); if (y0 === y1) continue; const a = Math.min(y0, y1), b = Math.max(y0, y1); for (let j = Math.max(0, Math.ceil(a - .5)); j < H && j + .5 < b; j++) rows[j].push(x0 + (j + .5 - y0) * (x1 - x0) / (y1 - y0)); }
  const S = (W >> 3) + 1, raw = Buffer.alloc(S * H); rows.forEach((xs, j) => { xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil(xs[k] - .5)); i < W && i + .5 < xs[k + 1]; i++) raw[j * S + 1 + (i >> 3)] |= 128 >> (i & 7); });
  const chunk = (n, d) => { const b = Buffer.concat([Buffer.from(n), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([l, b, c]); }, ih = Buffer.alloc(13); ih.writeUInt32BE(W); ih.writeUInt32BE(H, 4); ih[8] = 1;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]); writeFileSync(out, png); console.log(out, png.length);
}
bake('land-50m.json', 4096, 2048, [-180, -90, 180, 90], 'src/flight/land.png');
bake('land-10m.json', 2048, 1152, [-112, 14, -80, 32], 'src/flight/land-gulf.png');
