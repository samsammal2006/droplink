import { describe, expect, it } from 'vitest';
import { FrameAssembler, mergeFrames, parseFrame, splitFrames } from '../lib/qr/frames';
import { compressSdp, decompressSdp, slimSdp } from '../lib/qr/compress';

const sdp = 'v=0\r\n' + Array.from({ length: 40 }, (_, i) => `a=candidate:${i} 1 udp 2113937151 192.168.1.${i} 5000${i} typ host`).join('\r\n');

describe('QR frames', () => {
  it('splits with index and total, then merges', () => {
    const data = 'x'.repeat(2500);
    const frames = splitFrames(data, 600);
    expect(frames).toHaveLength(5);
    expect(parseFrame(frames[2])).toMatchObject({ index: 2, total: 5 });
    expect(mergeFrames(frames)).toBe(data);
  });
  it('reassembles out of order with duplicates', () => {
    const data = Array.from({ length: 1700 }, (_, i) => String.fromCharCode(65 + (i % 26))).join('');
    const frames = splitFrames(data, 400);
    const a = new FrameAssembler();
    [...frames].reverse().forEach((f) => a.add(f));
    a.add(frames[0]);
    expect(a.complete).toBe(true);
    expect(a.result()).toBe(data);
  });
  it('reports missing frames and ignores junk', () => {
    const a = new FrameAssembler();
    expect(a.add('hello')).toBe(false);
    a.add(splitFrames('y'.repeat(900), 300)[0]);
    expect(a.complete).toBe(false);
    expect(() => a.result()).toThrow();
  });
});

describe('SDP compression', () => {
  it('round-trips and shrinks', () => {
    const d: RTCSessionDescriptionInit = { type: 'offer', sdp };
    const code = compressSdp(d);
    expect(code.length).toBeLessThan(sdp.length);
    expect(decompressSdp(code)).toEqual(d);
  });
  it('survives frame splitting', () => {
    const code = compressSdp({ type: 'answer', sdp });
    expect(decompressSdp(mergeFrames(splitFrames(code, 200)))).toEqual({ type: 'answer', sdp });
  });
  it('gives a readable error on bad input', () => expect(() => decompressSdp('!!!')).toThrow(/invalid/));
});

describe('slimSdp', () => {
  it('drops optional lines and link-local candidates', () => {
    const s = 'v=0\r\na=extmap-allow-mixed\r\na=ice-options:trickle\r\na=candidate:1 1 udp 1 fe80::1 5000 typ host\r\na=candidate:2 1 udp 1 192.168.1.5 5000 typ host\r\n';
    const out = slimSdp(s);
    expect(out).toContain('192.168.1.5');
    expect(out).not.toMatch(/fe80|extmap|trickle/);
    expect(out.endsWith('\r\n')).toBe(true);
  });
});
