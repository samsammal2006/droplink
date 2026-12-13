import { useEffect, useState } from 'react';
import { splitFrames } from '../lib/qr/frames';
import { qrDataUrl } from '../lib/qr/render';

/** One steady QR when it fits; otherwise numbered frames that can be paused. */
export function QrPlayer({ code }: { code: string }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all(splitFrames(code).map(qrDataUrl)).then((u) => live && (setUrls(u), setI(0)));
    return () => { live = false; };
  }, [code]);
  useEffect(() => {
    if (urls.length < 2 || paused) return;
    const t = setInterval(() => setI((n) => (n + 1) % urls.length), 1500);
    return () => clearInterval(t);
  }, [urls, paused]);
  if (!urls.length) return <p>Making QR code…</p>;
  return (
    <div>
      <img className="qr" src={urls[i]} alt={`Connection QR code, frame ${i + 1} of ${urls.length}`} />
      {urls.length > 1 && <>
        <p>Frame {i + 1} of {urls.length}. The scanner must see every frame.</p>
        <button className="ghost" onClick={() => setPaused((p) => !p)}>{paused ? 'Play frames' : 'Pause'}</button>
        {paused && <button className="ghost" onClick={() => setI((n) => (n + 1) % urls.length)}>Next frame</button>}
      </>}
    </div>
  );
}
