// Server-side fetches use the internal Docker service URL when available,
// falling back to relative /api (which works in local dev via Next.js rewrites)
const SERVER_API_BASE =
  typeof window === 'undefined'
    ? (process.env.API_URL ?? 'http://localhost:3001') + '/api'
    : '/api'

const API_BASE = '/api'

async function fetchAPI<T>(path: string): Promise<T> {
  const base = typeof window === 'undefined' ? SERVER_API_BASE : API_BASE
  const res = await fetch(`${base}${path}`, { cache: 'no-store' })
  if (!res.ok) throw new Error(`API ${path}: ${res.status}`)
  return res.json()
}

// Client-side fetcher for SWR
export async function swrFetcher<T>(path: string): Promise<T> {
  const res = await fetch(path)
  if (!res.ok) throw new Error(`API ${path}: ${res.status}`)
  return res.json()
}

// ── Overview ──
export function getOverview() {
  return fetchAPI<OverviewData>('/overview')
}
export function getSectorOverview(slug: string) {
  return fetchAPI<SectorDetail>(`/overview/sector/${slug}`)
}

// ── Signals ──
export async function getSignals(params?: { label?: string; ticker?: string; limit?: number }): Promise<Signal[]> {
  const qs = new URLSearchParams()
  if (params?.label) qs.set('label', params.label)
  if (params?.ticker) qs.set('ticker', params.ticker)
  if (params?.limit) qs.set('limit', String(params.limit))
  const q = qs.toString()
  const result = await fetchAPI<Signal[] | { signals: Signal[] }>(`/signals${q ? `?${q}` : ''}`)
  const raw: any[] = Array.isArray(result) ? result : (result as any).signals ?? []
  // Map API field names to frontend Signal interface
  return raw.map(s => ({
    ...s,
    headline: s.article?.title ?? s.headline ?? '',
    sentiment: s.sentimentComponent ?? s.sentiment ?? 0,
    relevance: s.relevanceComponent ?? s.relevance ?? 0,
    sourceTrust: s.sourceTrustComponent ?? s.sourceTrust ?? 0,
    novelty: s.noveltyComponent ?? s.novelty ?? 0,
    velocity: s.velocityComponent ?? s.velocity ?? 0,
  }))
}
export async function getAlerts(): Promise<Alert[]> {
  const result = await fetchAPI<Alert[] | { alerts: Alert[] }>('/signals/alerts')
  return Array.isArray(result) ? result : (result as any).alerts ?? []
}

// ── News ──
export async function getNews(params?: { ticker?: string; macroOnly?: boolean }): Promise<Article[]> {
  const qs = new URLSearchParams()
  if (params?.ticker) qs.set('ticker', params.ticker)
  if (params?.macroOnly) qs.set('macroOnly', 'true')
  const q = qs.toString()
  const result = await fetchAPI<Article[] | { articles: Article[] }>(`/news${q ? `?${q}` : ''}`)
  return Array.isArray(result) ? result : (result as any).articles ?? []
}

// ── Analysis ──
export function getAnalysis(ticker: string) {
  return fetchAPI<AnalysisData>(`/analysis/${ticker}`)
}
export function getTopMultiFactor() {
  return fetchAPI<MultiFactorEntry[]>('/analysis/top/multifactor')
}

// ── Portfolio ──
export function getPortfolio() {
  return fetchAPI<PortfolioHolding[]>('/portfolio')
}
export function getPortfolioImpact() {
  return fetchAPI<PortfolioImpact>('/portfolio/impact')
}

// ── Watchlist ──
export function getWatchlist() {
  return fetchAPI<WatchlistTheme[]>('/watchlist')
}

// ── Screener ──
export interface ScreenerRow {
  ticker:      string
  name:        string
  price:       number
  change:      number
  changePct:   number
  volume?:     number | null
  marketCap?:  number | null
  week52High?: number | null
  week52Low?:  number | null
  score?:      number | null
  label?:      string | null
  extra?:      Record<string, string | number | null | undefined>
}
export function getScreenerGainers()       { return fetchAPI<ScreenerRow[]>('/screener/gainers') }
export function getScreenerLosers()        { return fetchAPI<ScreenerRow[]>('/screener/losers') }
export function getScreenerHighVolume()    { return fetchAPI<ScreenerRow[]>('/screener/volume') }
export function getScreener52wHighs()      { return fetchAPI<ScreenerRow[]>('/screener/52w-highs') }
export function getScreener52wLows()       { return fetchAPI<ScreenerRow[]>('/screener/52w-lows') }
export function getScreenerAnalystPicks()  { return fetchAPI<ScreenerRow[]>('/screener/analyst-picks') }
export function getScreenerDividend()      { return fetchAPI<ScreenerRow[]>('/screener/dividend') }
export function getScreenerEarnings()      { return fetchAPI<ScreenerRow[]>('/screener/earnings') }
export function getScreenerHighIV()        { return fetchAPI<ScreenerRow[]>('/screener/high-iv') }
export function getScreenerOptionsVolume() { return fetchAPI<ScreenerRow[]>('/screener/options-volume') }

// ── Macro ──
export function getMacroAnalyses() {
  return fetchAPI<MacroAnalysis[]>('/macro/analyses')
}

// ── Types ──
export interface OverviewData {
  // actual API fields
  globalSentimentScore: number
  globalDirection: string
  sectorHeatmap: SectorHeat[]
  macroEvents?: Article[]
  macroEventsToday?: number
  articlesToday?: number
  recentAlerts: Alert[]
  topCompanies?: Record<string, CompanySignal[]>
  // legacy aliases (may be present in older responses)
  globalSentiment?: number
  globalLabel?: string
}

export interface SectorHeat {
  slug: string
  sectorName: string
  name?: string
  avgScore: number
  score?: number
  direction: string
  signalCount: number
  articleCount?: number
}

export interface SectorDetail {
  sector: { name: string; slug: string; description: string }
  companies: CompanySignal[]
}

export interface CompanySignal {
  ticker: string
  name: string
  score: number
  label: string
  latestSignal?: Signal
  quote?: StockQuote
}

export interface Signal {
  id: string
  ticker: string
  score: number
  label: string
  headline: string
  sentiment: number
  relevance: number
  sourceTrust: number
  novelty: number
  velocity: number
  generatedAt: string
  company?: { name: string; sector?: { name: string } }
}

export interface Alert {
  id: string
  ticker: string
  score: number
  label: string
  headline: string
  isRead: boolean
  generatedAt: string
}

export interface Article {
  id: string
  title: string
  summary: string
  url: string
  sourceName: string
  sentimentScore?: number | null
  sentimentLabel?: string | null
  sentiment?: number
  eventType?: string | null
  eventSeverity?: string | null
  velocityScore: number
  publishedAt: string
  fetchedAt?: string
  tickers?: Array<{ ticker: string; name: string; relevanceScore: number; inTitle: boolean } | string>
  topSignal?: Signal | null
}

export interface StockQuote {
  ticker: string
  price: number
  change: number
  changePercent: number
  volume: number
}

export interface AnalysisData {
  ticker: string
  companyName: string
  quote: StockQuote
  technical: TechnicalAnalysis
  fundamental: FundamentalData
  multiFactorScore: MultiFactorScore
  signals: Signal[]
  priceHistory: PricePoint[]
  insiderActivity: InsiderSummary
  entryExit: EntryExitData
}

export interface TechnicalAnalysis {
  rsi14: number
  macdLine: number
  macdSignal: number
  macdHistogram: number
  sma20: number
  sma50: number
  bollingerUpper: number
  bollingerLower: number
  bollingerMiddle: number
  volumeRatio: number
  candlePattern: string
  technicalScore: number
  technicalLabel: string
}

export interface FundamentalData {
  peRatio: number
  forwardPE: number
  pbRatio: number
  psRatio: number
  epsGrowth: number
  revenueGrowth: number
  profitMargin: number
  roe: number
  valuationScore: number
}

export interface MultiFactorScore {
  ticker: string
  finalScore: number
  label: string
  confidence: number
  newsScore: number
  technicalScore: number
  volumeScore: number
  candleScore: number
  valuationScore: number
  conflicts: string[]
}

export interface PricePoint {
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface InsiderSummary {
  totalBuys: number
  totalSells: number
  netSentiment: string
  biggestBuy: { name: string; shares: number; value: number } | null
  transactions: InsiderTransaction[]
}

export interface InsiderTransaction {
  filingDate: string
  insiderName: string
  title: string
  transactionType: string
  shares: number
  price: number
  value: number
}

export interface EntryExitData {
  entryPoints: { aggressive: number; moderate: number; conservative: number }
  exitTargets: { t1: number; t2: number; t3: number }
  stopLoss: number
  trailingStop: number
  riskReward: number
  positionSize: string
  keyLevels: { support1: number; support2: number; resistance1: number; resistance2: number; high52w: number; low52w: number }
  confidence: number
  warnings: string[]
}

export interface PortfolioHolding {
  ticker: string
  weight: number
  quantity: number
  avgCost: number
  company: { name: string; sector: { name: string } }
  currentPrice?: number
  pnl?: number
}

export interface PortfolioImpact {
  netScore: number
  label: string
  breakdown: { ticker: string; name: string; weight: number; score: number; label: string }[]
}

export interface WatchlistTheme {
  id: string
  name: string
  description: string
  emoji: string
  companies: WatchlistCompany[]
}

export interface WatchlistCompany {
  ticker: string
  name: string
  thesis: string
  targetPrice: number
  addedAt: string
}

export interface MacroAnalysis {
  id: string
  eventTitle: string
  eventType: string
  severity: string
  headline: string
  causalSteps: { step: number; cause: string; effect: string; timeline: string }[]
  sectorImpacts: { sector: string; direction: string; reasoning: string; topPick: string; confidence: number }[]
  portfolioExposure: { overallRisk: string; exposedHoldings: string[]; suggestions: string[] }
  watchlistTickers: string[]
  keyRisks: string[]
  timeHorizon: string
  analyzedAt: string
}

export interface MultiFactorEntry {
  ticker: string
  companyName: string
  finalScore: number
  label: string
  confidence: number
}

// ── Chat ──
export async function postChat(message: string, history?: ChatMessage[]): Promise<ChatResponse> {
  const res = await fetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, history: history?.map(h => ({ role: h.role, content: h.content })) }),
  })
  if (!res.ok) throw new Error(`Chat ${res.status}`)
  return res.json()
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface ChatResponse {
  response: string
  reply?: string
  toolsUsed: number | string[]
  sessionId?: string
  context?: Record<string, unknown>
}

// ── Risk Dashboard ──
export function getRiskDashboard() {
  return fetchAPI<RiskDashboard>('/risk')
}

export async function calculatePositionSize(body: {
  ticker: string
  entryPrice: number
  stopLoss: number
  portfolioValue: number
}) {
  const res = await fetch(`${API_BASE}/risk/position-size`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`Position size error: ${res.status}`)
  return res.json() as Promise<PositionSizeResult>
}

export interface RiskDashboard {
  riskScore: number
  riskLevel: string
  metrics: {
    annualizedVolatility: number
    var95: number
    var99: number
    cvar95: number
    maxDrawdown: number
    sharpe: number
    sortino: number
    dailyVolatility: number
  }
  concentration: {
    top1Holding: { ticker: string; weight: number }
    top3Weight: number
    top5Weight: number
    hhi: number
    level: string
  }
  sectorExposure: { sector: string; weight: number }[]
  correlationRisk: {
    avgPairwiseCorrelation: number
    diversificationLevel: string
    pairsAnalyzed: number
  }
  stressTests: {
    name: string
    impact: number
    estimatedLoss: number
    recoveryDays: number
    worstHistorical: number
  }[]
  recommendations: string[]
}

export interface PositionSizeResult {
  shares: number
  positionSize: number
  portfolioPercent: number
  riskAmount: number
  kellyFraction?: number
  method: string
  warnings: string[]
}

// ── Search ──
export function searchArticles(query: string) {
  return fetchAPI<Article[]>(`/search?q=${encodeURIComponent(query)}`)
}

export function webSearch(query: string) {
  return fetchAPI<WebSearchResult[]>(`/search/web?q=${encodeURIComponent(query)}`)
}

export interface WebSearchResult {
  title: string
  url: string
  snippet: string
}

// ── Orchestrator ──
export async function runOrchestratorAnalysis(ticker: string) {
  const res = await fetch(`${API_BASE}/orchestrator/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticker }),
  })
  if (!res.ok) throw new Error(`Orchestrator error: ${res.status}`)
  return res.json()
}

// ── Learning ──
export function getLearningAccuracy() {
  return fetchAPI<any>('/learning/accuracy')
}

export function getLearningWeights() {
  return fetchAPI<any>('/learning/weights')
}
