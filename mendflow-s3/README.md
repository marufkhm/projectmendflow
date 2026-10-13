# Mendflow · desktop design shell (deploy bundle)

Built static UI from `mendflow-osiris-mock`: charcoal sidebar, cream/dark main, feed tabs, live `/api` wiring, no fake data.

## Local preview

```bash
cd mendflow-s3
npm install
npm start
```

Open http://127.0.0.1:4521/#feed

## Mac → prod

See **[DEPLOY-MERGE.md](./DEPLOY-MERGE.md)** for the exact file list and:

```bash
export MF_ROOT=/Users/khm/Desktop/mendflow
./deploy-merge.sh
cd "$MF_ROOT" && ./deploy-gcp.sh "Desktop shell: live API, no fake data"
```

Cloud agents do **not** run `deploy-gcp.sh`.
