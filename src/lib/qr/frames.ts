export const MAX_FRAME_PAYLOAD = 1100;

export function splitFrames(data: string, max = MAX_FRAME_PAYLOAD): string[] {
  const total = Math.max(1, Math.ceil(data.length / max));
  return Array.from({ length: total }, (_, i) => `DL1.${i}.${total}.${data.slice(i * max, (i + 1) * max)}`);
}

export interface Frame { index: number; total: number; payload: string }

export function parseFrame(s: string): Frame | null {
  const m = /^DL1\.(\d+)\.(\d+)\.(.*)$/s.exec(s);
  if (!m) return null;
  const index = Number(m[1]);
  const total = Number(m[2]);
  return total > 0 && index < total ? { index, total, payload: m[3] } : null;
}

/** Collects frames in any order, ignores duplicates, reports completion. */
export class FrameAssembler {
  private parts = new Map<number, string>();
  private total = 0;
  add(raw: string): boolean {
    const f = parseFrame(raw);
    if (!f) return false;
    if (this.total && f.total !== this.total) this.parts.clear();
    this.total = f.total;
    this.parts.set(f.index, f.payload);
    return true;
  }
  get seen(): number { return this.parts.size; }
  get expected(): number { return this.total; }
  get complete(): boolean { return this.total > 0 && this.parts.size === this.total; }
  result(): string {
    if (!this.complete) throw new Error('Missing QR frames');
    return Array.from({ length: this.total }, (_, i) => this.parts.get(i) ?? '').join('');
  }
}

export function mergeFrames(frames: string[]): string {
  const a = new FrameAssembler();
  frames.forEach((f) => a.add(f));
  return a.result();
}
