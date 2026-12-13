import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { sha256Hex } from './lib/transfer/hash';
import { encodeChunk, decodeChunk } from './lib/transfer/protocol';

const SIZES = [10, 100, 1024];
const CHUNKS = [16, 32, 64];
interface Row { mb: number; kb: number; mbps: number }

/** Local pipeline benchmark: chunk, encode, decode, hash. Real network speed is measured on devices. */
async function run(mb: number, kb: number): Promise<number> {
  const chunk = new Uint8Array(kb * 1024).fill(7);
  const n = Math.ceil((mb * 1048576) / chunk.length);
  const t0 = performance.now();
  for (let i = 0; i < n; i++) decodeChunk(encodeChunk(1, i, chunk).buffer as ArrayBuffer);
  await sha256Hex(chunk);
  return mb / ((performance.now() - t0) / 1000);
}

function Bench() {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setRows([]);
    for (const mb of SIZES) for (const kb of CHUNKS) { const mbps = await run(mb, kb); setRows((r) => [...r, { mb, kb, mbps }]); }
    setBusy(false);
  };
  return (
    <main style={{ fontFamily: 'system-ui', padding: 16 }}>
      <h1>DropLink benchmark</h1>
      <button disabled={busy} onClick={() => void go()}>{busy ? 'Running…' : 'Run benchmark'}</button>
      <table><thead><tr><th>File (MB)</th><th>Chunk (KB)</th><th>Pipeline MB/s</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={`${r.mb}-${r.kb}`}><td>{r.mb}</td><td>{r.kb}</td><td>{r.mbps.toFixed(1)}</td></tr>)}</tbody></table>
    </main>
  );
}
const el = document.getElementById('root');
if (el) createRoot(el).render(<Bench />);
