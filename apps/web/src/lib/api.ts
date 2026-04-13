/**
 * AgenTrade Web API Client
 */

// In browser, use relative paths (they resolve to current origin). In SSR, use Docker internal URL.
// The proxy in next.config.js rewrites /api/* to http://api:3001/api/*
const API_BASE = typeof window === 'undefined' 
  ? (process.env.API_URL ? `${process.env.API_URL.replace(/\/+$/, '')}/api` : 'http://api:3001/api')  // In SSR, use internal Docker URL
  : '/api'  // In browser, use /api prefix — Next.js rewrites /api/* → NestJS backend

// This key must match TRADER_API_KEY in apps/api/.env
const TRADER_KEY = process.env.NEXT_PUBLIC_TRADER_KEY || 'your_secure_trader_key_here'

export const swrFetcher = (url: string) => {
  const fullUrl = `${API_BASE}${url}`
  return fetch(fullUrl, {
    headers: { 'X-TRADER-KEY': TRADER_KEY }
  }).then(async res => {
    if (!res.ok) {
      const errorText = await res.text()
      throw new Error(`HTTP ${res.status}: ${errorText}`)
    }
    return res.json()
  })
}

async function fetchAPI<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`
  const fullUrl = `${API_BASE}${path}`
  
  const res = await fetch(fullUrl, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-TRADER-KEY': TRADER_KEY,
      ...options?.headers,
    },
  })
  
  if (!res.ok) {
    const errorText = await res.text()
    if (res.status === 401) {
      throw new Error('Institutional Access Denied: Invalid X-TRADER-KEY')
    }
    throw new Error(errorText || `Error ${res.status}: ${res.statusText}`)
  }
  return res.json()
}

// ── Types ──

export interface Article {
  id: string
  title: string
  summary: string
  url: string
  sourceName: string
  publishedAt: string
  sentimentScore?: number
  sentimentLabel?: string
  sentimentConf?: number
  eventType?: string
  eventSeverity?: string
  velocityScore?: number
  tickers?: string[] | { ticker: string }[]
}

export interface SectorHeat {
  sectorName: string
  name: string
  slug: string
  description: string
  avgScore: number
  score?: number
  articleCount: number
  signalCount?: number
  direction: string
  realtimeChange?: number | null
  topTicker?: string | null
  topScore?: number | null
}

export interface Signal {
  id: string
  ticker: string
  score: number
  sentiment: number
  relevance: number
  sourceTrust: number
  velocity: number
  novelty: number
  isInstitutional: boolean
  label: string
  headline: string
  summary: string
  generatedAt: string
  article?: {
    eventType?: string
    sourceName?: string
    url?: string
  }
}

export interface Alert {
  id: string
  ticker: string
  headline: string
  score: number
  generatedAt: string
  isRead: boolean
}

export interface OverviewData {
  globalSentimentScore: number
  globalSentiment?: number
  globalLabel: string
  globalDirection?: string
  articlesToday: number
  macroEventsToday: number
  macroEvents?: Article[] // List of actual macro events
  newSuggestions: number
  sectorHeatmap: SectorHeat[]
  recentAlerts: Alert[]
  lastUpdated: string
}

export interface PricePoint {
  date: string
  price: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface StockQuote {
  ticker: string
  price: number
  change: number
  changePct: number
  changePercent: number
  open: number
  high: number
  low: number
  prevClose: number
  volume: number | null
}

export interface MultiFactorEntry {
  ticker: string
  companyName: string
  finalScore: number
  label: string
  technicalScore: number
  fundamentalScore: number
  sentimentScore: number
  confidence: number
  computedAt: string
}

export interface MultiFactorScore {
  ticker: string
  finalScore: number
  label: string
  technicalScore: number
  fundamentalScore: number
  sentimentScore: number
  newsScore: number
  volumeScore: number
  candleScore: number
  valuationScore: number
  confidence: number
  conflicts: string[]
  computedAt: string
}

export interface FundamentalData {
  ticker: string
  companyName: string
  sector: string
  industry: string
  marketCap: number | null
  peRatio: number | null
  forwardPe: number | null
  forwardPE?: number | null
  eps: number | null
  epsGrowth: number | null
  dividendYield: number | null
  revenueGrowthYoy: number | null
  revenueGrowth?: number | null
  profitMargin: number | null
  profitMarginPct?: number | null
  roe: number | null
  beta: number | null
  valuationScore: number
  growthScore: number
  healthScore: number
  lastUpdated: string
}

export interface InsiderSummary {
  ticker: string
  totalBought: number
  totalBuys?: number
  totalSold: number
  totalSells?: number
  netPosition: number
  transactionCount: number
  latestTransactions: any[]
  sentiment: string
  netSentiment: string
  biggestBuy?: { name: string; amount: number; shares: number; value: number }
  biggestSale?: { name: string; amount: number; shares: number; value: number }
  transactions?: any[]
}

export interface TechnicalAnalysis {
  ticker: string
  technicalScore: number
  technicalLabel: string
  rsi: number
  rsi14: number
  macd: number
  macdLine: number
  macdSignal: number
  macdHist: number
  macdHistogram: number
  sma20: number
  sma50: number
  sma200: number
  upperBand: number
  bollingerUpper: number
  lowerBand: number
  bollingerLower: number
  bollingerMiddle: number
  adx: number
  trendLabel: string
  momentumLabel: string
  volatilityLabel: string
  volumeRatio: number
  atr: number
  signalLabel: string
  prediction: string
  candlePattern: string
  date: string
}

export interface EntryExitData {
  ticker: string
  currentPrice: number
  entryPrice: number
  stopLoss: number
  takeProfit: number
  riskRewardRatio: number
  confidence: number
  verdict: string
  entryPoints: {
    aggressive: number
    moderate: number
    conservative: number
  }
  exitTargets: {
    t1: number
    t2: number
    t3: number
  }
  trailingStop: number
  riskReward: number
  keyLevels: {
    support1: number
    support2: number
    resistance1: number
    resistance2: number
  }
  warnings: string[]
}

export interface AnalysisData {
  ticker: string
  companyName: string
  quote: StockQuote
  history: PricePoint[]
  signals: Signal[]
  technical: TechnicalAnalysis
  fundamental: FundamentalData
  multiFactorScore: MultiFactorScore
  priceHistory: PricePoint[]
  insiderActivity: InsiderSummary
  entryExit: EntryExitData
}

export interface MacroAnalysis {
  id: string
  title: string
  eventTitle?: string
  summary: string
  headline?: string
  eventType: string
  eventSeverity: string
  severity: string
  publishedAt: string
  analyzedAt: string
  causalSteps: any[]
  sectorImpacts: any[]
  portfolioExposure: any
  watchlistTickers: string[]
  keyRisks: string[]
  url: string
}

export interface RiskMetrics {
  riskScore: number
  riskLevel: string
  metrics: {
    annualizedVolatility: number
    dailyVolatility: number
    sharpe: number
    sortino: number
    var95: number
    var99: number
    cvar95: number
    maxDrawdown: number
  }
  concentration: {
    top3Weight: number
    hhi: number
  }
  sectorExposure: { sector: string; weight: number }[]
  correlationRisk: {
    avgPairwiseCorrelation: number
    diversificationLevel: string
  }
  stressTests: { name: string; impact: number; estimatedLoss: number; recoveryDays: number; worstHistorical: number }[]
  recommendations: string[]
  holdings: any[]
}

export type RiskDashboard = RiskMetrics

export interface CorrelationMatrix {
  tickers: string[]
  matrix: number[][]
}

export interface ChatResponse { 
  response: string
  reply?: string
  toolsUsed: string[]
  toolsCount: number
  model: string
  timestamp: string 
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
  model?: string
  toolsUsed?: string[]
}

export interface ChatStatus {
  available: boolean
  model: string
  stats: {
    gemini: { available: boolean }
    groq: {
      currentRPM: number
      rpmLimit: number
      currentTPM: number
      tpmLimit: number
      dailyTokens: number
      tpdLimit: number
    }
  }
}

export interface ChatSession {
  id: string
  userId: string
  summary?: string
  lastMessageAt: number
}

export interface ChatHistoryResponse {
  userId: string
  sessionId: string
  history: ChatMessage[]
  messageCount: number
}

// ── Market ──

export function getOverview(): Promise<OverviewData> {
  return fetchAPI<OverviewData>('/overview')
}

export function getSignals(params: { limit?: number; ticker?: string }): Promise<Signal[]> {
  const q = new URLSearchParams()
  if (params.limit) q.set('limit', String(params.limit))
  if (params.ticker) q.set('ticker', params.ticker)
  return fetchAPI<{ signals: Signal[]; total: number }>(`/signals?${q}`)
    .then(res => res.signals)
}

export function getNews(params: { limit?: number; ticker?: string } = {}): Promise<Article[]> {
  const q = new URLSearchParams()
  if (params.limit) q.set('limit', String(params.limit))
  if (params.ticker) q.set('ticker', params.ticker)
  return fetchAPI<{ articles: Article[]; total: number }>(`/news?${q}`)
    .then(res => res.articles)
}

export function getTopMultiFactor(): Promise<MultiFactorEntry[]> {
  return fetchAPI<MultiFactorEntry[]>('/multifactor/top')
}

export function getStockQuote(ticker: string): Promise<StockQuote> {
  return fetchAPI<{ ticker: string; currentPrice: number; previousClose: number; data: Array<{ date: string; price: number }> }>(
    `/prices/chart?ticker=${ticker.toUpperCase()}&days=2`
  ).then((res) => {
    const current = res.currentPrice ?? res.data?.at(-1)?.price ?? 0
    const prev = res.previousClose ?? res.data?.at(-2)?.price ?? current
    const change = current - prev
    const changePercent = prev > 0 ? (change / prev) * 100 : 0
    return {
      ticker: ticker.toUpperCase(),
      price: current,
      change,
      changePct: changePercent,
      changePercent,
      open: prev,
      high: current,
      low: current,
      prevClose: prev,
      volume: null,
    }
  })
}

export function getPriceHistory(ticker: string, days = 30): Promise<PricePoint[]> {
  return fetchAPI<{ ticker: string; currentPrice: number; previousClose: number; data: Array<{ date: string; price: number }> }>(
    `/prices/chart?ticker=${ticker.toUpperCase()}&days=${days}`
  ).then((res) =>
    (res.data ?? []).map((p) => ({
      date: p.date,
      price: p.price,
      open: p.price,
      high: p.price,
      low: p.price,
      close: p.price,
      volume: 0,
    }))
  )
}

export function getAnalysis(ticker: string): Promise<AnalysisData> {
  return fetchAPI<AnalysisData>(`/analysis/${ticker.toUpperCase()}`)
}

// ── Search ──

export interface CombinedSearchResult {
  query: string
  localArticles: Article[]
  webResults: WebSearchResult[]
  answer?: string
}

export interface WebSearchResult {
  title: string
  url: string
  snippet: string
  source: string
}

export function searchArticles(query: string): Promise<Article[]> {
  return fetchAPI<Article[]>(`/search?q=${encodeURIComponent(query)}`)
}

export function webSearch(query: string): Promise<WebSearchResult[]> {
  return fetchAPI<WebSearchResult[]>(`/search/web?q=${encodeURIComponent(query)}`)
}

export function combinedSearch(query: string, ticker?: string): Promise<CombinedSearchResult> {
  const q = new URLSearchParams({ q: query })
  if (ticker) q.set('ticker', ticker)
  return fetchAPI<CombinedSearchResult>(`/search/combined?${q}`)
}

// ── Portfolio ──

export function getPortfolio(): Promise<PortfolioHolding[]> {
  return fetchAPI<PortfolioHolding[]>('/portfolio')
}

export function addPortfolioHolding(data: { ticker: string; weight: number }): Promise<void> {
  return fetchAPI('/portfolio', { method: 'POST', body: JSON.stringify(data) })
}

export function removePortfolioHolding(ticker: string): Promise<void> {
  return fetchAPI(`/portfolio/${ticker.toUpperCase()}`, { method: 'DELETE' })
}

export function getPortfolioImpact(): Promise<PortfolioImpact> {
  return fetchAPI<PortfolioImpact>('/portfolio/impact')
}

export interface PortfolioImpact {
  totalValue: number
  dayChange: number
  dayChangePct: number
  netScore: number
  label: string
  breakdown: any[]
  topGainer: string
  topLoser: string
  riskLevel: string
}

export interface PortfolioHolding {
  ticker: string
  weight: number
  quantity: number | null
  avgCost: number | null
  currentPrice?: number
  companyName: string
  company: { name: string }
  currentValue?: number
  totalReturn?: number
  pnl: number | null
  dayChange?: number
}

export interface DataSourceStatus {
  sources: Array<{
    id: string
    name: string
    available: boolean
    priority: number
    capabilities: string[]
  }>
  primaryQuoteSource: string
  primaryBarSource: string
  hasAccountAccess: boolean
}

export interface WebullStatus {
  hasAppKey: boolean
  hasAppSecret: boolean
  hasOAuthClientId: boolean
  environment: string
  runtimeConfigActive?: boolean
}

export interface WebullAccount {
  accountId: string
  accountType: string
  currency: string
  status: string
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

export interface WebullPortfolioSummary {
  accounts: WebullAccount[]
  balances: Array<{
    accountId: string
    netLiquidation: number
    totalCash: number
    buyingPower: number
    unrealizedPnl: number
    realizedPnl: number
    currency: string
  }>
  positions: WebullPosition[]
  totalNetLiquidation: number
  totalUnrealizedPnl: number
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

export function getDataSourceStatus(): Promise<DataSourceStatus> {
  return fetchAPI<DataSourceStatus>('/data-sources/status')
}

export function getWebullStatus(): Promise<WebullStatus> {
  return fetchAPI<WebullStatus>('/webull/status')
}

export function getWebullAccounts(): Promise<WebullAccount[]> {
  return fetchAPI<WebullAccount[]>('/webull/accounts')
}

export function getWebullPortfolio(): Promise<WebullPortfolioSummary> {
  return fetchAPI<WebullPortfolioSummary>('/webull/portfolio')
}

export function getWebullPositions(accountId: string): Promise<WebullPosition[]> {
  return fetchAPI<WebullPosition[]>(`/webull/positions?accountId=${encodeURIComponent(accountId)}`)
}

export function getWebullSnapshot(symbols: string[]): Promise<WebullStockSnapshot[]> {
  return fetchAPI<WebullStockSnapshot[]>(`/webull/snapshot?symbols=${encodeURIComponent(symbols.join(','))}`)
}

export function getWebullBars(symbol: string, timespan = 'd', count = 30): Promise<WebullBar[]> {
  return fetchAPI<WebullBar[]>(`/webull/bars?symbol=${encodeURIComponent(symbol)}&timespan=${encodeURIComponent(timespan)}&count=${count}`)
}

export function createWebullToken(): Promise<{ token: string | null }> {
  return fetchAPI<{ token: string | null }>('/webull/auth/token', { method: 'POST' })
}

export function checkWebullToken(token: string): Promise<{ token: string; status: string; expiry?: string } | null> {
  return fetchAPI<{ token: string; status: string; expiry?: string } | null>(`/webull/auth/token/check?token=${encodeURIComponent(token)}`)
}

export function getWebullOAuthConnectUrl(redirectUri?: string): Promise<{ url: string }> {
  const suffix = redirectUri ? `?redirectUri=${encodeURIComponent(redirectUri)}` : ''
  return fetchAPI<{ url: string }>(`/webull/auth/oauth/connect${suffix}`)
}

export function setWebullRuntimeConfig(cfg: {
  appKey: string
  appSecret: string
  oauthClientId?: string
  oauthClientSecret?: string
  oauthRedirectUri?: string
  environment?: 'prod' | 'uat'
}): Promise<{ success: boolean }> {
  return fetchAPI<{ success: boolean }>('/webull/runtime-config', {
    method: 'POST',
    body: JSON.stringify(cfg),
  })
}

export function clearWebullRuntimeConfig(): Promise<{ success: boolean }> {
  return fetchAPI<{ success: boolean }>('/webull/runtime-config/clear', {
    method: 'POST',
  })
}

export function exchangeWebullOAuthCode(code: string, redirectUri?: string): Promise<{ token: string; expiry: string; refreshToken?: string; tokenType?: 'direct' | 'oauth' } | null> {
  return fetchAPI<{ token: string; expiry: string; refreshToken?: string; tokenType?: 'direct' | 'oauth' } | null>('/webull/auth/oauth/token', {
    method: 'POST',
    body: JSON.stringify({ code, redirectUri }),
  })
}

// ── Risk ──

export function getPortfolioRisk(): Promise<RiskMetrics> {
  return fetchAPI<RiskMetrics>('/quant/risk')
}

export function getCorrelation(tickers: string[]): Promise<CorrelationMatrix> {
  return fetchAPI<CorrelationMatrix>(`/quant/correlation?tickers=${tickers.join(',')}`)
}

export interface PositionSizeResult {
  shares: number
  positionSize: number
  portfolioPercent: number
  riskAmount: number
  kellyFraction?: number
  warnings?: string[]
}

export function calculatePositionSize(params: { ticker: string; entryPrice: number; stopLoss: number; riskAmount?: number; riskPct?: number; portfolioValue?: number }): Promise<PositionSizeResult> {
  const q = new URLSearchParams()
  q.set('ticker', params.ticker)
  q.set('entry', String(params.entryPrice))
  q.set('stop', String(params.stopLoss))
  if (params.riskAmount) q.set('riskAmount', String(params.riskAmount))
  if (params.riskPct) q.set('riskPct', String(params.riskPct))
  if (params.portfolioValue) q.set('portfolioValue', String(params.portfolioValue))
  return fetchAPI<PositionSizeResult>(`/quant/size?${q}`)
}

// ── Quant Models ──

export interface GarchResult {
  ticker: string
  annualizedVol: number
  longRunVol: number
  regime: string
  forecastNextDay: number
}

export interface KalmanResult {
  ticker: string
  filteredPrice: number
  lastPrice: number
  trend: string
  velocity: number
  signalToNoise: number
}

export function getGarch(ticker: string): Promise<GarchResult> {
  return fetchAPI<GarchResult>(`/quant/garch?ticker=${ticker.toUpperCase()}`)
}

export function getKalman(ticker: string): Promise<KalmanResult> {
  return fetchAPI<KalmanResult>(`/quant/kalman?ticker=${ticker.toUpperCase()}`)
}

// ── Sector ──

export interface SectorDetail {
  sector: SectorHeat
  companies: any[]
  tickers: (StockQuote & { companyName: string })[]
  signals: Signal[]
  relatedMacro: any[]
}

export function getSectorOverview(slug: string): Promise<SectorDetail> {
  return fetchAPI<SectorDetail>(`/overview/sector/${slug}`)
}

// ── Prices ──

export function getPricesChart(ticker: string, days = 30): Promise<{ ticker: string; currentPrice: number; previousClose: number; data: Array<{ date: string; price: number }> }> {
  return fetchAPI(`/prices/chart?ticker=${encodeURIComponent(ticker)}&days=${days}`)
}

// ── Macro ──

export function getMacroAnalyses(limit = 20): Promise<MacroAnalysis[]> {
  return fetchAPI<MacroAnalysis[]>(`/macro/analyses?limit=${limit}`)
}

export function triggerMacroAutoDetect(): Promise<{ success: boolean; message: string }> {
  return fetchAPI('/macro/auto-detect', { method: 'POST' })
}

// ── AI & Orchestration ──

export function runOrchestrator(ticker: string): Promise<any> {
  return fetchAPI<any>('/orchestrator/analyze', { method: 'POST', body: JSON.stringify({ ticker }) })
}

export function postChat(message: string, history: ChatMessage[] = [], ticker?: string, sessionId?: string): Promise<ChatResponse & { sessionId: string }> {
  const body = ticker ? { message, ticker, history, sessionId } : { message, history, sessionId }
  const endpoint = ticker ? '/chat/ticker' : '/chat'
  return fetchAPI<ChatResponse & { sessionId: string }>(endpoint, { method: 'POST', body: JSON.stringify(body) })
}

export function getChatSessions(): Promise<{ userId: string; sessions: ChatSession[] }> {
  return fetchAPI<{ userId: string; sessions: ChatSession[] }>('/chat/sessions')
}

export function getChatHistory(sessionId: string): Promise<ChatHistoryResponse> {
  return fetchAPI<ChatHistoryResponse>(`/chat/sessions/${sessionId}`)
}

export function deleteChatSession(sessionId: string): Promise<{ success: boolean; sessionId: string }> {
  return fetchAPI<{ success: boolean; sessionId: string }>(`/chat/sessions/${sessionId}`, { method: 'DELETE' })
}

export function getChatActivity(sessionId: string): Promise<{ sessionId: string; activity: string }> {
  return fetchAPI<{ sessionId: string; activity: string }>(`/chat/sessions/${sessionId}/activity`)
}

export function getChatStatus(): Promise<ChatStatus> {
  return fetchAPI<ChatStatus>('/chat/status')
}
