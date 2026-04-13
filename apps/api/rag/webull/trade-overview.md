# Trading API Overview

The Trading API lets you manage accounts, place and manage orders, and receive real-time order status updates — all programmatically. It supports stocks, options, futures, crypto, and event contracts.

:::tip
The Webull SDK simplifies integration by handling authentication and protocol details. See [SDKs and Tools](../sdk.md) for installation.
:::

## Supported Products

| Product | Description | Details |
|---------|-------------|---------|
| Stocks | US equities (NYSE, NASDAQ), fractional shares, short selling | [Orders](trade.md) |
| Options | Single-leg and multi-leg strategies (Covered Stock, Vertical, Iron Condor, etc.) | [Orders](trade.md) |
| Futures | Index, interest rate, currency, agriculture, metals, energy, crypto futures | [Futures](futures.md) |
| Crypto | 70+ crypto assets, spot trading 24/7 | [Crypto](crypto.md) |
| Event Contracts | Binary outcome contracts across economics, politics, sports, and more | [Event Contracts](event-contract.md) |

## Feature Matrix

✓ = Supported, X = Not yet supported (may be added in the future), - = Not applicable

| Feature | Stocks | Options | Futures | Crypto | Event Contracts |
|---------|:------:|:-------:|:-------:|:------:|:---------------:|
| Market Order | ✓ | X | ✓ | ✓ | - |
| Limit Order | ✓ | ✓ | ✓ | ✓ | ✓ |
| Stop Loss | ✓ | ✓ | ✓ | X | - |
| Stop Loss Limit | ✓ | ✓ | ✓ | ✓ | - |
| Trailing Stop Loss | ✓ | X | ✓ | X | - |
| Fractional Shares | ✓ | - | - | ✓ | ✓ |
| Short Selling | ✓ | - | - | - | - |
| Combo Orders (OTO/OCO/OTOCO) | ✓ | ✓ | X | X | - |
| Take-Profit / Stop-Loss | ✓ | ✓ | X | X | - |
| Algo Orders (TWAP/VWAP/POV) | ✓ | X | X | X | X |
| Extended Hours Trading | ✓ | - | - | - | - |
| Overnight Session | ✓ | - | - | - | - |
| 24/7 Trading | - | - | - | ✓ | - |
| Near 24/6 Trading | - | - | ✓ | - | - |

## API Reference

### Instruments

| Endpoint | Rate Limit | Description |
|----------|------------|-------------|
| [Stock Instruments](../reference/instrument-list.api.mdx) | 10/30s | Retrieve instrument details for given stock symbols |
| [Futures Products](../reference/futures-products.api.mdx) | 10/30s | List available futures product categories |
| [Futures Contracts (by Symbol)](../reference/futures-instrument-list.api.mdx) | 10/30s | Query futures contracts by symbol |
| [Futures Contracts (by Code)](../reference/futures-instrument-list-by-code.api.mdx) | 10/30s | Query futures contracts by product code |
| [Crypto Instruments](../reference/crypto-instrument-list.api.mdx) | 10/30s | List available crypto trading pairs |
| [Event Contract Series](../reference/event-series-list.api.mdx) | — | List available event contract series |
| [Event Contract Instruments](../reference/event-market-list.api.mdx) | — | Query event contract details |

### Account

| Endpoint | Rate Limit | Description |
|----------|------------|-------------|
| [Account List](../reference/account-list.api.mdx) | 10/30s | Retrieve all accounts under your credentials |
| [Account Balance](../reference/account-balance.api.mdx) | 2/2s | Query balance, buying power, and cash details |
| [Account Positions](../reference/account-position.api.mdx) | 2/2s | Retrieve current holdings and positions |

### Orders

| Endpoint | Rate Limit | Description |
|----------|------------|-------------|
| [Preview Order](../reference/common-order-preview.api.mdx) | 150/10s | Estimate costs before placing an order |
| [Place Order](../reference/common-order-place.api.mdx) | 600/60s | Submit orders for stocks, options, futures, or crypto |
| [Batch Place Orders](../reference/order-batch-place.api.mdx) | 600/60s | Submit multiple orders in a single request |
| [Replace Order](../reference/common-order-replace.api.mdx) | 600/60s | Modify an existing open order |
| [Cancel Order](../reference/common-order-cancel.api.mdx) | 600/60s | Cancel a pending or open order |
| [Order History](../reference/order-history.api.mdx) | 2/2s | Query historical order records |
| [Open Orders](../reference/order-open.api.mdx) | 2/2s | Retrieve current open orders |
| [Order Detail](../reference/order-detail.api.mdx) | 2/2s | Get detailed info for a specific order |

### Real-Time Events

| Endpoint | Protocol | Description |
|----------|----------|-------------|
| [Trade Event Subscription](../reference/custom/subscribe-trade-events.api.mdx) | gRPC | Subscribe to live order status changes (filled, cancelled, failed, etc.) |

## What's Next

- [Trading API Getting Started](getting-started.md) — Make your first trade in 5 steps
- [Accounts](account.md) — Query balances and positions
- [Orders](trade.md) — Stock and options order management

