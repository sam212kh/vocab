# Deploy `ai-service` on Ubuntu under `ais.tetraflow.cloud`

Runbook for running the AI gateway service on its own hostname.

**Two different hosts, do not confuse them:**

| Host | What it is |
|---|---|
| `ais.tetraflow.cloud` | **this** app's `ai-service` (Node, port 8788, behind nginx) — what we set up here |
| `ai.tetraflow.cloud` | the upstream OpenAI-compatible provider that `ai-service` calls out to (`AI_GATEWAY_URL`) |
| `vocab.tetrahost.ir` | the SPA the browser loads — the origin that must appear in `AI_ALLOWED_ORIGINS` |

`https://vocab.tetrahost.ir` (browser) → `https://ais.tetraflow.cloud/api/ai/*` → nginx → `127.0.0.1:8788` → `https://ai.tetraflow.cloud/v1`.

The SPA and the AI service sit on different domains (`tetrahost.ir` vs `tetraflow.cloud`), so every
call is cross-origin: `AI_ALLOWED_ORIGINS` and the `VITE_AI_API_BASE_URL` build variable are both
mandatory here, not optional.

The Gateway API key lives only in `/etc/english-upgrade-ai.env` on this server. It never reaches the frontend bundle.

---

## Quick start — code already at `/opt/english-upgrade/ai-service`

For the existing deployment, where the folder is already in place and only the
service plumbing is missing. The numbered sections below explain each step and
cover a first-time install from nothing.

```bash
# --- 0. runtime gate: the service needs Node 20+ and dies at parse time below it ---
node -v    # v12 / v14 / v16 here means STOP and fix section 1 first

# --- 1. service user + directories ---
sudo useradd --system --home /opt/english-upgrade --shell /usr/sbin/nologin english-ai || true
sudo chown -R english-ai:english-ai /opt/english-upgrade/ai-service
sudo install -d -o english-ai -g english-ai -m 0750 /var/lib/english-upgrade-assessment

# --- 2. environment file (fill AI_GATEWAY_API_KEY; origin is preset) ---
sudo cp /opt/english-upgrade/ai-service/ais.tetraflow.cloud.env.example /etc/english-upgrade-ai.env
sudo nano /etc/english-upgrade-ai.env
sudo chown root:english-ai /etc/english-upgrade-ai.env
sudo chmod 640 /etc/english-upgrade-ai.env

# --- 3. verify the upstream gateway BEFORE starting (no npm required) ---
set -a; . /etc/english-upgrade-ai.env; set +a
node /opt/english-upgrade/ai-service/verify-gateway.mjs

# --- 4. systemd ---
sudo cp /opt/english-upgrade/ai-service/english-upgrade-ai.service.example \
        /etc/systemd/system/english-upgrade-ai.service
sudo systemctl daemon-reload
sudo systemctl enable --now english-upgrade-ai.service
sudo systemctl status english-upgrade-ai.service --no-pager
curl -fsS http://127.0.0.1:8788/api/ai/health

# --- 5. nginx vhost + TLS for ais.tetraflow.cloud ---
sudo cp /opt/english-upgrade/ai-service/nginx-ais.tetraflow.cloud.example.conf \
        /etc/nginx/sites-available/ais.tetraflow.cloud
sudo ln -s /etc/nginx/sites-available/ais.tetraflow.cloud /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d ais.tetraflow.cloud

# --- 6. firewall: 80/443 public, 8788 never ---
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable

# --- 7. public checks ---
curl -fsS https://ais.tetraflow.cloud/api/ai/health
curl -i -X OPTIONS https://ais.tetraflow.cloud/api/ai/evaluate-writing \
  -H 'Origin: https://vocab.tetrahost.ir' \
  -H 'Access-Control-Request-Method: POST'
```

Then on the **frontend** server (`vocab.tetrahost.ir`): make sure `.env.production`
carries `VITE_AI_API_BASE_URL=https://ais.tetraflow.cloud`, run `npm run build`, and
deploy `dist/`. That file is gitignored, so it does not arrive with `git pull`.

Prerequisites for the block above: DNS `A` record for `ais.tetraflow.cloud` (section 0),
Node 20+ (section 1), and `ais.tetraflow.cloud.env.example` +
`nginx-ais.tetraflow.cloud.example.conf` present in `/opt/english-upgrade/ai-service`
(they are new; push or rsync them first).

Upgrading the runtime on a box that came with an old distro node, Ubuntu 20.04+:

```bash
sudo systemctl stop english-upgrade-ai.service   # if it is already crash-looping
sudo apt remove -y nodejs npm libnode-dev
sudo apt autoremove -y
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v                                          # expect v22.x
sudo systemctl start english-upgrade-ai.service
curl -fsS http://127.0.0.1:8788/api/ai/health
```

Check nothing else on the box needs the old runtime before removing it:
`systemctl list-units --type=service --state=running | grep -iE 'node|tts'`.

---

## 0. DNS

Add an `A` record (and `AAAA` if the server has IPv6):

```
ais.tetraflow.cloud.  A     <AI_SERVER_PUBLIC_IP>
```

Verify before requesting a certificate:

```bash
dig +short ais.tetraflow.cloud
```

## 1. Packages

`ai-service` is zero-dependency (Node builtins only), so `npm ci` is not required on this
server. **Node 20+ is a hard requirement** — the source uses `??`, optional chaining and
`node:test`, which older runtimes reject at parse time.

Check what the distro already put there before installing anything: Ubuntu's own `nodejs`
package can be as old as v12, and `apt install nodejs` will happily keep it.

```bash
node -v 2>/dev/null; which -a node nodejs; lsb_release -ds
```

On Ubuntu 20.04+:

```bash
sudo apt update
sudo apt install -y nginx git curl
sudo apt remove -y nodejs npm libnode-dev    # only if an old one is installed
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v    # must be >= v20
```

`apt remove nodejs` also removes anything that depends on it. If another service on the
box needs the distro node, skip the removal and install a standalone build instead
(see "Node is too old" under Troubleshooting), then point `ExecStart` at that binary.

## 2. Service user, code, state directory

Target layout — this is what the systemd unit and the env file both expect:

```
/opt/english-upgrade/ai-service/        <- server.mjs and its siblings
/opt/english-upgrade/ai-service/assessment/banks/   <- item banks, server-side only
/var/lib/english-upgrade-assessment/    <- writable session state
```

`ai-service/` has **no npm dependencies** — every import is relative or a `node:*`
builtin. There is nothing to `npm install` on this server, and the repo root is not
needed at runtime.

```bash
sudo useradd --system --home /opt/english-upgrade --shell /usr/sbin/nologin english-ai || true
sudo install -d -o english-ai -g english-ai -m 0755 /opt/english-upgrade
sudo install -d -o english-ai -g english-ai -m 0750 /var/lib/english-upgrade-assessment
```

Then get the code there, either way:

**a. Clone the whole repo** (also gives `package.json`, so `npm run ...` scripts work):

```bash
sudo git clone <repository-url> /opt/english-upgrade
sudo chown -R english-ai:english-ai /opt/english-upgrade
```

**b. Ship only `ai-service/`** — enough on its own. From a workstation checkout:

```bash
rsync -av --delete \
  --exclude '.assessment-state/' --exclude '*.test.mjs' --exclude '.env' \
  ./ai-service/ <user>@<ai-server>:/tmp/ai-service/
# on the server:
sudo rsync -a --delete /tmp/ai-service/ /opt/english-upgrade/ai-service/
sudo chown -R english-ai:english-ai /opt/english-upgrade/ai-service
```

The assessment item banks carry the canonical answers. They must live under
`/opt/english-upgrade/ai-service/assessment/banks` and never under the frontend's `public/`.

## 3. Environment file

Template: [`ai-service/ais.tetraflow.cloud.env.example`](../ai-service/ais.tetraflow.cloud.env.example).

```bash
sudo cp /opt/english-upgrade/ai-service/ais.tetraflow.cloud.env.example /etc/english-upgrade-ai.env
sudo nano /etc/english-upgrade-ai.env          # set AI_GATEWAY_API_KEY and AI_ALLOWED_ORIGINS
sudo chown root:english-ai /etc/english-upgrade-ai.env
sudo chmod 640 /etc/english-upgrade-ai.env
```

`AI_ALLOWED_ORIGINS` is the **browser** origin — `https://vocab.tetrahost.ir`, not `ais.tetraflow.cloud`.
Exact scheme+host, no trailing slash; multiple origins are comma-separated. The template already
carries the production value, so only `AI_GATEWAY_API_KEY` needs filling in.

## 4. Verify the upstream gateway before starting

No npm needed — call the checker directly, so this works whether or not the repo root is present:

```bash
set -a; . /etc/english-upgrade-ai.env; set +a
node /opt/english-upgrade/ai-service/verify-gateway.mjs
```

(With a full clone, `cd /opt/english-upgrade && npm run verify:gateway` does the same thing.)

Must report `GET /models` OK and list the configured model. It never prints the key.

## 5. systemd unit

```bash
sudo cp /opt/english-upgrade/ai-service/english-upgrade-ai.service.example \
        /etc/systemd/system/english-upgrade-ai.service
sudo systemctl daemon-reload
sudo systemctl enable --now english-upgrade-ai.service
sudo systemctl status english-upgrade-ai.service --no-pager
curl -fsS http://127.0.0.1:8788/api/ai/health
```

Expected:

```json
{"status":"ok","defaultProvider":"cloud","fallbackConfigured":false}
```

Logs:

```bash
sudo journalctl -u english-upgrade-ai.service -n 100 --no-pager
```

The unit runs `ProtectSystem=strict`; the only writable path is
`ReadWritePaths=/var/lib/english-upgrade-assessment`. If `ASSESSMENT_STATE_DIR`
is changed, the unit must be changed to match or every assessment write fails.

## 6. nginx vhost + TLS

```bash
sudo cp /opt/english-upgrade/ai-service/nginx-ais.tetraflow.cloud.example.conf \
        /etc/nginx/sites-available/ais.tetraflow.cloud
sudo ln -s /etc/nginx/sites-available/ais.tetraflow.cloud /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d ais.tetraflow.cloud
```

Public check:

```bash
curl -fsS https://ais.tetraflow.cloud/api/ai/health
curl -fsS https://ais.tetraflow.cloud/api/ai/providers
```

CORS preflight check with the real frontend origin:

```bash
curl -i -X OPTIONS https://ais.tetraflow.cloud/api/ai/evaluate-writing \
  -H 'Origin: https://vocab.tetrahost.ir' \
  -H 'Access-Control-Request-Method: POST'
```

A `403 origin-not-allowed` means `AI_ALLOWED_ORIGINS` does not match the origin exactly.

## 7. Firewall

Port 8788 stays private. Only 80/443 are public.

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ufw status
```

## 8. Point the frontend at the domain

`src/services/aiClient.ts` and `src/services/assessmentClient.ts` read
`VITE_AI_API_BASE_URL`. Empty (the default) keeps relative `/api/ai` paths, so the
Vite dev proxy and a same-origin nginx deployment keep working unchanged.

`.env.production` in this repo is already set for the `vocab.tetrahost.ir` build:

```env
VITE_AI_API_BASE_URL=https://ais.tetraflow.cloud
```

That file is gitignored, so it must exist on the frontend server (or in CI) before `npm run build`.

Then rebuild and redeploy the SPA:

```bash
npm run build       # -> dist/
```

Leave it unset to go back to proxying `/api/ai` under the frontend's own domain
(see [PRODUCTION_AI_GATEWAY.md](PRODUCTION_AI_GATEWAY.md)).

## 9. Updates

Full clone:

```bash
cd /opt/english-upgrade
sudo -u english-ai git pull origin main
sudo systemctl restart english-upgrade-ai.service
curl -fsS https://ais.tetraflow.cloud/api/ai/health
```

`ai-service/`-only install: re-run the rsync from step 2b, then

```bash
sudo systemctl restart english-upgrade-ai.service
curl -fsS https://ais.tetraflow.cloud/api/ai/health
```

Restart is required for any change under `ai-service/` or to `/etc/english-upgrade-ai.env`.

## 10. Key rotation

If `AI_GATEWAY_API_KEY` leaks: revoke it at the gateway first, then

```bash
sudo nano /etc/english-upgrade-ai.env
sudo systemctl restart english-upgrade-ai.service
set -a; . /etc/english-upgrade-ai.env; set +a
node /opt/english-upgrade/ai-service/verify-gateway.mjs
```

## Troubleshooting

### `SyntaxError: Unexpected token '?'` and a restart loop

```
server.mjs:75
    body = { ...body, code: codeByStatus[status] ?? (...) }
                                                  ^
SyntaxError: Unexpected token '?'
```

The node binary is too old — `??` needs v14+, and this service needs v20+. Stack frames
naming `internal/modules/esm/translators.js` are a v12-era giveaway. Fix the runtime
(section 1), do not edit the source.

```bash
sudo systemctl stop english-upgrade-ai.service   # stop the loop first
node -v
```

Standalone build, for a distro too old for NodeSource 20/22 (glibc < 2.28, e.g. Ubuntu 18.04):

```bash
cd /tmp && curl -fsSLO https://nodejs.org/dist/v22.12.0/node-v22.12.0-linux-x64.tar.xz
sudo mkdir -p /opt/node22
sudo tar -xJf node-v22.12.0-linux-x64.tar.xz -C /opt/node22 --strip-components=1
/opt/node22/bin/node -v
sudo sed -i 's|^ExecStart=.*|ExecStart=/opt/node22/bin/node /opt/english-upgrade/ai-service/server.mjs|' \
  /etc/systemd/system/english-upgrade-ai.service
sudo systemctl daemon-reload && sudo systemctl start english-upgrade-ai.service
```

### systemd runs a different node than your shell

The unit hardcodes `ExecStart=/usr/bin/node`. A v22 in your interactive shell proves
nothing if it came from nvm or `/usr/local` — systemd still launches `/usr/bin/node`,
as user `english-ai`, with no login shell and no `PATH` from your profile.

```bash
/usr/bin/node -v          # THIS is what systemd runs
which -a node             # everything else on your PATH
command -v node
```

If they differ, point the unit at the real binary:

```bash
REAL=$(command -v node); echo "$REAL"
sudo sed -i "s|^ExecStart=.*|ExecStart=$REAL /opt/english-upgrade/ai-service/server.mjs|" \
  /etc/systemd/system/english-upgrade-ai.service
sudo systemctl daemon-reload && sudo systemctl restart english-upgrade-ai.service
```

**Do not point it at an nvm install under a home directory.** The unit sets
`ProtectHome=true`, so `/home/*` and `/root/*` are blanked out inside the service's
mount namespace. systemd then reports:

```
Failed to locate executable /root/.nvm/versions/node/v22.18.0/bin/node: No such file or directory
Failed at step EXEC spawning ...: No such file or directory
status=203/EXEC
```

The file does exist — it is simply invisible to the service. Confirmed on
`fi-vmv2-nano`, 2026-12-04: shell `node -v` was v22.18.0 from `/root/.nvm`, while
`/usr/bin/node -v` was v12.22.9 (Ubuntu 22.04's distro package). Install Node
system-wide; `/opt` and `/usr` are both reachable under `ProtectHome=true` and
`ProtectSystem=strict`.

Preferred — NodeSource, so the runtime keeps getting security updates:

```bash
sudo systemctl stop english-upgrade-ai.service
apt-cache rdepends --installed nodejs        # check what else wants the distro node
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
/usr/bin/node -v                             # must print v22.x
sudo sed -i 's|^ExecStart=.*|ExecStart=/usr/bin/node /opt/english-upgrade/ai-service/server.mjs|' \
  /etc/systemd/system/english-upgrade-ai.service
sudo systemctl daemon-reload && sudo systemctl start english-upgrade-ai.service
```

Fallback when the distro node must stay — lift the nvm build out of `/root` into `/opt`:

```bash
sudo mkdir -p /opt/node22
sudo cp -a /root/.nvm/versions/node/v22.18.0/. /opt/node22/
sudo chmod -R a+rX /opt/node22
/opt/node22/bin/node -v
sudo sed -i 's|^ExecStart=.*|ExecStart=/opt/node22/bin/node /opt/english-upgrade/ai-service/server.mjs|' \
  /etc/systemd/system/english-upgrade-ai.service
sudo systemctl daemon-reload && sudo systemctl start english-upgrade-ai.service
```

That copy gets no automatic security updates — prefer NodeSource unless something
genuinely blocks it.

Restart-and-check loop after any runtime or env change:

```bash
sudo systemctl restart english-upgrade-ai.service
sudo systemctl is-active english-upgrade-ai.service
curl -sS -o /dev/null -w 'local:%{http_code}\n' http://127.0.0.1:8788/api/ai/health
sudo journalctl -u english-upgrade-ai.service -n 20 --no-pager
```

### Cloudflare `error code: 502` with `server: cloudflare`

A 16-byte `error code: 502` body with `cf-ray` is Cloudflare's own error page, not nginx's
HTML 502 — Cloudflare got nothing usable from the origin. Work inwards, not outwards:

```bash
systemctl is-active english-upgrade-ai.service
curl -sS -o /dev/null -w 'local:%{http_code}\n' http://127.0.0.1:8788/api/ai/health
sudo ss -ltnp | grep -E ':(80|443|8788)\b'
curl -skS -o /dev/null -w 'https:%{http_code}\n' -H 'Host: ais.tetraflow.cloud' https://127.0.0.1/api/ai/health
sudo tail -20 /var/log/nginx/error.log
sudo journalctl -u english-upgrade-ai.service -n 30 --no-pager
```

| Symptom | Cause | Fix |
|---|---|---|
| service not active, journal shows a crash | runtime or env error | fix that first; everything downstream is noise |
| `local:` is not 200 | service down or bound elsewhere | journal; check `AI_HOST`/`AI_SERVICE_PORT` |
| no `:443` listener | certbot never installed a TLS block, while Cloudflare SSL mode dials origin 443 | re-run certbot |
| local https fails, http works | origin TLS broken | fix the cert, then set Cloudflare SSL/TLS to Full (strict) |
| `dig` IPs are not this server | A record points elsewhere | correct the record |

### `providers` reports `configured: true, available: false`

```json
{"id":"cloud","configured":true,"available":false,"detail":"Cloud API credentials were rejected",
 "defaultModel":"gemini-tutor","models":["gemini-tutor","gemini-default"]}
```

`configured` only means the variables are present. `available: false` with that detail means
the **upstream** gateway answered 401 or 403: the service sends
`Authorization: Bearer $AI_GATEWAY_API_KEY` to `$AI_GATEWAY_URL/models`
(`ai-service/providers.mjs`) and maps those two statuses to this message. Nothing is wrong
with nginx, TLS or the service.

Inspect what the server holds, without printing the key:

```bash
set -a; . /etc/english-upgrade-ai.env; set +a
echo "url=$AI_GATEWAY_URL"
printf 'key: len=%s prefix=%s suffix=%s\n' \
  "${#AI_GATEWAY_API_KEY}" "${AI_GATEWAY_API_KEY:0:3}" "${AI_GATEWAY_API_KEY: -4}"
case "$AI_GATEWAY_API_KEY" in *" "*|*$'\t'*|*'"'*) echo "WARNING: whitespace or quotes in the value";; esac

# ask the upstream directly
curl -sS -o /dev/null -w 'upstream /models -> %{http_code}\n' \
  -H "Authorization: Bearer $AI_GATEWAY_API_KEY" "$AI_GATEWAY_URL/models"

# the service's own checker; prints detail, never the key
node /opt/english-upgrade/ai-service/verify-gateway.mjs
```

| Finding | Meaning | Fix |
|---|---|---|
| `len=22`, prefix `rep` | still the template placeholder `replace-with-server-key` | paste the real key |
| curl returns 401/403 | key revoked, or belongs to another account | issue a new key at the gateway |
| curl returns 200 but the service still says rejected | the process is running with older values — `EnvironmentFile` is read only at start | `sudo systemctl restart english-upgrade-ai.service` |
| whitespace/quote warning | a stray space or pasted quotes are part of the value (systemd strips matched quotes, but keeps a trailing space) | re-enter the line |

Then confirm:

```bash
sudo systemctl restart english-upgrade-ai.service
curl -s https://ais.tetraflow.cloud/api/ai/providers | python3 -m json.tool | grep -A4 '"cloud"'
```

Target state for `cloud` is `configured: true, available: true`.

Note on `ollama`: it reports `configured: false` on this deployment and that is intended —
the frontend never requests it (see the provider note below). A request body carrying
`"provider":"ollama"` comes back as
`{"error":"The selected AI provider is not configured on this server","code":"not-configured"}`.

### The app must not request `ollama`

The SPA stores the provider choice in `localStorage` under
`english-upgrade-ai-settings`. Storage version 1 defaulted to `ollama`, which fails on this
deployment. Version 2 defaults to `cloud` and its migration rewrites any stored value to
`cloud`, so an existing browser repairs itself on first load after the new bundle ships —
no manual cache clearing. The AI Settings screen offers only the gateway.

If AI calls fail with `not-configured` while `/api/ai/providers` shows cloud available, the
browser is running an old bundle: hard-reload, and check that the deployed assets carry the
hostname.

```bash
grep -ro 'ais\.tetraflow\.cloud' dist/assets/ | head -1
```

### Cloudflare proxy and certbot

With the record proxied (orange cloud), HTTP-01 can fail in some setups. Grey-cloud
`ais.tetraflow.cloud`, run `sudo certbot --nginx -d ais.tetraflow.cloud`, then re-enable
the proxy with SSL/TLS mode **Full (strict)**. Keep `AI_RATE_LIMIT_PER_MINUTE` low
regardless: Cloudflare sends its own IP as the peer, so nginx passes that to the service
in `X-Real-IP` unless you restore the visitor IP at the Cloudflare layer — per-IP rate
limiting is weaker than it looks behind a proxy.

## Security limits of this setup

- There is no user authentication. An origin allowlist is not authentication: anything
  that can reach `https://ais.tetraflow.cloud/api/ai/*` can spend gateway quota, bounded
  only by `AI_RATE_LIMIT_PER_MINUTE` per IP. Acceptable for a single-user deployment;
  multi-user requires a real authenticated boundary in front of the service.
- Giving the service its own public hostname makes it easier to find than a
  `/api/ai` path under the app domain. Keep the rate limit low, and consider
  restricting the vhost by IP, or basic auth, if the frontend server is static.
- Logs carry metadata only — no learner text, no credentials.
