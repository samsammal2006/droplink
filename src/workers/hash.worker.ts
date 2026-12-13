import { createHasher } from '../lib/transfer/hash';

const STEP = 1024 * 1024;
self.onmessage = async (e: MessageEvent<Blob>) => {
  try {
    const file = e.data;
    const h = await createHasher();
    for (let o = 0; o < file.size; o += STEP) {
      h.update(new Uint8Array(await file.slice(o, o + STEP).arrayBuffer()));
      self.postMessage({ progress: Math.min(1, (o + STEP) / file.size) });
    }
    self.postMessage({ hash: h.digest() });
  } catch (err) {
    self.postMessage({ error: String(err) });
  }
};
