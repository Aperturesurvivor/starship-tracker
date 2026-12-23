/* One stored moment of the launch cloud is a grey image that holds slices of the volume, 12 in a row.
   fine: distance to the surface, sunlight. wide (half size): open sky, dust, distance to any smoke. flow (quarter size): velocity. */
export const NX = 256, NY = 128, NZ = 144;

export async function unpack(blob) {
  const b = await createImageBitmap(blob), w = b.width, h = b.height, canvas = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h), c = canvas.getContext('2d', { willReadFrequently: true }); c.drawImage(b, 0, 0); b.close();
  const copy = (to, step, k, X, Y, nx, ny, nz) => { // one channel: `nz` slices of nx x ny that start at X, Y
    const W = nx * 12, d = c.getImageData(X, Y, W, ny * Math.ceil(nz / 12)).data;
    for (let z = 0, o = k; z < nz; z++) { const x0 = (z % 12) * nx, y0 = Math.floor(z / 12) * ny; for (let y = 0; y < ny; y++) for (let x = 0, i = ((y0 + y) * W + x0) * 4; x < nx; x++, i += 4, o += step) to[o] = d[i]; } };
  const fine = new Uint8Array(NX * NY * NZ * 2), wide = new Uint8Array(fine.length / 4), flow = new Uint8Array(NX * NY * NZ / 16), full = NY * 12, hx = NX / 2, hy = NY / 2, hz = NZ / 2;
  copy(fine, 2, 0, 0, 0, NX, NY, NZ); copy(fine, 2, 1, 0, full, NX, NY, NZ);
  copy(wide, 4, 0, 0, full * 2, hx, hy, hz); copy(wide, 4, 1, hx * 12, full * 2, hx, hy, hz); copy(wide, 4, 2, 0, full * 2 + hy * 6, hx, hy, hz);
  for (let k = 0; k < 3; k++) copy(flow, 4, k, hx * 12, full * 2 + hy * 6 + k * 96, NX / 4, NY / 4, NZ / 4);
  return { fine, wide, flow };
}
