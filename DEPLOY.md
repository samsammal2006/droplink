# Deploy DropLink to GitHub Pages

1. Create a new **public** repo on github.com (e.g. `droplink`).
2. Unzip this project, open a terminal in it, then run:
   ```
   git init && git add . && git commit -m "DropLink"
   git branch -M main
   git remote add origin https://github.com/YOUR_NAME/droplink.git
   git push -u origin main
   ```
3. In the repo: **Settings → Pages → Source: GitHub Actions**.
4. Open the **Actions** tab. When the run finishes, your site is at `https://YOUR_NAME.github.io/droplink/`.

The workflow sets `VITE_BASE` to `/<repo-name>/` automatically. For a custom domain or local build use `VITE_BASE=/ npm run build`.
GitHub Pages serves HTTPS, which the camera requires.

## Manual test checklist (two real devices)
For each pair (Android to laptop, iPhone to laptop, laptop to laptop):
- [ ] Scan QR both ways; status reaches Connected
- [ ] "No camera?" copy/paste and share link both work
- [ ] Send one file, several files, drag and drop, pasted image
- [ ] Large file: Accept, progress, speed, Verified
- [ ] Cancel from sender and from receiver
- [ ] Deny camera permission: readable message, paste fallback works
- [ ] Install as PWA, open offline
- [ ] History lists transfers; Clear history works
