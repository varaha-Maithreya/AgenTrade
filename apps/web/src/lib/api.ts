/**
 * AgenTrade Web API Client
 */

const API_BASE = typeof window === 'undefined'
  ? (process.env.API_URL ? `${process.env.API_URL.replace(/\/+$/, '')}/api` : 'http://api:3001/api')
  : '/api'

const SERVER_TRADER_KEY = typeof window === 'undefined'
  ? process.env.TRADER_API_KEY || ''
  : ''

function withServerHeaders(headers?: HeadersInit): HeadersInit {
  const merged = new Headers(headers)
  if (SERVER_TRADER_KEY) {
    merged.set('X-TRADER-KEY', SERVER_TRADER_KEY)
  }
  return merged
}

function normalizeApiPath(url: string) {
  if (!url) return '/'
  if (url.startsWith('/api/')) {
    return url.slice(4)
  }
  if (url === '/api') {
    return '/'
  }
  return url.startsWith('/') ? url : `/${url}`
}

async function readErrorMessage(res: Response) {
  const text = await res.text()
  try {
    const payload = JSON.parse(text) as { message?: string | string[]; error?: string }
    if (Array.isArray(payload.message)) {
      return payload.message.join(', ')
    }
    if (typeof payload.message === 'string') {
      return payload.message
    }
    if (typeof payload.error === 'string') {
      return payload.error
    }
  } catch {
    // Plain-text or empty body.
  }
  return text
}

export const swrFetcher = (url: string) => {
  const fullUrl = `${API_BASE}${normalizeApiPath(url)}`
  return fetch(fullUrl, {
    headers: withServerHeaders(),
    credentials: 'include',
  }).then(async res => {
    if (!res.ok) {
      const errorText = await readErrorMessage(res)
      throw new Error(`HTTP ${res.status}: ${errorText}`)
    }
    return res.json()
  })
}

export async function fetchAPI<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const path = normalizeApiPath(endpoint)
  const fullUrl = `${API_BASE}${path}`
  
  const res = await fetch(fullUrl, {
    ...options,
    credentials: 'include',
    headers: withServerHeaders({
      'Content-Type': 'application/json',
      ...options?.headers,
    }),
  })
  
  if (!res.ok) {
    const errorText = await readErrorMessage(res)
    if (res.status === 401) {
      throw new Error(errorText || 'Login required')
    }
    throw new Error(errorText || `Error ${res.status}: ${res.statusText}`)
  }
  return res.json()
}

export interface AuthUser {
  id: string
  email: string
  displayName: string | null
}

export interface AuthResponse {
  user: AuthUser
}

export function getCurrentUser(): Promise<AuthResponse> {
  return fetchAPI<AuthResponse>('/auth/me')
}

export function loginUser(data: { email: string; password: string }): Promise<AuthResponse> {
  return fetchAPI<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

export function registerUser(data: { email: string; password: string; displayName?: string }): Promise<AuthResponse> {
  return fetchAPI<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

export function logoutUser(): Promise<{ success: boolean }> {
  return fetchAPI<{ success: boolean }>('/auth/logout', {
    method: 'POST',
  })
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
  pe?: number | null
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
  preMarketPrice?: number | null
  afterHoursPrice?: number | null
  isExtendedHours?: boolean
}

export interface ScreenerRow {
  ticker: string
  name: string
  price: number
  change: number
  changePct: number
  volume?: number | null
  marketCap?: number | null
  week52High?: number | null
  week52Low?: number | null
  score?: number | null
  label?: string | null
  extra?: Record<string, string | number | null | undefined>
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

export interface InsiderTransaction {
  id: string
  ticker: string
  companyName: string
  insiderName: string
  insiderTitle: string
  relationship: string
  transactionType: string
  shares: number
  price: number | null
  totalValue: number | null
  transactionDate: string
  filingDate: string
  sharesOwnedAfter: number | null
  isOpenMarket: boolean
  source: string
  fetchedAt: string
}

export interface InsiderSummary {
  ticker: string
  totalBought: number
  totalBuys?: number
  totalSold: number
  totalSells?: number
  netPosition: number
  transactionCount: number
  latestTransactions: InsiderTransaction[]
  sentiment: string
  netSentiment: string
  biggestBuy?: { name: string; amount: number; shares: number; value: number }
  biggestSale?: { name: string; amount: number; shares: number; value: number }
  transactions?: InsiderTransaction[]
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
  signal: string
  entryPoints: {
    aggressive: number
    moderate: number
    conservative: number
    reasoning: string
  }
  exitTargets: {
    t1: number
    t2: number
    t3: number
    stopLoss: number
    trailingStop: number
    reasoning: string
  }
  riskReward: {
    ratio: number
    riskPct: number
    rewardPct: number
    positionSizing: string
  }
  keyLevels: {
    support1: number
    support2: number
    resistance1: number
    resistance2: number
    sma20: number | null
    sma50: number | null
    week52High: number | null
    week52Low: number | null
  }
  confidence: number
  method: string
  warnings: string[]
  generatedAt: string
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
  location?: {
    name?: string | null
    city?: string | null
    country?: string | null
    lat?: number | null
    lon?: number | null
  } | null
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
  holdings: { ticker: string; weight: number; companyName: string; company: { name: string }; quantity: number | null; avgCost: number | null; pnl: number | null; dayChange?: number; currentValue?: number; totalReturn?: number }[]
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

export function getSignals(params: { limit?: number; ticker?: string } = {}): Promise<Signal[]> {
  const q = new URLSearchParams()
  if (params.limit) q.set('limit', String(params.limit))
  if (params.ticker) q.set('ticker', params.ticker)
  return fetchAPI<Signal[] | { signals?: Signal[]; total?: number }>(`/signals?${q}`)
    .then(res => (Array.isArray(res) ? res : res?.signals ?? []))
}

export function getNews(params: { limit?: number; ticker?: string } = {}): Promise<Article[]> {
  const q = new URLSearchParams()
  if (params.limit) q.set('limit', String(params.limit))
  if (params.ticker) q.set('ticker', params.ticker)
  return fetchAPI<Article[] | { articles?: Article[]; total?: number }>(`/news?${q}`)
    .then(res => (Array.isArray(res) ? res : res?.articles ?? []))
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

export function getAnalysis(ticker: string, days = 365, range?: { start?: string; end?: string }): Promise<AnalysisData> {
  const query = new URLSearchParams()
  query.set('days', String(days))
  if (range?.start) query.set('start', range.start)
  if (range?.end) query.set('end', range.end)
  return fetchAPI<AnalysisData>(`/analysis/${ticker.toUpperCase()}?${query.toString()}`)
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

export interface PortfolioImpactBreakdown {
  ticker: string
  name: string
  weight: number
  score: number
  dayChange: number
  label: string
}

export interface PortfolioImpact {
  totalValue: number
  dayChange: number
  dayChangePct: number
  netScore: number
  label: string
  breakdown: PortfolioImpactBreakdown[]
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

export function calculatePositionSize(params: { ticker: string; entryPrice: number; stopLoss: number; portfolioValue: number }): Promise<PositionSizeResult> {
  return fetchAPI<PositionSizeResult>('/risk/position-size', {
    method: 'POST',
    body: JSON.stringify({
      ticker: params.ticker,
      entryPrice: params.entryPrice,
      stopLoss: params.stopLoss,
      portfolioValue: params.portfolioValue,
    }),
  })
}

// ── Quant Models ──

export interface GarchResult {
  ticker: string
  omega?: number
  alpha?: number
  beta?: number
  currentVol?: number
  annualizedVol: number
  longRunVol: number
  regime: string
  forecastNextDay: number
  volatilityRegime?: string
  conditionalVolatility?: number[]
  forecast5d?: number
  forecast20d?: number
  history?: Array<{ date: string; annualizedVol: number }>
  lastUpdated?: string
  parameters?: { omega: number; alpha: number; beta: number }
  computationRange?: { startDate: string; endDate: string }
}

export interface KalmanResult {
  ticker: string
  filteredPrice: number
  lastPrice: number
  trend: string
  velocity: number
  signalToNoise: number
  latestPrice?: number
  uncertainty?: number
  confidence?: number
  history?: Array<{ date: string; actual: number; filtered: number }>
  lastUpdated?: string
  parameters?: { q: number; r: number }
  computationRange?: { startDate: string; endDate: string }
}

export interface MonteCarloConfidenceBand {
  day: number
  p5: number
  p10: number
  p25: number
  p50: number
  p75: number
  p90: number
  p95: number
}

export interface MonteCarloStockResult {
  ticker: string
  currentPrice: number
  mu: number
  sigma: number
  days: number
  numSimulations: number
  endPricePercentiles: {
    p5: number
    p10: number
    p25: number
    p50: number
    p75: number
    p90: number
    p95: number
  }
  expectedEndPrice: number
  confidenceBands: MonteCarloConfidenceBand[]
  paths?: number[][]
}

export interface RegressionForecastPoint {
  day: number
  date: string
  price: number
  upper95: number
  lower95: number
}

export interface RegressionForecastResult {
  ticker: string
  lookbackDays: number
  forecastDays: number
  confidenceLevel?: number
  slope: number
  intercept: number
  rSquared: number
  stdError: number
  currentPrice: number
  forecast: RegressionForecastPoint[]
  dailyDriftPct: number
  annualizedPct: number
  trendDirection: 'up' | 'down' | 'flat'
  rSquaredLabel: string
}

export interface TimesFMForecastPoint {
  step: number
  price: number
}

export interface TimesFMForecastResult {
  ticker?: string
  model?: string
  horizon?: number
  current_price?: number
  currentPrice?: number
  lastPrice?: number
  forecast?: TimesFMForecastPoint[]
  warning?: string
  isFallback?: boolean
  metrics?: {
    institutional_confidence?: number
  }
}

export interface QuantBacktestTrade {
  entryDate: string
  exitDate: string | null
  entryPrice: number
  exitPrice: number | null
  shares: number
  pnl: number
  pnlPct: number
  holdDays: number
  status: 'open' | 'closed'
  exitReason?: 'signal' | 'stop' | 'end'
}

export interface EquityPoint {
  date: string
  equity: number
}

export interface PeriodMetrics {
  totalReturn: number
  cagr: number
  sharpeRatio: number
  maxDrawdown: number
  volatility: number
}

export interface QuantBenchmark extends PeriodMetrics {
  ticker: string
  label: string
  equityCurve: EquityPoint[]
}

export type QuantBacktestStrategy = 'signal_follow' | 'ma_cross' | 'rsi_reversion' | 'buy_and_hold'

export interface QuantBacktestResult {
  id?: string
  strategy: string
  ticker: string
  startDate: string
  endDate: string
  initialCapital: number
  finalCapital: number
  totalReturn: number
  cagr: number
  sharpeRatio: number | null
  maxDrawdown: number
  winRate: number
  profitFactor: number | null
  totalTrades: number
  winningTrades: number
  losingTrades: number
  avgHoldDays: number | null
  trades?: QuantBacktestTrade[]
  runAt?: string
  // Present on fresh runs, not on stored results
  volatility?: number
  exposurePct?: number
  equityCurve?: EquityPoint[]
  benchmarks?: QuantBenchmark[]
  periods?: { splitDate: string; inSample: PeriodMetrics; outOfSample: PeriodMetrics } | null
  assumptions?: { slippage: number; spread: number; commission: number; allocation: number; stopLossPct: number | null; fills: string }
  warnings?: string[]
}

export interface OptionChainLeg {
  strike: number
  moneyness: number
  call: {
    price: number
    delta: number
    gamma: number
    theta: number
    vega: number
    rho: number
    intrinsicValue: number
    timeValue: number
  }
  put: {
    price: number
    delta: number
    gamma: number
    theta: number
    vega: number
    rho: number
    intrinsicValue: number
    timeValue: number
  }
}

export interface OptionChainResult {
  spot: number
  volatility: number
  riskFreeRate: number
  chains: Array<{
    daysToExpiry: number
    yearsToExpiry: number
    legs: OptionChainLeg[]
  }>
}

export async function getGarch(ticker: string): Promise<GarchResult> {
  const payload = await fetchAPI<any>(`/quant/garch?ticker=${ticker.toUpperCase()}`)
  return {
    ...payload,
    annualizedVol: Number(payload.annualizedVol ?? 0),
    longRunVol: Number(payload.longRunVol ?? 0),
    regime: payload.regime ?? payload.volatilityRegime ?? 'NORMAL',
    forecastNextDay: Number(payload.forecastNextDay ?? 0),
  }
}

export async function getGarchCompute(ticker: string, options?: {
  dateRange?: '1D' | '5D' | '1M' | '3M' | '6M' | '1Y' | 'ALL'
  lookbackDays?: number
  omega?: number
  alpha?: number
  beta?: number
}): Promise<GarchResult> {
  const payload = await fetchAPI<any>('/quant/garch/compute', {
    method: 'POST',
    body: JSON.stringify({
      ticker: ticker.toUpperCase(),
      dateRange: options?.dateRange ?? '3M',
      lookbackDays: options?.lookbackDays,
      omega: options?.omega,
      alpha: options?.alpha,
      beta: options?.beta,
    }),
  })

  return {
    ...payload,
    currentVol: Number(payload.currentVol ?? 0),
    annualizedVol: Number(payload.annualizedVol ?? 0),
    longRunVol: Number(payload.longRunVol ?? 0),
    regime: payload.regime ?? payload.volatilityRegime ?? 'NORMAL',
    forecastNextDay: Number(payload.forecastNextDay ?? 0),
  }
}

export async function getKalman(ticker: string): Promise<KalmanResult> {
  const payload = await fetchAPI<any>(`/quant/kalman?ticker=${ticker.toUpperCase()}`)
  return {
    ...payload,
    lastPrice: Number(payload.lastPrice ?? payload.latestPrice ?? 0),
    signalToNoise: Number(payload.signalToNoise ?? 0),
  }
}

export async function getKalmanCompute(ticker: string, options?: {
  dateRange?: '1D' | '5D' | '1M' | '3M' | '6M' | '1Y' | 'ALL'
  processNoise?: number
  measurementNoise?: number
}): Promise<KalmanResult> {
  const body: Record<string, any> = {
    ticker: ticker.toUpperCase(),
    dateRange: options?.dateRange || '1M',
  }
  
  if (options?.processNoise !== undefined) {
    body.processNoise = options.processNoise
  }
  if (options?.measurementNoise !== undefined) {
    body.measurementNoise = options.measurementNoise
  }

  const payload = await fetchAPI<any>('/quant/kalman/compute', {
    method: 'POST',
    body: JSON.stringify(body),
  })

  return {
    ...payload,
    lastPrice: Number(payload.lastPrice ?? payload.latestPrice ?? 0),
    signalToNoise: Number(payload.signalToNoise ?? 0),
  }
}

export function getMonteCarloStock(params: {
  ticker: string
  days: number
  numSimulations?: number
  currentPrice?: number
}): Promise<MonteCarloStockResult> {
  return fetchAPI<MonteCarloStockResult>('/quant/montecarlo/stock', {
    method: 'POST',
    body: JSON.stringify({
      ticker: params.ticker.toUpperCase(),
      days: params.days,
      numSimulations: params.numSimulations,
      currentPrice: params.currentPrice,
    }),
  })
}

export function getRegressionForecast(params: {
  ticker: string
  lookbackDays?: number
  forecastDays?: number
  confidenceLevel?: number
}): Promise<RegressionForecastResult> {
  return fetchAPI<RegressionForecastResult>('/quant/regression/forecast', {
    method: 'POST',
    body: JSON.stringify({
      ticker: params.ticker.toUpperCase(),
      lookbackDays: params.lookbackDays,
      forecastDays: params.forecastDays,
      confidenceLevel: params.confidenceLevel,
    }),
  })
}

export function getTimesFMForecast(ticker: string, horizon = 32): Promise<TimesFMForecastResult> {
  return fetchAPI<TimesFMForecastResult>(`/quant/timesfm/forecast?ticker=${ticker.toUpperCase()}&horizon=${horizon}`)
    .then((payload) => ({
      ...payload,
      currentPrice: Number(payload.currentPrice ?? payload.current_price ?? payload.lastPrice ?? payload.forecast?.[0]?.price ?? 0),
      isFallback: Boolean(payload.warning) || String(payload.model ?? '').includes('fallback'),
    }))
}

export function runQuantBacktest(params: {
  ticker: string
  startDate: string
  endDate: string
  strategy: QuantBacktestStrategy
  initialCapital: number
  slippage?: number
  spread?: number
  commission?: number
  allocation?: number
  stopLossPct?: number
  benchmarkTicker?: string
}): Promise<QuantBacktestResult> {
  return fetchAPI<QuantBacktestResult>('/quant/backtest', {
    method: 'POST',
    body: JSON.stringify({
      ...params,
      ticker: params.ticker.toUpperCase(),
    }),
  })
}

export interface HistoryDownloadResult {
  ticker: string
  stored: number
  source: string | null
  from: string | null
  to: string | null
  errors: string[]
}

/** Download and store `years` of daily price history for a ticker. */
export function downloadPriceHistory(ticker: string, years = 10): Promise<HistoryDownloadResult> {
  return fetchAPI<HistoryDownloadResult>('/prices/history/download', {
    method: 'POST',
    body: JSON.stringify({ ticker: ticker.toUpperCase(), years }),
  })
}

/** URL that downloads stored daily history as a CSV file. */
export function priceHistoryCsvUrl(ticker: string, from?: string, to?: string): string {
  const q = new URLSearchParams({ ticker: ticker.toUpperCase() })
  if (from) q.set('from', from)
  if (to) q.set('to', to)
  return `${API_BASE}/prices/history/export?${q.toString()}`
}

export interface SignalAccuracySummary {
  totalSignals: number
  accuracy7d: number
  accuracy30d: number
  avgReturn7d: number
  avgReturn30d: number
  byLabel: Record<string, {
    count: number
    accuracy7d: number
    accuracy30d: number
    avgReturn7d: number
    avgReturn30d: number
  }>
}

export function getSignalAccuracy(): Promise<SignalAccuracySummary> {
  return fetchAPI<SignalAccuracySummary>('/quant/signals/accuracy')
}

export function evaluateSignals(): Promise<any> {
  return fetchAPI<any>('/quant/signals/evaluate', { method: 'POST' })
}

export function getQuantBacktestResults(params: {
  ticker?: string
  strategy?: string
  limit?: number
} = {}): Promise<QuantBacktestResult[]> {
  const q = new URLSearchParams()
  if (params.ticker) q.set('ticker', params.ticker.toUpperCase())
  if (params.strategy) q.set('strategy', params.strategy)
  if (params.limit) q.set('limit', String(params.limit))
  const suffix = q.toString()
  return fetchAPI<QuantBacktestResult[]>(`/quant/backtest/results${suffix ? `?${suffix}` : ''}`)
}

export function getOptionChain(params: {
  spot: number
  volatility: number
  daysToExpiry: number[]
  strikes: number[]
  riskFreeRate?: number
}): Promise<OptionChainResult> {
  return fetchAPI<OptionChainResult>('/quant/options/chain', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

// ── Sector ──

export interface SectorDetail {
  sector: {
    id?: string
    name?: string
    sectorName?: string
    slug: string
    description?: string | null
    avgScore?: number
    realtimeChange?: number | null
    direction?: string
  }
  companies: Array<{
    ticker: string
    name?: string
    companyName?: string
    score?: number
    label?: string
    signalSummary?: string
    price?: number | null
    changePct?: number | null
    finalScore?: number
    finalLabel?: string
  }>
  tickers?: (StockQuote & { companyName?: string })[]
  signals?: Signal[]
  relatedMacro?: any[]
}

export function getSectorOverview(
  slug: string,
  options: { limit?: number } = {},
): Promise<SectorDetail> {
  const query = new URLSearchParams()
  if (typeof options.limit === 'number') {
    query.set('limit', String(options.limit))
  }
  const suffix = query.toString()
  return fetchAPI<SectorDetail>(`/overview/sector/${slug}${suffix ? `?${suffix}` : ''}`)
}

// ── Prices ──

export function getPricesChart(ticker: string, days = 30): Promise<{ ticker: string; currentPrice: number; previousClose: number; data: Array<{ date: string; price: number }> }> {
  return fetchAPI(`/prices/chart?ticker=${encodeURIComponent(ticker)}&days=${days}`)
}

export interface FmpIntradayBar {
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface ExtendedHoursBar {
  time: number   // Unix UTC seconds
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface ExtendedHoursBars {
  preMarket: ExtendedHoursBar[]
  postMarket: ExtendedHoursBar[]
  marketState: string | null
}

export async function getExtendedHoursBars(ticker: string): Promise<ExtendedHoursBars> {
  const data = await fetchAPI<ExtendedHoursBars>(`/prices/extended-hours?ticker=${encodeURIComponent(ticker.toUpperCase())}`)
  return data ?? { preMarket: [], postMarket: [], marketState: null }
}

export async function getFmpRealtimeChart(symbol: string, interval: '1min' | '5min' | '15min' | '30min' | '1hour' | '4hour' = '1min', limit = 390): Promise<FmpIntradayBar[]> {
  const payload = await fetchAPI<FmpIntradayBar[]>(`/fmp/chart/realtime?symbol=${encodeURIComponent(symbol.toUpperCase())}&interval=${interval}&limit=${limit}`)
  return [...(payload ?? [])]
    .sort((left, right) => new Date(left.date).getTime() - new Date(right.date).getTime())
    .slice(-limit)
}

export function getFmpProxy(endpoint: string, query: Record<string, string | number | boolean> = {}): Promise<any> {
  const q = new URLSearchParams()
  q.set('endpoint', endpoint)
  Object.entries(query).forEach(([key, value]) => q.set(key, String(value)))
  return fetchAPI(`/fmp/proxy?${q.toString()}`)
}

// ── Macro ──

export function getMacroAnalyses(limit = 20): Promise<MacroAnalysis[]> {
  return fetchAPI<MacroAnalysis[]>(`/macro/analyses?limit=${limit}`)
}

export function getMacroGraphData(title: string): Promise<{ nodes: any[], links: any[] }> {
  return fetchAPI<{ nodes: any[], links: any[] }>(`/macro/graph?title=${encodeURIComponent(title)}`)
}

export function getMacroNodes(hours = 24): Promise<MacroAnalysis[]> {
  return fetchAPI<MacroAnalysis[]>(`/macro/nodes?hours=${hours}`)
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

// ── FMP Direct Endpoints ──

export function getFmpStockNews(symbol: string, limit = 20): Promise<any[]> {
  return fetchAPI(`/fmp/stock-news?symbol=${encodeURIComponent(symbol)}&limit=${limit}`)
}

export function getFmpProfile(symbol: string): Promise<any[]> {
  return fetchAPI(`/fmp/profile?symbol=${encodeURIComponent(symbol)}`)
}

export function getFmpPeers(symbol: string): Promise<any[]> {
  return fetchAPI(`/fmp/peers?symbol=${encodeURIComponent(symbol)}`)
}

export function getFmpOptionsChain(symbol: string): Promise<any[]> {
  return fetchAPI(`/fmp/options-chain?symbol=${encodeURIComponent(symbol)}`)
}

export function getFmpKeyMetrics(symbol: string): Promise<any[]> {
  return fetchAPI(`/fmp/key-metrics?symbol=${encodeURIComponent(symbol)}`)
}

export function getFmpAnalystEstimates(symbol: string): Promise<any[]> {
  return fetchAPI(`/fmp/analyst-estimates?symbol=${encodeURIComponent(symbol)}`)
}

export function getFmpUpgradesDowngrades(symbol: string): Promise<any> {
  return fetchAPI(`/fmp/upgrades-downgrades?symbol=${encodeURIComponent(symbol)}`)
}

export function getFmpFinancialGrowth(symbol: string): Promise<any[]> {
  return fetchAPI(`/fmp/financial-growth?symbol=${encodeURIComponent(symbol)}`)
}

export function getFmpSectorPerformance(): Promise<any[]> {
  return fetchAPI('/fmp/sector-performance')
}

// ── Screener ──

export async function getScreenerGainers(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/gainers?limit=${Math.min(limit, 100)}`)
}

export async function getScreenerLosers(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/losers?limit=${Math.min(limit, 100)}`)
}

export async function getScreener52wHighs(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/52w-highs?limit=${Math.min(limit, 100)}`)
}

export async function getScreener52wLows(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/52w-lows?limit=${Math.min(limit, 100)}`)
}

export async function getScreenerEarnings(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/earnings?limit=${Math.min(limit, 100)}`)
}

export async function getScreenerAnalystPicks(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/analyst-picks?limit=${Math.min(limit, 100)}`)
}

export async function getScreenerHighIV(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/high-iv?limit=${Math.min(limit, 100)}`)
}

export async function getScreenerOptionsVolume(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/options-volume?limit=${Math.min(limit, 100)}`)
}

export async function getScreenerHighDividend(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/dividend?limit=${Math.min(limit, 100)}`)
}

export async function getScreenerHighVolume(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/volume?limit=${Math.min(limit, 100)}`)
}

export async function getScreenerPreMarket(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/premarket?limit=${Math.min(limit, 100)}`)
}

export async function getScreenerAfterHours(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/afterhours?limit=${Math.min(limit, 100)}`)
}

export async function getScreenerPreMarketVolume(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/premarket-volume?limit=${Math.min(limit, 100)}`)
}

export async function getScreenerAfterHoursVolume(limit = 10): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/afterhours-volume?limit=${Math.min(limit, 100)}`)
}

export async function getScreenerHighestVolatility(
  limit = 10,
  universe: 'combined' | 'most-active' | 'gainers-losers' = 'combined'
): Promise<ScreenerRow[]> {
  return fetchAPI(`/screener/highest-volatility?limit=${Math.min(limit, 100)}&universe=${universe}`)
}

// ── Python Execution ──

export interface PythonExecResult {
  success: boolean
  output: string
  error: string | null
  result: any
  plots: string[]
}

export interface PythonTemplate {
  id: string
  name: string
  description: string
  code: string
}

export function executePython(code: string, context: Record<string, any>): Promise<PythonExecResult> {
  return fetchAPI<PythonExecResult>('/quant/python/execute', {
    method: 'POST',
    body: JSON.stringify({ code, context }),
  })
}

export function getPythonTemplates(): Promise<PythonTemplate[]> {
  return fetchAPI<{ templates: PythonTemplate[] } | PythonTemplate[]>('/quant/python/templates', { method: 'POST' })
    .then((res) => {
      if (Array.isArray(res)) return res
      const wrapped = res as { templates?: PythonTemplate[] }
      return Array.isArray(wrapped.templates) ? wrapped.templates : []
    })
}

// ── Portfolio buckets ────────────────────────────────────────────────────────

export type BucketRole = 'core' | 'growth' | 'thematic' | 'speculative' | 'cash'

export interface Bucket {
  id: string
  name: string
  role: BucketRole
  targetPct: number
  maxSinglePct?: number
  description?: string
  tickers: { ticker: string; weight: number }[]
}

export interface BucketTemplate {
  id: string
  name: string
  summary: string
  buckets: Bucket[]
}

export interface BucketPlan {
  id: string
  name: string
  buckets: Bucket[]
  cash: number
  updatedAt: string
}

export interface BucketPlanAnalysis {
  plan: BucketPlan
  totalValue: number
  buckets: {
    id: string
    name: string
    role: BucketRole
    targetPct: number
    actualPct: number
    value: number
    targetValue: number
    gap: number
    holdings: { ticker: string; value: number; pctOfPlan: number }[]
  }[]
  unassigned: { ticker: string; value: number; pctOfPlan: number }[]
  newMoney: { amount: number; allocations: { bucketId: string; bucketName: string; amount: number; suggestedTicker: string | null }[] } | null
  warnings: string[]
}

export interface BucketBacktest {
  planId: string
  years: number
  rebalance: string
  weights: Record<string, number>
  plan: PeriodMetrics & { equityCurve: EquityPoint[] }
  spy: PeriodMetrics & { equityCurve: EquityPoint[] }
  warnings: string[]
}

export function getBucketTemplates(): Promise<BucketTemplate[]> {
  return fetchAPI<BucketTemplate[]>('/buckets/templates')
}

export function getBucketPlans(): Promise<BucketPlan[]> {
  return fetchAPI<BucketPlan[]>('/buckets')
}

export function saveBucketPlan(plan: { name: string; buckets: Bucket[]; cash?: number }): Promise<BucketPlan> {
  return fetchAPI<BucketPlan>('/buckets', { method: 'POST', body: JSON.stringify(plan) })
}

export function deleteBucketPlan(id: string): Promise<{ deleted: string }> {
  return fetchAPI(`/buckets/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function analyzeBucketPlan(id: string, newMoney?: number): Promise<BucketPlanAnalysis> {
  const q = newMoney && newMoney > 0 ? `?newMoney=${encodeURIComponent(String(newMoney))}` : ''
  return fetchAPI<BucketPlanAnalysis>(`/buckets/${encodeURIComponent(id)}/analysis${q}`)
}

export function backtestBucketPlan(id: string, opts: { years?: number; rebalance?: string; initialCapital?: number }): Promise<BucketBacktest> {
  return fetchAPI<BucketBacktest>(`/buckets/${encodeURIComponent(id)}/backtest`, { method: 'POST', body: JSON.stringify(opts) })
}

// ── Paper trading ────────────────────────────────────────────────────────────

export interface PaperPosition {
  ticker: string
  shares: number
  avgPrice: number
  stopPrice: number
  openedAt: string
}

export interface PaperOrder {
  at: string
  side: 'BUY' | 'SELL'
  ticker: string
  shares: number
  price: number
  reason: string
  status: 'filled' | 'rejected'
  notes: string[]
  realizedPnl?: number
}

export interface TradingStatus {
  mode: 'paper'
  loopEnabled: boolean
  tickers: string[]
  limits: Record<string, number>
  equityAtCost: number
  account: {
    cash: number
    startingCash: number
    positions: Record<string, PaperPosition>
    dayStartEquity: number
    peakEquity: number
    tradesToday: number
    killSwitch: boolean
    haltedReason: string | null
    createdAt: string
    orders: PaperOrder[]
    equityHistory: { date: string; equity: number }[]
  }
  lastRun: {
    at: string
    equity: number
    stopsHit: string[]
    evaluations: { ticker: string; decision: string; reasons: string[] }[]
    orders: { side: string; ticker: string; shares: number; status: string; notes: string[] }[]
    skipped?: string
  } | null
}

export function getTradingStatus(): Promise<TradingStatus> {
  return fetchAPI<TradingStatus>('/trading/status')
}

export function setKillSwitch(on: boolean): Promise<{ killSwitch: boolean }> {
  return fetchAPI('/trading/kill-switch', { method: 'POST', body: JSON.stringify({ on }) })
}

export function runTradingLoopNow(): Promise<TradingStatus['lastRun']> {
  return fetchAPI('/trading/run', { method: 'POST' })
}

export function resetPaperAccount(startingCash?: number): Promise<unknown> {
  return fetchAPI('/trading/reset', { method: 'POST', body: JSON.stringify({ startingCash }) })
}

// ── Research: signal lab, pre-trade gate, growth candidates ──────────────────

export type CueVerdict = 'promoted' | 'rejected' | 'insufficient_data'

export interface CueSplitStats {
  observations: number
  effectiveObservations: number
  ic: number
  tStat: number
  topMinusBottomPct: number
  topHitRatePct: number
}

export interface CueResult {
  key: string
  label: string
  family: 'sentiment' | 'hidden' | 'price'
  description: string
  verdict: CueVerdict
  direction: 1 | -1 | 0
  bestHorizon: number | null
  weight: number
  horizons: { horizon: number; inSample: CueSplitStats | null; outOfSample: CueSplitStats | null; verdict: CueVerdict; reason: string }[]
  coverage: { tickers: number; observations: number }
}

export interface LabReport {
  generatedAt: string
  tickers: string[]
  benchmark: string | null
  splitDate: string | null
  cues: CueResult[]
  tests: number
  expectedFalsePasses: number
  promoted: string[]
  notes: string[]
}

export interface GateMetrics { totalReturn: number; cagr: number; sharpeRatio: number; maxDrawdown: number; volatility: number }

export interface GateResult {
  ticker: string
  pass: boolean
  reasons: string[]
  years: number
  trades: number
  rule: GateMetrics | null
  buyAndHold: GateMetrics | null
  heldOut: { splitDate: string; rule: GateMetrics; buyAndHold: GateMetrics | null } | null
}

export interface CueScore {
  ticker: string
  asOf: string | null
  score: number | null
  stance: 'positive' | 'negative' | 'neutral' | 'no_proven_cues'
  readings: { key: string; label: string; value: number | null; z: number | null; verdict: CueVerdict; contribution: number }[]
}

export interface GrowthCandidate {
  ticker: string
  gate: GateResult
  cues: CueScore | null
  momentum12_1Pct: number | null
  return1yPct: number | null
  volatilityPct: number | null
  eligible: boolean
  rankScore: number
  notes: string[]
}

export function getSignalLabReport(): Promise<{ report: LabReport | null }> {
  return fetchAPI('/research/lab')
}

export function runSignalLab(tickers: string[], years = 10, benchmark = 'SPY'): Promise<LabReport> {
  return fetchAPI('/research/lab/run', { method: 'POST', body: JSON.stringify({ tickers, years, benchmark }) })
}

export function getGrowthCandidates(tickers: string[]): Promise<{ candidates: GrowthCandidate[]; labRunAt: string | null; promotedCues: string[]; notes: string[] }> {
  return fetchAPI('/research/candidates', { method: 'POST', body: JSON.stringify({ tickers }) })
}

export function getPreTradeGate(ticker: string): Promise<GateResult> {
  return fetchAPI(`/research/gate/${encodeURIComponent(ticker.toUpperCase())}`)
}

export function downloadPriceHistoryMany(tickers: string[], years = 10): Promise<{ results: HistoryDownloadResult[]; ok: number; failed: string[] }> {
  return fetchAPI('/prices/history/download-many', { method: 'POST', body: JSON.stringify({ tickers, years }) })
}
