# Deploy merge — desktop shell → Desktop Mendflow SPA

Cloud **does not** run `deploy-gcp.sh`. Use this bundle on the Mac that already deploys https://mendflow.us.

## Bundle location

| Path | Role |
|---|---|
| `mendflow-s3/public/` | Built static shell (Vite output) — **copy these** |
| `mendflow-s3/MANIFEST.txt` | Exact file list under `public/` |
| `mendflow-s3/deploy-merge.sh` | Optional copy helper |

Source of this build: `mendflow-osiris-mock` → `npm run build` → synced into `public/`.

Prod SPA (verified 2026-10-13 from https://mendflow.us): classic multi-script app — `index.html` loads `/style.css`, `/css/*.css`, `/js/app.js`, `/js/feed.js`, … This shell is a **Vite SPA entry** that replaces the HTML entry + ships hashed `/assets/*`. Same-origin `/api/*` stays on the server.

## Destinations on Mac

`deploy-gcp.sh` lives in the Desktop Mendflow repo root. Paths below are **relative to that root**.

| Variable | Typical value |
|---|---|
| `MF_ROOT` | `/Users/khm/Desktop/mendflow` (tree that `./deploy-gcp.sh` uploads) |
| Optional twin | `/Users/khm/Desktop/mendflow-s3` — apply the same copy if you keep that worktree in sync |

## Files to copy (source → dest)

Overwrite / create under `$MF_ROOT`:

| Source (this repo) | Dest (SPA root) | Notes |
|---|---|---|
| `mendflow-s3/public/index.html` | `index.html` | **Replaces** classic SPA entry. Backup first: `cp index.html index.html.pre-shell.bak` |
| `mendflow-s3/public/favicon.svg` | `favicon.svg` | New favicon (optional; prod also uses `/icons/icon.svg`) |
| `mendflow-s3/public/hero.jpg` | `hero.jpg` | Shell static |
| `mendflow-s3/public/icons.svg` | `icons.svg` | Shell static |
| `mendflow-s3/public/assets/` (entire dir) | `assets/` | Hashed JS/CSS + Plus Jakarta fonts. **Create** if missing. Wipe stale `assets/index-*.{js,css}` from older shell builds. |

### Do **not** copy / do **not** delete

| Path | Why |
|---|---|
| `api/` | PHP API — shell calls same `/api/*` as prod |
| `js/` | Classic scripts; unused by new `index.html` but keep for rollback |
| `style.css`, `css/`, `mobile.css` | Classic CSS; keep for rollback |
| `icons/`, `manifest.json`, uploads, sql, etc. | Unrelated to shell |

## Exact `assets/` files in this build

See `mendflow-s3/MANIFEST.txt`. Current hashed entrypoints (must match `index.html`):

- `assets/index-D8k87CQS.js`
- `assets/index-onMlOPsr.css`
- `assets/plus-jakarta-sans-*.woff` / `.woff2` (latin / latin-ext / vietnamese)

## Mac steps

```bash
# 1) Get this repo tree onto Mac (Cursor origin / agent download — not GitHub if blocked)
# 2) From the folder that contains mendflow-s3/

export MF_ROOT="/Users/khm/Desktop/mendflow"   # must contain deploy-gcp.sh
./mendflow-s3/deploy-merge.sh

# or manually:
# cp mendflow-s3/public/index.html "$MF_ROOT/index.html"
# cp mendflow-s3/public/favicon.svg mendflow-s3/public/hero.jpg mendflow-s3/public/icons.svg "$MF_ROOT/"
# rsync -a --delete mendflow-s3/public/assets/ "$MF_ROOT/assets/"

# 3) Deploy from SPA root
cd "$MF_ROOT"
./deploy-gcp.sh "Desktop shell: live API, no fake data"
```

## Rollback

```bash
cd "$MF_ROOT"
cp index.html.pre-shell.bak index.html
# optional: rm -rf assets/   # only if assets/ did not exist before shell
./deploy-gcp.sh "Rollback desktop shell entry"
```

## After deploy

- Open https://mendflow.us/#feed — charcoal sidebar, cream main, feed tabs, counter, dark toggle.
- Feed/rail data come from same-origin `/api` (no fakes). Auth-gated endpoints may show empty/error until logged in.
- Cloud Vite preview is unrelated: http://127.0.0.1:4521 (dev only).
