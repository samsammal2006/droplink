import { Peer } from '../webrtc/peer';
import {
  CHUNK_SIZE, HIGH_WATER, chunkCount, decodeChunk, decodeControl, encodeChunk, encodeControl, sliceChunk,
  type FileMeta,
} from './protocol';
import { createHasher } from './hash';
import { addHistory, deleteProgress, saveProgress } from '../storage/db';

export const MAX_BLOB_BYTES = 1.5 * 1024 ** 3; // in-memory fallback limit
const STREAM_FROM = 200 * 1024 ** 2; // bigger files stream to disk after the user clicks Accept

export type Status = 'hashing' | 'waiting' | 'incoming' | 'sending' | 'receiving' | 'verifying' | 'verified' | 'corrupted' | 'cancelled' | 'failed' | 'sent';
export interface Item {
  id: number; dir: 'in' | 'out'; name: string; size: number; done: number;
  speed: number; eta: number; status: Status; url?: string; error?: string;
}

export function hashInWorker(file: Blob, onProgress?: (p: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('../../workers/hash.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ hash?: string; progress?: number; error?: string }>) => {
      if (e.data.error) { w.terminate(); reject(new Error(e.data.error)); }
      else if (e.data.hash) { w.terminate(); resolve(e.data.hash); }
      else if (e.data.progress !== undefined) onProgress?.(e.data.progress);
    };
    w.onerror = () => reject(new Error('Hash worker failed.'));
    w.postMessage(file);
  });
}

interface Rx {
  meta: FileMeta; next: number; bytes: number; started: number; go: boolean;
  hasher: Awaited<ReturnType<typeof createHasher>>;
  writer?: FileSystemWritableFileStream; parts: Uint8Array[];
}
type Picker = { showSaveFilePicker?: (o: { suggestedName: string }) => Promise<FileSystemFileHandle> };

export class Engine {
  items = new Map<number, Item>();
  onUpdate: () => void = () => undefined;
  onText: (t: string) => void = () => undefined;
  private rx = new Map<number, Rx>();
  private cancelled = new Set<number>();
  private sources = new Map<number, File>();
  private nextId = 1;

  constructor(public peer: Peer) {
    peer.onMessage = (d) => { void this.handle(d).catch((e) => this.fail(e)); };
    peer.onOpen = () => this.resumeAll();
  }

  private upd(id: number, p: Partial<Item>): void {
    const it = this.items.get(id);
    if (it) { Object.assign(it, p); this.onUpdate(); }
  }
  private fail(e: unknown): void {
    for (const it of this.items.values())
      if (['sending', 'receiving', 'hashing'].includes(it.status)) it.error = e instanceof Error ? e.message : String(e);
    this.onUpdate();
  }

  sendText(text: string): void {
    if (this.peer.channel?.readyState !== 'open') throw new Error('Not connected.');
    this.peer.channel.send(encodeControl({ t: 'text', text }));
  }

  cancel(id: number): void {
    this.cancelled.add(id);
    if (this.peer.channel?.readyState === 'open') this.peer.channel.send(encodeControl({ t: 'cancel', id }));
    this.upd(id, { status: 'cancelled' });
    const r = this.rx.get(id);
    if (r) { void r.writer?.abort(); this.rx.delete(id); }
  }

  async sendFile(file: File, startAt = 0, existingId?: number): Promise<void> {
    const ch = this.peer.channel;
    if (!ch || ch.readyState !== 'open') throw new Error('Not connected. Connect to a device first.');
    const id = existingId ?? this.nextId++;
    const t0 = performance.now();
    if (!existingId) {
      this.sources.set(id, file);
      this.items.set(id, { id, dir: 'out', name: file.name, size: file.size, done: 0, speed: 0, eta: 0, status: 'hashing' });
      this.onUpdate();
      const sha256 = await hashInWorker(file);
      const meta: FileMeta = { t: 'meta', id, name: file.name, size: file.size, mime: file.type, chunks: chunkCount(file.size), sha256 };
      ch.send(encodeControl(meta));
      this.upd(id, { status: 'waiting' });
      return; // the receiver replies with 'resume' when ready
    }
    this.upd(id, { status: 'sending' });
    const total = chunkCount(file.size);
    try {
      for (let i = startAt; i < total; i++) {
        if (this.cancelled.has(id)) return;
        await this.peer.drain(HIGH_WATER);
        ch.send(encodeChunk(id, i, new Uint8Array(await sliceChunk(file, i))) as unknown as ArrayBuffer);
        if (i % 16 === 0 || i === total - 1) this.progress(id, Math.min(file.size, (i + 1) * CHUNK_SIZE), t0, file.size);
      }
      ch.send(encodeControl({ t: 'done', id }));
      const speed = file.size / ((performance.now() - t0) / 1000);
      this.upd(id, { status: 'sent', done: file.size, speed });
      await addHistory({ name: file.name, size: file.size, speed, at: Date.now(), status: 'sent' });
    } catch (e) {
      this.upd(id, { status: 'failed', error: e instanceof Error ? e.message : 'Transfer failed.' });
    }
  }

  private progress(id: number, done: number, t0: number, size: number): void {
    const speed = done / Math.max(0.001, (performance.now() - t0) / 1000);
    this.upd(id, { done, speed, eta: (size - done) / Math.max(1, speed) });
  }

  /** After a reconnect, ask the sender to continue unfinished incoming files. */
  private resumeAll(): void {
    for (const r of this.rx.values())
      if (r.go) this.peer.channel?.send(encodeControl({ t: 'resume', id: r.meta.id, from: r.next }));
  }

  private async handle(d: string | ArrayBuffer): Promise<void> {
    if (typeof d !== 'string') return this.onChunk(d);
    const m = decodeControl(d);
    if (m.t === 'text') this.onText(m.text);
    else if (m.t === 'meta') await this.onMeta(m);
    else if (m.t === 'done') await this.finish(m.id);
    else if (m.t === 'cancel') { this.cancelled.add(m.id); this.upd(m.id, { status: 'cancelled' }); this.rx.delete(m.id); }
    else if (m.t === 'resume') {
      const f = this.sources.get(m.id);
      if (f) void this.sendFile(f, m.from, m.id);
    }
  }

  private async onMeta(meta: FileMeta): Promise<void> {
    const picker = (window as unknown as Picker).showSaveFilePicker;
    const base = { id: meta.id, dir: 'in' as const, name: meta.name, size: meta.size, done: 0, speed: 0, eta: 0 };
    if (meta.size > MAX_BLOB_BYTES && !picker) {
      this.peer.channel?.send(encodeControl({ t: 'cancel', id: meta.id }));
      this.items.set(meta.id, { ...base, status: 'failed', error: 'File is too large for this browser. Use Chrome or Edge on a computer.' });
      return this.onUpdate();
    }
    const r: Rx = { meta, next: 0, bytes: 0, started: performance.now(), go: false, hasher: await createHasher(), parts: [] };
    this.rx.set(meta.id, r);
    const needsPick = !!picker && meta.size > STREAM_FROM;
    this.items.set(meta.id, { ...base, status: needsPick ? 'incoming' : 'receiving' });
    this.onUpdate();
    if (!needsPick) this.start(meta.id);
  }

  /** Call from a click: browsers only allow the save dialog after a user gesture. */
  async accept(id: number): Promise<void> {
    const r = this.rx.get(id);
    const picker = (window as unknown as Picker).showSaveFilePicker;
    if (!r || !picker) return;
    try { r.writer = await (await picker({ suggestedName: r.meta.name })).createWritable(); }
    catch { this.cancel(id); return; }
    this.upd(id, { status: 'receiving' });
    this.start(id);
  }

  private start(id: number): void {
    const r = this.rx.get(id);
    if (!r) return;
    r.go = true;
    r.started = performance.now();
    this.peer.channel?.send(encodeControl({ t: 'resume', id, from: r.next }));
  }

  private async onChunk(buf: ArrayBuffer): Promise<void> {
    const { id, index, data } = decodeChunk(buf);
    const r = this.rx.get(id);
    if (!r || index !== r.next) return; // duplicate or out of order: ignored
    r.hasher.update(data);
    if (r.writer) await r.writer.write(data as unknown as BufferSource); else r.parts.push(data.slice());
    r.next++; r.bytes += data.length;
    if (r.next % 16 === 0) {
      this.progress(id, r.bytes, r.started, r.meta.size);
      void saveProgress({ id: `${r.meta.name}:${r.meta.sha256}`, name: r.meta.name, size: r.meta.size, sha256: r.meta.sha256, received: r.next, chunks: r.meta.chunks });
    }
  }

  private async finish(id: number): Promise<void> {
    const r = this.rx.get(id);
    if (!r) return;
    this.upd(id, { status: 'verifying', done: r.bytes });
    await r.writer?.close();
    const ok = r.hasher.digest() === r.meta.sha256 && r.bytes === r.meta.size;
    const speed = r.bytes / ((performance.now() - r.started) / 1000);
    let url: string | undefined;
    if (!r.writer && ok) url = URL.createObjectURL(new Blob(r.parts as BlobPart[], { type: r.meta.mime }));
    this.upd(id, { status: ok ? 'verified' : 'corrupted', speed, url });
    this.rx.delete(id);
    await deleteProgress(`${r.meta.name}:${r.meta.sha256}`);
    await addHistory({ name: r.meta.name, size: r.meta.size, speed, at: Date.now(), status: ok ? 'verified' : 'corrupted' });
  }
}
