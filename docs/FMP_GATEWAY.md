# FMP Gateway API

This workspace now exposes a dedicated Financial Modeling Prep gateway under `api/fmp`.

## Auth

All calls require `X-TRADER-KEY` (same guard as other API routes).

## Endpoints

- `GET /api/fmp/status`
- `GET /api/fmp/quote?symbol=NVDA`
- `GET /api/fmp/quote-short?symbol=NVDA`
- `GET /api/fmp/chart/realtime?symbol=NVDA&interval=1min&limit=390`
- `GET /api/fmp/chart/eod?symbol=NVDA&mode=full`
- `GET /api/fmp/market/batch-exchange-quote?exchange=NASDAQ`
- `GET /api/fmp/news/stock-latest?page=0&limit=50`
- `GET /api/fmp/proxy?endpoint=quote&symbol=NVDA`

## Universal FMP Access

Use `GET /api/fmp/proxy` with any stable endpoint path in `endpoint`.

Example:

- `GET /api/fmp/proxy?endpoint=historical-chart/5min&symbol=NVDA&limit=200`
- `GET /api/fmp/proxy?endpoint=key-metrics&symbol=NVDA`
- `GET /api/fmp/proxy?endpoint=news/stock-latest&page=0&limit=20`

The proxy automatically appends `apikey` server-side from `FMP_KEY`.

## Realtime Chart Fallback

If intraday plan access returns provider errors (for example HTTP 402),
`/api/fmp/chart/realtime` falls back to EOD light bars normalized to OHLC shape
so frontend chart rendering does not break.
