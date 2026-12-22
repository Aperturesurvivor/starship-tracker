import * as THREE from 'three';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const mat = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz));

/** Azimuth in degrees: 0 = windward (tiled) side, counterclockwise seen from above. Up is +Y. */
export const dir = (deg) => V(Math.sin(deg * Math.PI / 180), 0, Math.cos(deg * Math.PI / 180));
export const cyl = (deg, r, y) => dir(deg).multiplyScalar(r).setY(y);
/** Frame on the hull: local x = around (increasing azimuth), y = up, z = outward. */
export const hullFrame = (deg, r, y) => {
  const o = dir(deg), u = V(0, 1, 0), t = V().crossVectors(u, o);
  return new THREE.Matrix4().makeBasis(t, u, o).setPosition(o.clone().multiplyScalar(r).setY(y));
};

/** Phones get lighter round parts: details there are a few pixels wide. */
export const LITE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, LITE ? 7 : 14);
const THIN = new THREE.CylinderGeometry(1, 1, 1, 4, 1, true);

/** Merges parts into one mesh. aData = roughness, metalness, dirt. */
export class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; this.d = []; }
  add(geo, m, col = [0.55, 0.55, 0.55], dat = [0.35, 1, 0]) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (m) g.applyMatrix4(m);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    const flip = m && m.determinant() < 0;
    for (let i = 0; i < p.length; i += 9) for (const k of flip ? [0, 6, 3] : [0, 3, 6]) {
      this.p.push(p[i + k], p[i + k + 1], p[i + k + 2]); this.n.push(n[i + k], n[i + k + 1], n[i + k + 2]);
      this.c.push(col[0], col[1], col[2]); this.d.push(dat[0], dat[1], dat[2]);
    }
    return this;
  }
  box(m, x, y, z, sx, sy, sz, col, dat, rx = 0, ry = 0, rz = 0) {
    const l = mat(x, y, z, sx, sy, sz, rx, ry, rz); return this.add(BOX, m ? m.clone().multiply(l) : l, col, dat);
  }
  /** Tube between two points. */
  rod(a, b, r, col, dat, r2 = r) {
    const d = V().subVectors(b, a), L = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize());
    const g = r2 === r ? CYL : new THREE.CylinderGeometry(r2 / r, 1, 1, LITE ? 7 : 14);
    return this.add(g, new THREE.Matrix4().compose(V().addVectors(a, b).multiplyScalar(0.5), q, V(r, L, r)), col, dat);
  }
  /** Low-cost open rod for the many coolant ribs. */
  rib(a, b, r, col, dat) {
    const d = V().subVectors(b, a), L = d.length();
    return this.add(THIN, new THREE.Matrix4().compose(V().addVectors(a, b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(r, L, r)), col, dat);
  }
  pipe(pts, r, col, dat, m) {
    const c = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.3);
    return this.add(new THREE.TubeGeometry(c, pts.length * (LITE ? 4 : 7), r, LITE ? 5 : 9), m, col, dat);
  }
  lathe(profile, seg, m, col, dat) { return this.add(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg), m, col, dat); }
  build() {
    // Equal vertices are stored once, so the graphics chip computes each of them once. The triangles stay the same.
    const src = [this.p, this.n, this.c, this.d].map((a) => new Float32Array(a)), bits = src.map((a) => new Uint32Array(a.buffer)), N = src[0].length / 3, size = 2 ** Math.ceil(Math.log2(N * 2 + 2)), slot = new Int32Array(size).fill(-1), index = new Uint32Array(N), first = new Uint32Array(N); let used = 0;
    for (let i = 0; i < N; i++) {
      const k = i * 3; let h = 0; for (const b of bits) for (let j = 0; j < 3; j++) { h = Math.imul(h ^ b[k + j], 0x9e3779b1); h ^= h >>> 15; }
      for (h &= size - 1; ; h = (h + 1) & (size - 1)) {
        const v = slot[h]; if (v < 0) { slot[h] = used; first[used] = i; index[i] = used++; break; }
        const q = first[v] * 3; let same = true; for (let a = 0; a < 4 && same; a++) { const b = bits[a]; same = b[k] === b[q] && b[k + 1] === b[q + 1] && b[k + 2] === b[q + 2]; }
        if (same) { index[i] = v; break; }
      }
    }
    const g = new THREE.BufferGeometry();
    ['position', 'normal', 'color', 'aData'].forEach((name, a) => { const o = new Float32Array(used * 3), s = src[a]; for (let i = 0; i < used; i++) { const q = first[i] * 3; o[i * 3] = s[q]; o[i * 3 + 1] = s[q + 1]; o[i * 3 + 2] = s[q + 2]; } g.setAttribute(name, new THREE.BufferAttribute(o, 3)); });
    g.setIndex(new THREE.BufferAttribute(used < 65536 ? new Uint16Array(index) : index, 1)); g.computeBoundingSphere(); return g;
  }
}

/** Surface of revolution with exact normals and arc length in aArc. profile = [r, y] from bottom to top. */
export function hullLathe(profile, seg = 288) {
  const pos = [], nor = [], arc = [], idx = []; let s = 0; const N = profile.length;
  for (let j = 0; j < N; j++) {
    const [r, y] = profile[j], a = profile[Math.max(0, j - 1)], b = profile[Math.min(N - 1, j + 1)];
    if (j) s += Math.hypot(r - a[0], y - a[1]);
    const tr = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tr, ty), nr = ty / l, ny = -tr / l;
    for (let i = 0; i <= seg; i++) {
      const t = -Math.PI + (i / seg) * 2 * Math.PI, S = Math.sin(t), C = Math.cos(t);
      pos.push(S * r, y, C * r); nor.push(S * nr, ny, C * nr); arc.push(s);
      if (j < N - 1 && i < seg) { const k = j * (seg + 1) + i; idx.push(k, k + 1, k + seg + 2, k, k + seg + 2, k + seg + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aArc', new THREE.Float32BufferAttribute(arc, 1));
  g.setIndex(idx); g.computeBoundingSphere(); return g;
}
