# Production AI Gateway Deployment

This project runs the AI gateway as a private Node service. The browser calls the application origin at `/api/ai/*`; the service calls the OpenAI-compatible Gateway at `https://ai.tetraflow.cloud/v1`.

## Separate AI server

> For the live deployment on its own hostname — `ais.tetraflow.cloud` serving the
> `vocab.tetrahost.ir` frontend — follow [AI_SERVICE_DOMAIN_DEPLOY.md](AI_SERVICE_DOMAIN_DEPLOY.md).
> It has the DNS, TLS, CORS and `VITE_AI_API_BASE_URL` steps this section omits.

`ai-service` can run on a different server from the frontend. The AI server needs Node.js, the repository's `ai-service/` directory, the server-side assessment banks, and outbound HTTPS access to the Gateway. The frontend server does not need the Gateway API key.

### Install on the AI server

```bash
git clone <repository-url> /opt/english-upgrade
cd /opt/english-upgrade
npm ci
```

Create `/etc/english-upgrade-ai.env`:

```env
AI_HOST=0.0.0.0
AI_SERVICE_PORT=8788
AI_PROVIDER=cloud
AI_ALLOWED_ORIGINS=https://frontend-domain.example

AI_GATEWAY_URL=https://ai.tetraflow.cloud/v1
AI_GATEWAY_API_KEY=replace-with-the-server-key
AI_GATEWAY_MODEL=gemini-tutor
AI_GATEWAY_MODELS=gemini-tutor,gemini-default

ASSESSMENT_STATE_DIR=/var/lib/english-upgrade-assessment
ASSESSMENT_BANKS_DIR=/opt/english-upgrade/ai-service/assessment/banks
```

Use `AI_HOST=127.0.0.1` when a reverse proxy runs on the same AI server. Use `0.0.0.0` only when the frontend server reaches the AI server through a private network or a firewall-restricted address.

Verify the external Gateway before starting the service:

```bash
cd /opt/english-upgrade
set -a
. /etc/english-upgrade-ai.env
set +a
npm run verify:gateway
```

### Run with systemd

```bash
sudo install -d -o english-ai -g english-ai -m 0750 /var/lib/english-upgrade-assessment
sudo cp ai-service/english-upgrade-ai.service.example /etc/systemd/system/english-upgrade-ai.service
sudo systemctl daemon-reload
sudo systemctl enable --now english-upgrade-ai.service
sudo systemctl status english-upgrade-ai.service
```

Local health check on the AI server:

```bash
curl http://127.0.0.1:8788/api/ai/health
```

### Connect the separate frontend server

On the frontend server's HTTPS virtual host, proxy these paths to the private AI server:

```nginx
location ^~ /api/ai/ {
    proxy_pass http://AI_SERVER_PRIVATE_IP:8788;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}

location ^~ /api/assessment/ {
    proxy_pass http://AI_SERVER_PRIVATE_IP:8788;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Then set `AI_ALLOWED_ORIGINS` to the exact public frontend origin, open port `8788` only between the two servers, and verify from the frontend server:

```bash
curl https://frontend-domain.example/api/ai/health
```

Never expose `AI_GATEWAY_API_KEY` to the frontend server or a `VITE_*` variable.

## 1. Build and install

```bash
cd /opt/english-upgrade
npm ci
npm run build
```

## 2. Configure secrets

Create `/etc/english-upgrade-ai.env` with mode `640`. Never put the key in `VITE_*` variables or committed files.

```env
AI_HOST=127.0.0.1
AI_SERVICE_PORT=8788
AI_PROVIDER=cloud
AI_ALLOWED_ORIGINS=https://your-domain.example

AI_GATEWAY_URL=https://ai.tetraflow.cloud/v1
AI_GATEWAY_API_KEY=replace-with-the-server-key
AI_GATEWAY_MODEL=gemini-tutor
AI_GATEWAY_MODELS=gemini-tutor,gemini-default
AI_REQUEST_TIMEOUT_MS=90000
AI_RATE_LIMIT_PER_MINUTE=10
AI_MAX_SUBMISSION_CHARS=8000
AI_MAX_BODY_BYTES=65536

ASSESSMENT_STATE_DIR=/var/lib/english-upgrade-assessment
ASSESSMENT_BANKS_DIR=/opt/english-upgrade/ai-service/assessment/banks
ASSESSMENT_RATE_LIMIT_PER_MINUTE=60
```

```bash
sudo install -o root -g english-ai -m 0640 /tmp/english-upgrade-ai.env /etc/english-upgrade-ai.env
sudo install -d -o english-ai -g english-ai -m 0750 /var/lib/english-upgrade-assessment
```

## 3. Verify the provider before starting

Run this from the project directory with the environment file available to the process:

```bash
set -a
. /etc/english-upgrade-ai.env
set +a
npm run verify:gateway
```

The check must report `GET /models` successfully and list `gemini-tutor` or another configured model. It never prints the API key.

## 4. Install the systemd service

The repository unit is [english-upgrade-ai.service.example](../ai-service/english-upgrade-ai.service.example). Update `/opt/english-upgrade` if the installation path differs.

```bash
sudo cp ai-service/english-upgrade-ai.service.example /etc/systemd/system/english-upgrade-ai.service
sudo systemctl daemon-reload
sudo systemctl enable --now english-upgrade-ai.service
sudo systemctl status english-upgrade-ai.service
```

Useful diagnostics:

```bash
sudo journalctl -u english-upgrade-ai.service -n 100 --no-pager
curl -fsS http://127.0.0.1:8788/api/ai/health
```

Expected health response:

```json
{"status":"ok","defaultProvider":"cloud","fallbackConfigured":false}
```

## 5. Reverse proxy

Proxy `/api/ai/` and `/api/assessment/` to `http://127.0.0.1:8788`. Do not expose port `8788` publicly. The browser origin must exactly match `AI_ALLOWED_ORIGINS`.

## 6. Frontend deployment

```bash
npm run build
```

Serve `dist/` from the HTTPS virtual host. After deployment verify the health endpoint through the public host and test an AI request from the application UI.

## 7. Rollback and key rotation

Deploy a previous application revision, restart the service, and verify health. If a key is exposed, revoke it at the Gateway immediately, replace `AI_GATEWAY_API_KEY`, then run `systemctl restart english-upgrade-ai.service` and `npm run verify:gateway`.

## Security requirements

- Keep the service bound to `127.0.0.1`.
- Keep Gateway credentials server-side only.
- Use HTTPS for the public application.
- Set a real authenticated boundary before multi-user deployment; an origin allowlist is not authentication.
