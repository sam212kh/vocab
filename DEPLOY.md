# Deploy (manual)

No CI/CD — after pushing to `main`, SSH into the server and pull + rebuild by hand.

```sh
ssh <user>@<server>
cd /path/to/vocabulay-app   # adjust to the actual path on the server
git pull origin main
npm install                 # only needed if package.json/lockfile changed
npm run build                # vue-tsc -b && vite build -> dist/
```

`dist/` is what nginx serves as static files — no process to restart for
the main app. The TTS proxy (`tts-service/`) is a separate systemd service
(`english-upgrade-tts.service`) and only needs a restart if `tts-service/`
itself changed:

```sh
sudo systemctl restart english-upgrade-tts.service
```

## Why "file not found" / JSON.parse errors happen after a push

The three Oxford Word Skills courses reference audio/image/data files under
`public/` (served as static assets, not bundled by Vite). If `public/data`,
`public/audio`, or `public/images` aren't deployed yet but `manifest.json`
already is, the app tries to fetch a lesson file that 404s — nginx's HTML
error page isn't valid JSON, hence
`JSON.parse: unexpected character at line 1 column 1`.
`git pull` + `npm run build` on the server picks up everything in one shot
since they're all committed together now.

## AI gateway (`ai-service/`)

The AI gateway runs on its own server and hostname, `ais.tetraflow.cloud`, as the
systemd service `english-upgrade-ai.service`. It is NOT rebuilt by `npm run build`
and is not restarted by deploying the frontend.

- Full runbook: [docs/AI_SERVICE_DOMAIN_DEPLOY.md](docs/AI_SERVICE_DOMAIN_DEPLOY.md)
- Background and the same-origin alternative: [docs/PRODUCTION_AI_GATEWAY.md](docs/PRODUCTION_AI_GATEWAY.md)

After changing anything under `ai-service/`, update that server and restart it:

```sh
sudo systemctl restart english-upgrade-ai.service
curl -fsS https://ais.tetraflow.cloud/api/ai/health
```

The frontend reaches it via `VITE_AI_API_BASE_URL` in `.env.production`. That file is
gitignored, so it must already exist on the frontend server before `npm run build` —
otherwise the SPA falls back to relative `/api/ai` paths on `vocab.tetrahost.ir` and
every AI and assessment call 404s.
