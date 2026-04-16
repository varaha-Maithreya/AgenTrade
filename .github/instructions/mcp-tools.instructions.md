# AgenTrade MCP Tools Skill

Reference for all MCP tools exposed by the AgenTrade MCP server.
The MCP server runs via: `npx ts-node apps/api/src/mcp-server.ts`

## Tool Reference

### Market Data
| Tool | Description | Required Params | Optional Params |
|------|-------------|----------------|-----------------|
| `get_price` | Latest stock quote | `ticker` | — |
| `search_articles` | Semantic search in news DB | `query` | `ticker` |
| `web_search` | Live web search | `query` | — |
| `get_intelligence_report` | Full RAG analysis | `query` | `ticker` |

### Quantitative Models
| Tool | Description | Required Params | Optional Params |
|------|-------------|----------------|-----------------|
| `get_garch_volatility` | GARCH(1,1) vol analysis | `ticker` | — |
| `get_kalman_trend` | Kalman filter trend | `ticker` | — |
| `get_regression_forecast` | OLS regression | `ticker` | `lookback_days`, `forecast_days` |
| `get_monte_carlo_stock` | Monte Carlo simulation | `ticker` | `days`, `num_simulations`, `current_price` |
| `get_hmm_regime` | HMM regime detection | `ticker` | `lookback_days`, `num_states` |
| `get_timesfm_forecast` | TimesFM forecast | `ticker` | `horizon` |

### Portfolio Analytics
| Tool | Description | Required Params | Optional Params |
|------|-------------|----------------|-----------------|
| `get_quant_portfolio_risk` | Portfolio risk metrics | — | — |
| `get_quant_correlation_matrix` | Correlation matrix | `tickers_csv` | — |
| `compare_relative_value` | Relative value comparison | `ticker1`, `ticker2` | — |

### Options Pricing
| Tool | Description | Required Params | Optional Params |
|------|-------------|----------------|-----------------|
| `price_option_black_scholes` | BS pricing + Greeks | `spot`, `strike`, `time_to_expiry`, `volatility` | `risk_free_rate`, `option_type` |
| `get_option_implied_volatility` | IV estimation | `spot`, `strike`, `time_to_expiry`, `market_price` | `risk_free_rate`, `option_type` |
| `build_option_chain` | Theoretical chain | `spot`, `volatility`, `days_to_expiry_csv`, `strikes_csv` | `risk_free_rate` |

## Common Patterns

### Quick Quote
```
get_price(ticker="AAPL")
```

### Full Quant Analysis
```
get_price(ticker="AAPL")
get_hmm_regime(ticker="AAPL")
get_garch_volatility(ticker="AAPL")
get_kalman_trend(ticker="AAPL")
get_regression_forecast(ticker="AAPL", lookback_days=90, forecast_days=30)
get_monte_carlo_stock(ticker="AAPL", days=30, num_simulations=5000)
```

### Portfolio Risk Check
```
get_quant_portfolio_risk()
get_quant_correlation_matrix(tickers_csv="AAPL,MSFT,GOOGL,NVDA,AMZN")
```

### Options Analysis
```
get_price(ticker="AAPL")  # Get spot price first
get_garch_volatility(ticker="AAPL")  # Get realized vol
price_option_black_scholes(spot=195, strike=200, time_to_expiry=0.082, volatility=0.25)
build_option_chain(spot=195, volatility=0.25, days_to_expiry_csv="7,30,60", strikes_csv="180,185,190,195,200,205,210")
```

## Error Handling
- If a tool returns `{ error: "..." }`, the data may be unavailable
- Stale data: check `fetchedAt` timestamps on quotes
- Missing ticker: the stock may not be in the watchlist yet
- Rate limits: wait and retry after 5 seconds
