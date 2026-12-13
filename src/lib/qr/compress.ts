import pako from 'pako';

export function compressSdp(desc: RTCSessionDescriptionInit): string {
  const bin = pako.deflate(new TextEncoder().encode(JSON.stringify(desc)), { level: 9 });
  let s = '';
  bin.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decompressSdp(code: string): RTCSessionDescriptionInit {
  try {
    const b64 = code.trim().replace(/-/g, '+').replace(/_/g, '/');
    const s = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(s, (c) => c.charCodeAt(0));
    const d = JSON.parse(new TextDecoder().decode(pako.inflate(bytes))) as RTCSessionDescriptionInit;
    if (!d.type || !d.sdp) throw new Error('bad');
    return d;
  } catch {
    throw new Error('That connection code is invalid or incomplete.');
  }
}

/** Drops optional SDP lines and link-local candidates so the QR code is smaller. */
export function slimSdp(sdp: string): string {
  const keep = sdp
    .split(/\r?\n/)
    .filter((l) => l && !/^a=(extmap-allow-mixed|msid-semantic|ice-options:trickle)/.test(l) && !/^a=candidate:.* fe80:/i.test(l));
  return keep.join('\r\n') + '\r\n';
}
