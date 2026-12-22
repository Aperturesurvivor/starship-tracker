/* A small first file: it shows the flight data at once, while the 3D parts load. */
import './device.js';
import { progress, stretch, stop } from './load.js';
import { createFlight } from './flight/model.js';
import { KNOWN } from './flight/live.js';
import { clockText } from './flight/ui.js';

const put = (id, s) => { document.getElementById(id).textContent = s; }, f = createFlight(KNOWN);
const show = () => { const t = Math.min((Date.now() - KNOWN.T0) / 1000, f.T.catch), S = f.state(t).ship; put('name', `Starship ${KNOWN.name}`); put('phase', f.phase(t)); put('clock', clockText(t)); put('alt', `${Math.round(S.h / 1000)} km`); put('speed', `${Math.round(S.speed * 3.6).toLocaleString('en-US')} km/h`); };
show(); const timer = setInterval(show, 1000);
if (!window.WebGL2RenderingContext) { clearInterval(timer); stop('This browser cannot show 3D graphics. If Lockdown Mode is on, turn it off for this site. If not, open the page in a current version of Safari, Chrome or Firefox.'); }
else {
  // The size of the download is not known here, so the bar moves slowly to the end of this stretch until the file arrives.
  stretch(0, 0.2); requestAnimationFrame(() => progress(0.9, 'Loading the 3D model', 6));
  import('./main.js').then(() => clearInterval(timer), (e) => { clearInterval(timer); stop(e?.name === 'NoContext' ? e.message : 'The 3D view did not load. Load the page again.'); });
}
