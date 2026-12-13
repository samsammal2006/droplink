export interface Progress { id: string; name: string; size: number; sha256: string; received: number; chunks: number }

/** Next chunk to request: the contiguous count already received. */
export const resumePoint = (p: Pick<Progress, 'received' | 'chunks'>): number =>
  Math.max(0, Math.min(p.received, p.chunks));

/** A stored record only applies to the same, unfinished file. */
export const canResume = (p: Progress | undefined, m: { name: string; size: number; sha256: string }): boolean =>
  !!p && p.name === m.name && p.size === m.size && p.sha256 === m.sha256 && p.received < p.chunks;
