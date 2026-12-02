# Clearpoint live browser runner

This separate Node service supplies real Chromium rendering to the Clearpoint app, whose Cloudflare Worker cannot launch a browser process. It is implemented but **not connected to a deployed runner yet**.

## What a run does

1. Starts a new sandboxed Chromium process and fresh browser context.
2. Loads the public URL with JavaScript, styles, fonts, and images enabled.
3. Waits for document load, fonts, and an optional visible CSS selector.
4. Runs axe-core 4.13.0 and takes a viewport screenshot.
5. Executes up to three named button or keyboard steps and audits each resulting state.
6. Optionally records 12 Tab stops after the final state.
7. Returns structured evidence and closes all browser/proxy resources.

Initial and later states stay separate. A failed step preserves earlier evidence, marks the run partial, and stops later steps. Keyboard traces are evidence for review, not proof of keyboard conformance. The service does not calculate a compliance score.

## Deploy with Docker

Use a Docker-capable Linux host with at least 2 GB available memory, working user namespaces, and outbound DNS/HTTP(S). The supplied image runs as `pwuser`, with Chromium sandboxing enabled. The vendored Playwright seccomp profile permits the user namespaces needed by that sandbox. Do not disable sandboxing to work around an incompatible host.

From this folder, create a random secret in your shell and start the service:

```sh
export RUNNER_TOKEN="$(openssl rand -hex 32)"
# Optional exact hostname allowlist for initial audit targets:
export RUNNER_ALLOWED_HOSTS="example.com,www.your-site.com"
docker compose up --build -d
```

PowerShell with Docker Desktop (Linux containers):

```powershell
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$rng.Dispose()
$env:RUNNER_TOKEN = [Convert]::ToBase64String($bytes)
docker compose up --build -d
```

The token stays in the shell environment and Docker container configuration. Copy its value directly into your deployment secret manager; do not commit it or send it through the web form. Configure your deployment to retain the same secret across restarts.

The port binds to **127.0.0.1:4318**. Place an HTTPS reverse proxy in front of it, with an audit-route timeout of at least 90 seconds and a response limit of at least 4 MB. Preserve the Authorization header. Use a valid TLS certificate. A hosted Clearpoint app needs an HTTPS endpoint it can reach; a PC-only localhost service is not reachable from the hosted app without separately configured private connectivity or an authenticated HTTPS endpoint.

Example Caddy configuration, replacing the hostname with one you control:

```caddyfile
audit-runner.your-domain.com {
  reverse_proxy 127.0.0.1:4318 {
    transport http {
      response_header_timeout 90s
    }
  }
}
```

Configure these **server-side Site environment variables**, then deploy the app to apply them:

| Variable | Value |
| --- | --- |
| `CLEARPOINT_RUNNER_URL` | The HTTPS runner base URL, without `/audit`, query, or credentials |
| `CLEARPOINT_RUNNER_TOKEN` | The same value as `RUNNER_TOKEN`; mark it secret |

Open **Browser audit**, select **Check connection**, and run a live audit. No provider credentials or browser cookies are sent from the user's browser to the runner.

## Local development and tests

Use Node 22+ on a supported Playwright platform, with a non-root user on Linux:

```sh
npm ci
npx playwright install chromium
npm test
npm run test:browser
# Set RUNNER_TOKEN securely first, then:
npm start
```

The app permits `http://127.0.0.1:4318` only outside production. For local framework development, set `CLEARPOINT_RUNNER_URL` and `CLEARPOINT_RUNNER_TOKEN` in the framework's untracked environment configuration. Production requires HTTPS.

`npm test` covers network policy, API authentication, concurrency, cleanup, and browser orchestration with a simulated browser. `npm run test:browser` is the real Chromium test: a controlled fixture loads external JavaScript/CSS, opens a dialog, checks a mobile viewport and captures axe findings/screenshots/keyboard evidence. It preserves sandboxing. The fixture-only transport is injected by the test and is not a server option.

Verification in the authoring environment: 9 runner tests and 24 app checks passed. The real Chromium test could not run here because the browser download failed and system-package installation was denied. Run it on the deployment host before enabling the service. The Docker image and live provider connection have not been exercised here.

## API

Both endpoints require `Authorization: Bearer <RUNNER_TOKEN>`. There is no browser-facing CORS endpoint.

- `GET /health`: readiness information and active job count.
- `POST /audit`: one bounded audit, with a 75-second overall limit. At most two run concurrently; additional requests return 429 and `Retry-After: 15`.

Example JSON body:

```json
{
  "url": "https://your-site.com/#/route",
  "target": "AA",
  "viewport": "mobile",
  "waitFor": "#app-ready",
  "keyboard": true,
  "steps": [
    {"type": "click", "label": "Menu open", "selector": "#open-menu"},
    {"type": "press", "label": "Menu dismissed", "key": "Escape"}
  ]
}
```

Viewport values: `desktop` (1280×900), `mobile` (390×844), and `narrow` (320×800), all CSS pixels at device scale 1. These are viewport presets, not mobile device or touch emulation. Levels: `A` and `AA`. Keyboard keys: `Tab`, `Shift+Tab`, `Escape`. Click selectors must identify exactly one button outside links and forms. Arbitrary scripts, file uploads, typing, and form submissions are not accepted.

## Boundaries

- Every job uses an ephemeral HTTP proxy. The proxy validates each destination, resolves DNS, rejects restricted answers, and connects to the exact checked IPv4 address. Redirects and subresources go through the same policy. IPv6-only targets are unsupported.
- Browser proxy bypass for loopback is disabled. QUIC and non-proxied WebRTC UDP are disabled. TLS validation remains enabled. Use a dedicated host/network with outbound private-address restrictions as defense in depth for untrusted page code.
- Non-GET/HEAD requests, WebSockets, service workers, downloads, popups, and permission grants are excluded. Some apps use POST or WebSockets for read operations; their data may be missing. GET endpoints can still have side effects on poorly designed sites, so audit pages you are authorized to exercise.
- Embedded frame contents are not audited. Axe scans the top-level document and supported shadow DOM. The tool does not solve CAPTCHAs, bypass login, or evade blocked access.
- Per job: at most 400 proxy requests/connections and 50 MB of incoming transport data; at most 4 state screenshots, each under 350 KB encoded. Per-rule evidence is capped at 40 elements while preserving total counts.
- Reports and screenshots can contain visible page content. The service returns them without storing them in a database or logging bodies. Clearpoint retains reports in local browser history and exports.

## Dependency references

- [Playwright Docker and sandbox guidance](https://playwright.dev/docs/docker)
- [Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing)
- [Playwright network interception](https://playwright.dev/docs/network)
- `seccomp_profile.json` is copied from Microsoft Playwright v1.64.0, licensed under Apache 2.0; see `PLAYWRIGHT-LICENSE`.
