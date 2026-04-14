# AgenTrade API Provider Map

This document tracks every external API key, where it is used, and current fallback behavior.

## Market and News Providers

| Provider | Env Key | Current Code Path | Purpose |
| --- | --- | --- | --- |
| Financial Modeling Prep | `FMP_KEY` | `apps/api/src/ingestion/sources/finnhub.adapter.ts`, `apps/api/src/prices/price.service.ts`, `apps/api/src/fundamentals/*` | Quotes, bars, fundamentals, news |
| NewsAPI | `NEWSAPI_KEY` | `apps/api/src/ingestion/sources/newsapi.adapter.ts` | General and macro news feed |
| Finnhub (news) | `FINNHUB_KEY` | `apps/api/src/ingestion/sources/finnhub-news.adapter.ts` | Company-specific news |
| Polygon (news) | `POLYGON_KEY` | `apps/api/src/ingestion/sources/polygon-news.adapter.ts` | Company-specific news |
| Alpha Vantage (news sentiment) | `ALPHAVANTAGE_KEY` | `apps/api/src/ingestion/sources/alphavantage-news.adapter.ts` | Additional news feed coverage |
| RSS Feeds | None | `apps/api/src/ingestion/sources/rss.adapter.ts` | Free baseline feed |
| Google Finance (fallback only) | None | `apps/api/src/ingestion/sources/google-finance.adapter.ts` | Fallback source when primary feeds are sparse |

## LLM Providers

| Provider | Env Key | Current Code Path | Purpose |
| --- | --- | --- | --- |
| Gemini | `GEMINI_API_KEY` | `apps/api/src/llm/gemini.service.ts`, `apps/api/src/nlp/summarization.service.ts` | Primary chat generation and summarization |
| Groq | `GROQ_API_KEY` | `apps/api/src/llm/gemini.service.ts` | LLM fallback path |

## Other Data Providers

| Provider | Env Key | Current Code Path | Purpose |
| --- | --- | --- | --- |
| FRED | `FRED_API_KEY` | `apps/api/src/ingestion/sources/fred/fred.service.ts` | Macro indicator ingestion |
| Webull OpenAPI | `WEBULL_*` | `apps/api/src/webull/*` | Broker/account/trading integration |

## Ingestion Source Strategy

1. Primary sources run in parallel: NewsAPI, FMP, Finnhub, Polygon, Alpha Vantage, RSS.
2. Google Finance scraping runs only if primary article count is lower than `MIN_PRIMARY_NEWS` and `GOOGLE_FINANCE_FALLBACK_ENABLED=true`.
3. Deduplication and velocity scoring are applied before queuing NLP analysis.

## Runtime Controls

- `GOOGLE_FINANCE_FALLBACK_ENABLED=true|false`
- `MIN_PRIMARY_NEWS=<number>`

These are consumed in `apps/api/src/ingestion/ingestion.service.ts`.
