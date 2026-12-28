# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in AgenTrade, **please do not open a public GitHub issue** with exploit details.

Instead, report it privately via GitHub's **Security → Advisories → Report a vulnerability** page on this repository:

- https://github.com/varaha-Maithreya/AgenTrade/security/advisories/new

Include a clear description, affected file(s) or endpoint(s), steps to reproduce, and potential impact. We will acknowledge reports as quickly as possible and coordinate a fix before public disclosure.

## Self-Hosting Security Model

AgenTrade is designed for **local, single-user or trusted-network self-hosting**:

- **Loopback-only binding:** Services listen on `127.0.0.1` by default. **Do not** expose AgenTrade ports directly to the public internet or port-forward them without a hardened reverse proxy and authentication layer.
- **Mandatory credentials:** `docker compose` refuses to start until `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `NEO4J_PASSWORD`, and `GRAFANA_ADMIN_PASSWORD` are set in `.env` (use `openssl rand -hex 24`). Never reuse default or weak passwords.
- **Sandboxed Python execution:** The NLP/quant `/execute` endpoint runs untrusted Python code inside an unprivileged **Bubblewrap (`bwrap`)** sandbox. Keep host isolation enabled and verify `bwrap` availability on your platform before running arbitrary code.
- **No live broker orders:** AgenTrade currently has no live brokerage integration. Treat any future live-trading extension as high-risk financial infrastructure requiring independent security review.
- **Secret hygiene:** Never commit `.env` files, broker credentials, API keys, or personal data. Rotate any key immediately if it is accidentally exposed.

## Supported Versions

AgenTrade is in Alpha (`v0.1.0-alpha`). Security fixes target the latest commit on `main`.
