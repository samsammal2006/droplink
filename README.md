# DropLink

Serverless, peer-to-peer file transfer in the browser. Two devices pair by scanning QR codes, then send files directly to each other over **WebRTC data channels**. No account, no backend, no API keys. It is a static site that deploys free on GitHub Pages.

- Chunked transfer (16 KB) with a small binary/JSON header protocol and **backpressure** via `bufferedAmountLowThreshold`
- **SHA-256 integrity check** (hash-wasm in a Web Worker); the receiver shows *verified* or *corrupted*
- Streaming save to disk with the File System Access API (Chrome/Edge); in-memory Blob fallback elsewhere
- Signalling with **no server**: the SDP offer/answer is deflated (pako), base64url-encoded and shown as a QR code, split into numbered frames when too large
- Fallbacks when there is no camera: copy/paste code and a share link (`#o=<code>`)
- Multiple files, drag and drop, paste, text/link sending, local-only history (IndexedDB)
- Installable PWA, responsive layout, light/dark theme, keyboard accessible

> **Live demo:** https://samsammal2006.github.io/droplink/
>
> **Status.** 18 unit tests pass, and lint and the production build are clean. On the deployed HTTPS site, a file was sent with SHA-256 verification between two browser windows, and from a laptop to an Android phone (Chrome) on the same network paired by QR code. iPhone Safari has not been tested; see [Tested on](#tested-on).

## Quick start

Requires Node.js 20+.

```
npm install
npm run dev          # http://localhost:5173/droplink/
npm test             # unit tests (Vitest)
npm run lint
npm run build
```

PowerShell: set a different base with `$env:VITE_BASE="/"; npm run dev`. Deploying to GitHub Pages is covered in [DEPLOY.md](DEPLOY.md). The camera only works on HTTPS or `localhost`, so test phones against the deployed site.

## How the QR signalling works

```mermaid
sequenceDiagram
    participant A as Device A (Send)
    participant B as Device B (Receive)
    A->>A: createDataChannel + createOffer, wait for ICE gathering
    A->>A: slim SDP, deflate (pako), base64url, split into QR frames
    A-->>B: B scans offer QR (frames can arrive in any order)
    B->>B: setRemoteDescription, createAnswer, wait for ICE
    B-->>A: A scans answer QR
    A->>B: data channel opens (STUN: stun.l.google.com:19302)
    A->>B: meta {name,size,sha256,chunks}
    B->>A: resume {from:0} (receiver accepted)
    A->>B: chunks (backpressure) then done
    B->>B: verify SHA-256
```

## Architecture

```mermaid
flowchart LR
    UI[React UI] --> ENG[Transfer engine]
    ENG --> PEER[Peer: RTCPeerConnection]
    ENG --> W[Hash worker<br/>hash-wasm SHA-256]
    ENG --> DB[(IndexedDB<br/>history + progress)]
    ENG --> SINK[File System Access<br/>or Blob]
    UI --> QR[QR frames: split / merge]
    QR --> Z[pako + base64url]
```

Wire protocol (one ordered, reliable data channel):

| Message | Format | Direction |
|---|---|---|
| `meta` | JSON `{t,id,name,size,mime,chunks,sha256}` | sender → receiver |
| `resume` | JSON `{t,id,from}` (also the "accept" signal) | receiver → sender |
| chunk | binary: `u32 id · u32 index · payload` | sender → receiver |
| `done` / `cancel` / `text` | JSON | either |

## Project layout

```
src/components/   App, QrPlayer (animated QR), Scanner (camera)
src/lib/webrtc/   peer.ts        connection + data channel + backpressure drain
src/lib/transfer/ protocol.ts · engine.ts · hash.ts · resume.ts
src/lib/qr/       frames.ts · compress.ts · render.ts
src/lib/storage/  db.ts          IndexedDB (idb)
src/workers/      hash.worker.ts
src/tests/        Vitest unit tests (protocol, chunking, hash, resume, QR frames, SDP)
e2e/              Playwright test (two browser contexts)
.github/workflows CI (lint, test, build) + GitHub Pages deploy
DESIGN.md · BENCHMARKS.md · DEPLOY.md
```

## What DropLink does NOT do

- **No TURN relay.** Strict, guest or client-isolated Wi-Fi and some mobile carriers will fail to connect. Works best on the same Wi-Fi or a phone hotspot.
- **Two codes must be exchanged.** With no server there is no automatic pairing, so each side shows or scans a code.
- **Browser memory limits.** Safari/iOS and Firefox have no File System Access API, so the file is held in memory. The app refuses files above about 1.5 GB there.
- **Resume is limited.** Progress is kept while the receiving page stays open and the channel is re-established. It does not survive closing the tab.
- **Camera needs HTTPS** (or localhost).
- **No encryption beyond WebRTC's built-in DTLS**, and no authentication of who scans your code.
- **Not tested at 1 GB+ on real devices yet.** See BENCHMARKS.md.

## Tested on

| Pair | Result |
|---|---|
| Laptop ↔ laptop, Chrome (deployed HTTPS site, two windows) | File sent, hash verified |
| Laptop → Android Chrome (deployed HTTPS site, same network, paired by QR code) | File received, hash verified (2.4 MB/s, 0.1 MB image) |
| iPhone Safari ↔ laptop | Not tested |

## Testing

`npm test` runs 18 Vitest tests: header encode/decode, chunking and reassembly, SHA-256, resume rules, QR frame split/merge (out of order, duplicates, missing frames), and SDP compression round-trips. `npm run e2e` (after `npx playwright install chromium`) pairs two browser contexts by copy/paste and sends text; file receive in Chromium opens a save dialog, so verify files manually with the checklist in DEPLOY.md.

## Future work

- Optional room-code pairing through a free public signalling service, so one scan is enough
- TURN fallback for restrictive networks
- Persist received chunks to OPFS so resume survives a reload
- Per-frame QR error correction tuning for low-end phone cameras

## Licence

MIT
