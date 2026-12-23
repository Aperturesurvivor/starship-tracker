import { createField } from './cloud-field.js';
let compute = null;
onmessage = ({ data: d }) => { if (!d.bursts) { compute = createField(d.coarse, d.along, d.floorY); return; } const box = compute(d.t, d.bursts, d.sun, d.bytes); postMessage({ t: d.t, box, bytes: d.bytes }, [d.bytes.buffer]); };
