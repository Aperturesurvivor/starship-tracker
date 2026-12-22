import { noiseData } from './noise-data.js';
const d = noiseData(); postMessage(d, [d.buffer]);
