import { unpack } from './unpack.js';

/* Reads the stored smoke away from the main thread, so playback stays smooth. */
self.onmessage = async ({ data: { id, blob } }) => { try { const r = await unpack(blob); self.postMessage({ id, ...r }, [r.fine.buffer, r.wide.buffer, r.flow.buffer]); } catch { self.postMessage({ id, failed: true }); } };
