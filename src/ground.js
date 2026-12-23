import * as THREE from 'three';
import near from './ground/near.webp';
import nearSmall from './ground/near-small.webp';
import far from './ground/far.webp';
import wide from './ground/wide.webp';
import region from './ground/region.webp';
import earth from './ground/earth.webp';

/* The real ground. Detail: USGS aerial photos. Colour: Landsat and Blue Marble (NASA). All are public domain.
   Widths centred on the mount: near 4.096 km, far 20 km, wide 80 km, region 1600 km. */
const plain = () => { const t = new THREE.DataTexture(new Uint8Array([188, 174, 152, 255]), 1, 1, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
export const photoGround = { uGNear: { value: plain() }, uGFar: { value: plain() }, uGWide: { value: plain() }, uGRegion: { value: plain() }, uGEarth: { value: plain() } };

export async function loadGround(small, anisotropy = 8) {
  const files = { uGNear: small ? nearSmall : near, uGFar: far, uGWide: wide, uGRegion: region, uGEarth: earth };
  await Promise.all(Object.entries(files).map(async ([k, url]) => {
    const t = await new THREE.TextureLoader().loadAsync(url); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy; t.minFilter = THREE.LinearMipmapLinearFilter; if (k === 'uGEarth') { t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    t.needsUpdate = true; const old = photoGround[k].value; photoGround[k].value = t; old.dispose();
  }));
}
