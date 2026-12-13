# Design notes

**No signalling server.** The brief required free hosting with no backend, so the SDP offer and answer travel out of band as QR codes. The cost is two scans per pairing. A relay-based room code would remove one scan but adds a third-party dependency.

**Slimmed, compressed SDP.** Data-channel-only SDP is small, but ICE candidates add up. `slimSdp` drops optional lines and link-local IPv6 candidates, then pako deflates the JSON and base64url encodes it. Frames carry up to 1100 characters (`DL1.<index>.<total>.<payload>`); most offers fit one QR. The assembler accepts frames in any order and ignores duplicates.

**Receiver accepts first.** The sender sends `meta` and waits. The receiver replies with `resume {from:0}` after the user accepts (or immediately for small files). This is needed because `showSaveFilePicker` requires a user gesture, and it doubles as the resume mechanism after a reconnect.

**Backpressure.** Before each chunk the sender waits until `bufferedAmount` is below 1 MB, using `bufferedamountlow` (threshold 256 KB).

**Integrity.** The sender hashes the file in a worker before sending. The receiver hashes chunks incrementally as they arrive and compares at the end, so a corrupted transfer is reported, not hidden.

**Trade-offs.** One ordered reliable channel keeps chunks in sequence and the code simple, at the cost of head-of-line blocking. 16 KB is the interoperable safe message size across browsers.
