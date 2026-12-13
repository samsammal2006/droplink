import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Peer, type ConnState } from '../lib/webrtc/peer';
import { Engine, type Item } from '../lib/transfer/engine';
import { clearHistory, listHistory, type HistoryItem } from '../lib/storage/db';
import { QrPlayer } from './QrPlayer';
import { Scanner } from './Scanner';

type Role = 'none' | 'send' | 'receive';
const mb = (n: number) => (n / 1048576).toFixed(1);
const fmtTime = (s: number) => (isFinite(s) ? `${Math.max(0, Math.round(s))}s` : '–');
const ICON = {
  up: 'M12 16V4m0 0L8 8m4-4 4 4M4 20h16',
  down: 'M12 4v12m0 0-4-4m4 4 4-4M4 20h16',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
};
const Ico = ({ d, size = 28 }: { d: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const label: Record<ConnState, string> = { idle: 'Not connected', waiting: 'Waiting for the other device', connecting: 'Connecting…', connected: 'Connected', failed: 'Connection failed' };

export function App() {
  const [peer, setPeer] = useState(() => new Peer());
  const engine = useMemo(() => new Engine(peer), [peer]);
  const [state, setState] = useState<ConnState>('idle');
  const [error, setError] = useState('');
  const [role, setRole] = useState<Role>('none');
  const [code, setCode] = useState('');
  const [paste, setPaste] = useState('');
  const [scanning, setScanning] = useState(false);
  const [, tick] = useState(0);
  const [texts, setTexts] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [over, setOver] = useState(false);
  const [note, setNote] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    peer.onState = (s, e) => { setState(s); setError(e); };
    engine.onUpdate = () => { tick((n) => n + 1); void listHistory().then(setHistory); };
    engine.onText = (t) => setTexts((x) => [t, ...x]);
  }, [peer, engine]);
  useEffect(() => { void listHistory().then(setHistory); }, []);

  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const t = document.createElement('textarea');
      t.value = text; document.body.appendChild(t); t.select();
      const ok = document.execCommand('copy'); t.remove();
      if (!ok) { setNote('Copy was blocked. Select the code and copy it by hand.'); return; }
    }
    setNote(`${what} copied`); setTimeout(() => setNote(''), 2500);
  };
  const reset = () => { peer.close(); setPeer(new Peer()); setRole('none'); setCode(''); setState('idle'); setError(''); setScanning(false); setPaste(''); };
  const guard = async (f: () => Promise<void>) => { try { setError(''); await f(); } catch (e) { setState('failed'); setError(e instanceof Error ? e.message : 'Something went wrong.'); } };
  const startSend = () => guard(async () => { setRole('send'); setCode(await peer.createOffer()); });
  const onScan = useCallback((c: string) => {
    setScanning(false);
    void guard(async () => {
      if (role === 'send') await peer.acceptAnswer(c);
      else { setRole('receive'); setCode(await peer.acceptOffer(c)); }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peer, role]);

  useEffect(() => {
    const m = /^#o=(.+)$/.exec(location.hash);
    if (m) { window.history.replaceState(null, '', location.pathname); setRole('receive'); void guard(async () => setCode(await peer.acceptOffer(m[1]))); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addFiles = (files: FileList | File[]) => {
    for (const f of Array.from(files)) void engine.sendFile(f).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Send failed.'));
  };
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => { if (e.clipboardData?.files.length) addFiles(e.clipboardData.files); };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const items: Item[] = [...engine.items.values()].reverse();
  const pairing = role !== 'none' && state !== 'connected';
  const stepNames = role === 'send' ? ['Show your code', 'Scan their reply', 'Connected'] : ['Scan their code', 'Show your reply', 'Connected'];
  const step = state === 'connected' ? 3 : role === 'send' ? (state === 'connecting' ? 2 : 1) : code ? 2 : 1;

  return (
    <>
      <header className="top"><div className="wrap bar">
        <a className="brand" href="./"><span className="logo"><Ico d={ICON.link} size={20} /></span>DropLink</a>
        <nav aria-label="Main"><a href="#how">How it works</a><a href="#recent">History</a></nav>
      </div></header>

      <main className="wrap">
        <section className="hero">
          <h1>Send files between any two devices</h1>
          <p className="lead">Phone, laptop or tablet. Scan a QR code and your files go straight across. No account, no upload to a server.</p>
          <p role="status" className={`pill ${state}`}>{label[state]}</p>
        </section>

        {error && <p role="alert" className="panel err">{error}</p>}

        {role === 'none' && state === 'idle' && (
          <div className="tools">
            <button className="tool" onClick={() => void startSend()}>
              <span className="tico"><Ico d={ICON.up} /></span><strong>Send files</strong><span className="sub">Show a QR code on this device</span>
            </button>
            <button className="tool" onClick={() => { setRole('receive'); setScanning(true); }}>
              <span className="tico blue"><Ico d={ICON.down} /></span><strong>Receive files</strong><span className="sub">Scan the sender’s QR code</span>
            </button>
          </div>
        )}

        {pairing && (
          <section className="panel" aria-label="Connect devices">
            <ol className="steps">{stepNames.map((n, i) => <li key={n} className={step >= i + 1 ? 'on' : ''}>{n}</li>)}</ol>
            <p>{role === 'send'
              ? 'On the other device open DropLink and tap Receive. Let it scan this code, then scan the reply code it shows.'
              : code ? 'Now show this reply code to the sender and let them scan it.' : 'Point your camera at the sender’s QR code.'}</p>
            {code && <QrPlayer code={code} />}
            {scanning && <Scanner onCode={onScan} onCancel={() => setScanning(false)} />}
            {!scanning && (code || role === 'receive') && <button className="cta" onClick={() => setScanning(true)}>{role === 'send' ? 'Scan their reply' : 'Scan sender’s code'}</button>}
            <button onClick={reset}>{state === 'failed' ? 'Try again' : 'Start over'}</button>
            <details>
              <summary>No camera? Use a code instead</summary>
              {code && <>
                <label htmlFor="code">Your code</label>
                <textarea id="code" readOnly value={code} onFocus={(e) => e.currentTarget.select()} />
                <button onClick={() => void copy(code, 'Code')}>Copy code</button>
                {role === 'send' && <button onClick={() => void copy(`${location.origin}${location.pathname}#o=${code}`, 'Link')}>Copy share link</button>}
                <span aria-live="polite" className="ok">{note}</span>
              </>}
              <label htmlFor="paste">{role === 'send' ? 'Paste their reply code' : 'Paste the sender’s code'}</label>
              <textarea id="paste" value={paste} onChange={(e) => setPaste(e.target.value)} />
              <button className="cta" disabled={!paste.trim()} onClick={() => onScan(paste.trim())}>Use pasted code</button>
            </details>
          </section>
        )}

        {state === 'connected' && <>
          <section className={`drop ${over ? 'over' : ''}`} aria-label="Send files"
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); addFiles(e.dataTransfer.files); }}>
            <span className="tico"><Ico d={ICON.up} /></span>
            <h2>Drop files here</h2><p>or paste an image from your clipboard</p>
            <input ref={input} type="file" multiple hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />
            <button className="cta" onClick={() => input.current?.click()}>Select files</button>
          </section>
          <section className="panel">
            <label htmlFor="txt">Send text or a link</label>
            <div className="inline">
              <input id="txt" type="text" value={draft} onChange={(e) => setDraft(e.target.value)} />
              <button disabled={!draft} onClick={() => { try { engine.sendText(draft); setDraft(''); } catch (e) { setError(e instanceof Error ? e.message : 'Send failed.'); } }}>Send text</button>
            </div>
            {texts.map((t, i) => <p key={i}>Received: {/^https?:\/\//.test(t) ? <a href={t} rel="noreferrer noopener" target="_blank">{t}</a> : t}</p>)}
          </section>
          <button onClick={reset}>Disconnect</button>
        </>}

        {items.length > 0 && <section className="panel" aria-labelledby="t">
          <h2 id="t">Transfers</h2>
          {items.map((it) => (
            <div className="file" key={it.id}>
              <div className="row"><span className="name">{it.dir === 'in' ? 'Received' : 'Sent'}: {it.name}</span>
                <span className={it.status === 'verified' || it.status === 'sent' ? 'ok' : it.status === 'corrupted' || it.status === 'failed' ? 'err' : 'note'}>
                  {it.status === 'verified' ? 'Verified (SHA-256 matches)' : it.status === 'corrupted' ? 'Corrupted: hash mismatch' : it.status === 'waiting' ? 'Waiting for the other device to accept' : it.status === 'incoming' ? 'Incoming file' : it.status}</span></div>
              <progress max={it.size || 1} value={it.done} aria-label={`${it.name} progress`} />
              <div className="row meta"><span>{mb(it.done)} / {mb(it.size)} MB</span><span>{mb(it.speed)} MB/s · {fmtTime(it.eta)} left</span></div>
              {it.error && <p role="alert" className="err">{it.error}</p>}
              <div style={{ marginTop: '.6rem' }}>
                {it.status === 'incoming' && <button className="cta" onClick={() => void engine.accept(it.id)}>Accept and choose where to save</button>}
                {['sending', 'receiving', 'incoming', 'waiting'].includes(it.status) && <button onClick={() => engine.cancel(it.id)}>Cancel</button>}
                {it.url && <a className="btn" href={it.url} download={it.name}>Save file</a>}
              </div>
            </div>
          ))}
        </section>}

        <h2 id="how" style={{ margin: '32px 0 12px' }}>How it works</h2>
        <ol className="how">
          <li><b>1</b><h3>Pair</h3><p>One device shows a QR code. The other scans it, then shows a reply code to scan back.</p></li>
          <li><b>2</b><h3>Connect</h3><p>The devices open a direct WebRTC channel. Nothing is routed through a server.</p></li>
          <li><b>3</b><h3>Transfer</h3><p>Files are sent in small chunks and checked with SHA-256 when they arrive.</p></li>
        </ol>
        <p className="note">Works best on the same Wi-Fi or hotspot. There is no relay server, so some strict or guest networks block it. The camera needs HTTPS. On iPhone and Safari large files are held in memory.</p>

        <section className="panel" id="recent" aria-labelledby="h">
          <h2 id="h">History</h2>
          {history.length === 0 ? <p className="note">No transfers yet. They are stored only on this device.</p> : <ul className="hist">
            {history.map((h) => <li key={h.id}><span className="name">{h.name}<br /><span className="note">{mb(h.size)} MB · {mb(h.speed)} MB/s · {new Date(h.at).toLocaleString()}</span></span><span className={h.status === 'corrupted' || h.status === 'failed' ? 'err' : 'ok'}>{h.status}</span></li>)}
          </ul>}
          <button disabled={!history.length} onClick={() => void clearHistory().then(() => setHistory([]))}>Clear history</button>
        </section>
      </main>
      <footer>DropLink · peer-to-peer over WebRTC · MIT licence</footer>
    </>
  );
}
