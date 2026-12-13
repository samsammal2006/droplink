import { compressSdp, decompressSdp, slimSdp } from '../qr/compress';

export type ConnState = 'idle' | 'waiting' | 'connecting' | 'connected' | 'failed';
export const ICE: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

function gathered(pc: RTCPeerConnection, timeoutMs = 8000): Promise<void> {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') return resolve();
    const done = () => { pc.removeEventListener('icegatheringstatechange', on); clearTimeout(t); resolve(); };
    const on = () => pc.iceGatheringState === 'complete' && done();
    const t = setTimeout(done, timeoutMs);
    pc.addEventListener('icegatheringstatechange', on);
  });
}

const slim = (d: RTCSessionDescription | null): RTCSessionDescriptionInit => ({ type: d?.type ?? 'offer', sdp: slimSdp(d?.sdp ?? '') });

export class Peer {
  pc: RTCPeerConnection;
  channel: RTCDataChannel | null = null;
  state: ConnState = 'idle';
  error = '';
  onState: (s: ConnState, err: string) => void = () => undefined;
  onOpen: () => void = () => undefined;
  onClose: () => void = () => undefined;
  onMessage: (d: string | ArrayBuffer) => void = () => undefined;

  constructor() {
    this.pc = new RTCPeerConnection(ICE);
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState;
      if (s === 'connecting') this.set('connecting');
      if (s === 'failed') this.set('failed', 'Could not connect. Both devices may be on different or restricted networks.');
      if (s === 'disconnected' || s === 'closed') this.onClose();
    };
    this.pc.ondatachannel = (e) => this.attach(e.channel);
  }

  private set(s: ConnState, err = ''): void {
    this.state = s;
    this.error = err;
    this.onState(s, err);
  }

  private attach(ch: RTCDataChannel): void {
    ch.binaryType = 'arraybuffer';
    ch.bufferedAmountLowThreshold = 256 * 1024;
    ch.onopen = () => { this.set('connected'); this.onOpen(); };
    ch.onclose = () => this.onClose();
    ch.onerror = () => this.set('failed', 'The data channel reported an error.');
    ch.onmessage = (e: MessageEvent<string | ArrayBuffer>) => this.onMessage(e.data);
    this.channel = ch;
  }

  /** Device A: returns the compressed offer code. */
  async createOffer(): Promise<string> {
    this.attach(this.pc.createDataChannel('droplink', { ordered: true }));
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await gathered(this.pc);
    this.set('waiting');
    return compressSdp(slim(this.pc.localDescription));
  }

  /** Device B: consumes the offer, returns the compressed answer code. */
  async acceptOffer(code: string): Promise<string> {
    await this.pc.setRemoteDescription(decompressSdp(code));
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    await gathered(this.pc);
    this.set('waiting');
    return compressSdp(slim(this.pc.localDescription));
  }

  /** Device A: finishes the handshake with B's answer. */
  async acceptAnswer(code: string): Promise<void> {
    this.set('connecting');
    await this.pc.setRemoteDescription(decompressSdp(code));
  }

  /** Resolves once the buffer has drained below the low-water mark. */
  async drain(high: number): Promise<void> {
    const ch = this.channel;
    if (!ch) throw new Error('Channel is closed.');
    while (ch.bufferedAmount > high) {
      if (ch.readyState !== 'open') throw new Error('Connection lost during transfer.');
      await new Promise<void>((r) => {
        ch.addEventListener('bufferedamountlow', () => r(), { once: true });
        setTimeout(r, 500);
      });
    }
  }

  close(): void { this.channel?.close(); this.pc.close(); this.set('idle'); }
}
