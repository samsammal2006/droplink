import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE, chunkCount, decodeChunk, decodeControl, encodeChunk, encodeControl, reassemble, sliceChunk } from '../lib/transfer/protocol';
import { sha256Hex } from '../lib/transfer/hash';
import { canResume, resumePoint } from '../lib/transfer/resume';

const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31) % 251);

describe('header protocol', () => {
  it('round-trips control messages', () => {
    const m = { t: 'meta', id: 3, name: 'a.txt', size: 10, mime: 'text/plain', chunks: 1, sha256: 'ab' } as const;
    expect(decodeControl(encodeControl(m))).toEqual(m);
    expect(decodeControl(encodeControl({ t: 'cancel', id: 3 }))).toEqual({ t: 'cancel', id: 3 });
  });
  it('rejects garbage', () => {
    expect(() => decodeControl('{"x":1}')).toThrow();
    expect(() => decodeControl('{"t":"nope"}')).toThrow();
  });
  it('round-trips binary chunks', () => {
    const enc = encodeChunk(7, 42, bytes(100));
    const dec = decodeChunk(enc.buffer.slice(0) as ArrayBuffer);
    expect(dec.id).toBe(7); expect(dec.index).toBe(42); expect(dec.data).toEqual(bytes(100));
  });
  it('rejects short chunks', () => expect(() => decodeChunk(new ArrayBuffer(3))).toThrow());
});

describe('chunking and reassembly', () => {
  it('splits and rebuilds a file exactly', async () => {
    const data = bytes(CHUNK_SIZE * 3 + 123);
    const blob = new Blob([data as BlobPart]);
    const n = chunkCount(data.length);
    expect(n).toBe(4);
    const parts: Uint8Array[] = [];
    for (let i = 0; i < n; i++) parts.push(new Uint8Array(await sliceChunk(blob, i)));
    expect(reassemble(parts)).toEqual(data);
  });
  it('handles empty and exact-multiple sizes', () => {
    expect(chunkCount(0)).toBe(0);
    expect(chunkCount(CHUNK_SIZE * 2)).toBe(2);
  });
});

describe('hash verification', () => {
  it('matches the known SHA-256 of "abc"', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('detects corruption', async () => {
    const a = bytes(1000); const b = a.slice(); b[500] ^= 1;
    expect(await sha256Hex(a)).not.toBe(await sha256Hex(b));
  });
});

describe('resume logic', () => {
  const p = { id: 'x', name: 'f', size: 100, sha256: 'h', received: 5, chunks: 10 };
  it('resumes from last received chunk', () => expect(resumePoint(p)).toBe(5));
  it('clamps bad values', () => expect(resumePoint({ received: 99, chunks: 10 })).toBe(10));
  it('only resumes the same unfinished file', () => {
    expect(canResume(p, { name: 'f', size: 100, sha256: 'h' })).toBe(true);
    expect(canResume(p, { name: 'f', size: 100, sha256: 'other' })).toBe(false);
    expect(canResume({ ...p, received: 10 }, { name: 'f', size: 100, sha256: 'h' })).toBe(false);
    expect(canResume(undefined, { name: 'f', size: 1, sha256: 'h' })).toBe(false);
  });
});
