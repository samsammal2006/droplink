import { useEffect, useRef, useState } from 'react';
import { FrameAssembler } from '../lib/qr/frames';
import { scanImage } from '../lib/qr/render';

export function Scanner({ onCode, onCancel }: { onCode: (code: string) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState('Starting camera…');
  const [err, setErr] = useState('');

  useEffect(() => {
    let stop = false;
    let stream: MediaStream | undefined;
    const asm = new FrameAssembler();
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera needs HTTPS. Use the copy/paste code instead.');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const v = video.current;
        if (!v) return;
        v.srcObject = stream;
        await v.play();
        const c = document.createElement('canvas');
        const ctx = c.getContext('2d', { willReadFrequently: true });
        const tick = () => {
          if (stop || !ctx) return;
          if (v.videoWidth) {
            c.width = v.videoWidth; c.height = v.videoHeight;
            ctx.drawImage(v, 0, 0);
            const text = scanImage(ctx.getImageData(0, 0, c.width, c.height));
            if (text && asm.add(text)) {
              setMsg(`Scanned ${asm.seen} of ${asm.expected} frames`);
              if (asm.complete) { onCode(asm.result()); return; }
            }
          }
          setTimeout(tick, 80);
        };
        setMsg('Point the camera at the QR code');
        tick();
      } catch (e) {
        const name = e instanceof DOMException ? e.name : '';
        setErr(name === 'NotAllowedError' ? 'Camera permission was denied. Allow it in browser settings, or paste the code instead.' : e instanceof Error ? e.message : 'Camera unavailable.');
      }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [onCode]);

  return (
    <div>
      {err ? <p role="alert" className="err">{err}</p> : <><video ref={video} playsInline muted aria-label="Camera preview" /><p aria-live="polite">{msg}</p></>}
      <button className="ghost" onClick={onCancel}>Close camera</button>
    </div>
  );
}
