export const CHUNK_SIZE = 16 * 1024;
export const HIGH_WATER = 1024 * 1024;
export const LOW_WATER = 256 * 1024;

export interface FileMeta {
  t: 'meta';
  id: number;
  name: string;
  size: number;
  mime: string;
  chunks: number;
  sha256: string;
}
export interface DoneMsg { t: 'done'; id: number }
export interface CancelMsg { t: 'cancel'; id: number }
export interface TextMsg { t: 'text'; text: string }
export interface ResumeMsg { t: 'resume'; id: number; from: number }
export type ControlMsg = FileMeta | DoneMsg | CancelMsg | TextMsg | ResumeMsg;

export const encodeControl = (msg: ControlMsg): string => JSON.stringify(msg);

export function decodeControl(raw: string): ControlMsg {
  const v: unknown = JSON.parse(raw);
  if (typeof v !== 'object' || v === null || !('t' in v)) throw new Error('Invalid message');
  const m = v as ControlMsg;
  if (!['meta', 'done', 'cancel', 'text', 'resume'].includes(m.t)) throw new Error('Unknown message type');
  return m;
}

/** Binary chunk layout: u32 file id | u32 chunk index | payload */
export function encodeChunk(id: number, index: number, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, id);
  dv.setUint32(4, index);
  out.set(data, 8);
  return out;
}

export function decodeChunk(buf: ArrayBuffer): { id: number; index: number; data: Uint8Array } {
  if (buf.byteLength < 8) throw new Error('Chunk too short');
  const dv = new DataView(buf);
  return { id: dv.getUint32(0), index: dv.getUint32(4), data: new Uint8Array(buf, 8) };
}

export const chunkCount = (size: number, chunk = CHUNK_SIZE): number => Math.ceil(size / chunk);

export const sliceChunk = (file: Blob, index: number, chunk = CHUNK_SIZE): Promise<ArrayBuffer> =>
  file.slice(index * chunk, Math.min(file.size, (index + 1) * chunk)).arrayBuffer();

export function reassemble(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
