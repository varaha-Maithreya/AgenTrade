# User API Keys

AgenTrade now uses three separate authentication layers:

- `TRADER_API_KEY`: internal trust secret used only between the Next.js proxy and the Nest API.
- `agentrade_session`: browser session cookie for logged-in web users.
- Per-user API keys: programmatic access credentials for scripts, CLIs, and integrations.

## Security model

- The browser should not store `TRADER_API_KEY`.
- The public web app calls the Nest API through the Next.js proxy at `/api/*`.
- Programmatic clients can also call `/api/*`, but they should authenticate with a user API key using `Authorization: Bearer <raw-key>`.
- The proxy forwards the bearer token and injects the internal `X-TRADER-KEY` server-side.

## Session-only key management endpoints

These endpoints are for authenticated browser sessions only:

- `GET /api/auth/api-keys`
- `POST /api/auth/api-keys`
- `DELETE /api/auth/api-keys/:id`

### Create API key request

```json
{
  "name": "Local quant script",
  "scopes": ["portfolio:read", "watchlist:read"],
  "expiresAt": "2026-12-31T23:59:59.000Z"
}
```

### Available scopes

- `portfolio:read`
- `portfolio:write`
- `watchlist:read`
- `watchlist:write`

API keys are stored hashed at rest, can be revoked, can expire, and track `lastUsedAt`.
The raw key is returned only once at creation time.

## Programmatic usage examples

Call the public web origin, not the internal Nest container directly.

### Read portfolio

```bash
curl -H "Authorization: Bearer <raw-user-api-key>" \
  https://your-domain.example/api/portfolio
```

### Add a watchlist company

```bash
curl -X POST \
  -H "Authorization: Bearer <raw-user-api-key>" \
  -H "Content-Type: application/json" \
  -d '{"ticker":"NVDA","name":"NVIDIA","thesis":"AI compute leader"}' \
  https://your-domain.example/api/watchlist/companies
```

If an API key is missing the required scope, the API returns `403 Forbidden`.
If an API key is expired or revoked, the user-scoped endpoints return `401 Unauthorized`.
