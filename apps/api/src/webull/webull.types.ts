// ─── Webull OpenAPI Types ────────────────────────────────────────────────────

export interface WebullAccount {
  accountId: string
  accountType: string
  currency: string
  status: string
}

export interface WebullBalance {
  accountId: string
  netLiquidation: number
  totalCash: number
  buyingPower: number
  unrealizedPnl: number
  realizedPnl: number
  currency: string
}

export interface WebullPosition {
  symbol: string
  instrumentId: string
  quantity: number
  avgCost: number
  marketValue: number
  unrealizedPnl: number
  unrealizedPnlPercent: number
  currentPrice: number
}

export interface WebullStockSnapshot {
  symbol: string
  open: number
  high: number
  low: number
  close: number
  lastPrice: number
  volume: number
  changePercent: number
  change: number
  marketStatus: string
}

export interface WebullBar {
  timestamp: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface WebullOrder {
  orderId: string
  symbol: string
  action: string
  status: string
  orderType: string
  quantity: number
  filledQuantity: number
  price: number
  avgFillPrice: number
  createTime: string
  updateTime: string
}

export interface WebullTokenStatus {
  token: string
  status: string
  expiry?: string
}

export interface WebullStoredToken {
  token: string
  expiry: string
  refreshToken?: string
  tokenType?: 'direct' | 'oauth'
}

export interface WebullSignatureHeaders {
  'x-app-key': string
  'x-timestamp': string
  'x-signature': string
  'x-signature-algorithm': string
  'x-signature-version': string
  'x-signature-nonce': string
  'x-version': string
}

export interface WebullPortfolioSummary {
  accounts: WebullAccount[]
  balances: WebullBalance[]
  positions: WebullPosition[]
  totalNetLiquidation: number
  totalUnrealizedPnl: number
}
