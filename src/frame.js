import * as THREE from 'three';

/* The scene is a local map: x = east, y = up, z = south, in metres, origin on the Pad 2 mount axis.
   Azimuth 0 in the vehicle code (tiled side, +z) is therefore compass heading 180. */
export const GROUND_Y = -9.5;          // pad surface; y = 0 is the booster's nozzle exit plane. Fitted to three Flight 16 camera views
export const DECK_Y = 2.0;              // top of the launch mount deck
export const PAD = { lat: 25.9967609, lon: -97.1580349, groundElev: 2.5, trenchHeading: 123.2 };

const A = 6378137, E2 = 6.69437999014e-3, rad = Math.PI / 180;
function ecef(lat, lon, h) {
  const s = Math.sin(lat * rad), c = Math.cos(lat * rad), N = A / Math.sqrt(1 - E2 * s * s);
  return [(N + h) * c * Math.cos(lon * rad), (N + h) * c * Math.sin(lon * rad), (N * (1 - E2) + h) * s];
}
const O = ecef(PAD.lat, PAD.lon, PAD.groundElev);
/** Latitude, longitude (degrees) and height above the ellipsoid datum used for PAD (m) to scene metres. */
export function geoToScene(lat, lon, h) {
  const p = ecef(lat, lon, h), d = p.map((v, i) => v - O[i]), sa = Math.sin(PAD.lat * rad), ca = Math.cos(PAD.lat * rad), so = Math.sin(PAD.lon * rad), co = Math.cos(PAD.lon * rad);
  const e = -so * d[0] + co * d[1], n = -sa * co * d[0] - sa * so * d[1] + ca * d[2], u = ca * co * d[0] + ca * so * d[1] + sa * d[2];
  return new THREE.Vector3(e, GROUND_Y + u, -n);
}
/** Turns a group whose local +x should point along a compass heading. */
export const headingToYaw = (deg) => (90 - deg) * rad;
/** Compass heading to the azimuth convention of the sky and vehicle code. */
export const headingToAz = (deg) => 180 - deg;
