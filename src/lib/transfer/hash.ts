import { createSHA256 } from 'hash-wasm';

/** Incremental SHA-256 so big files are never held in memory. */
export async function createHasher() {
  const h = await createSHA256();
  h.init();
  return { update: (d: Uint8Array) => void h.update(d), digest: () => h.digest('hex') };
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  const h = await createHasher();
  h.update(data);
  return h.digest();
}
