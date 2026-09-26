'use client'

import { useEffect, useState, useCallback } from 'react'
import { X, ExternalLink, TrendingUp, TrendingDown, Minus, ChevronRight } from 'lucide-react'
import {
  formatPrice,
  formatScore,
  scoreColor,
  scoreBgColor,
  formatRelativeTime,
  changeColor,
  cn,
} from '@/lib/utils'
import { fetchAPI, type AnalysisData, type Article } from '@/lib/api'

interface Props {
  ticker: string | null
  onClose: () => void
}

type Tab = 'overview' | 'signals' | 'news' | 'technical' | 'insider'

function SignalBadge({ label, score }: { label: string; score: number }) {
  return (
    <span className={cn('text-[10px] font-bold px-1.5 py-0.5 rounded border', scoreBgColor(score))}>
      {label}
    </span>
  )
}

function StatRow({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="flex items-center justify-between py-1.5 border-b border-[var(--border)] last:border-0">
      <span className="text-[11px] text-[var(--text-muted)]">{label}</span>
      <span className={cn('text-[11px] font-medium num', color ?? 'text-[var(--text-primary)]')}>{value}</span>
    </div>
  )
}

export function TickerDrawer({ ticker, onClose }: Props) {
  const [data, setData]       = useState<AnalysisData | null>(null)
  const [news, setNews]       = useState<Article[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState<string | null>(null)
  const [tab, setTab]         = useState<Tab>('overview')

  const fetchData = useCallback(async (t: string) => {
    setLoading(true)
    setError(null)
    setData(null)
    setNews([])
    try {
      const [analysisRes, newsRes] = await Promise.allSettled([
        fetchAPI<AnalysisData>('/analysis/' + t),
        fetchAPI<Article[] | { articles: Article[] }>('/news?ticker=' + t + '&limit=25'),
      ])

      if (analysisRes.status === 'fulfilled') {
        setData(analysisRes.value)
      } else {
        setError('No data for ' + t)
      }

      if (newsRes.status === 'fulfilled') {
        const raw = newsRes.value
        setNews(Array.isArray(raw) ? raw : raw.articles ?? [])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (ticker) {
      setTab('overview')
      fetchData(ticker.toUpperCase())
    }
  }, [ticker, fetchData])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  if (!ticker) return null

  const TABS: { id: Tab; label: string }[] = [
    { id: 'overview',  label: 'Overview'  },
    { id: 'signals',   label: 'Signals'   },
    { id: 'news',      label: 'News'      },
    { id: 'technical', label: 'Technical' },
    { id: 'insider',   label: 'Insider'   },
  ]

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className="fixed top-0 right-0 z-50 h-full w-[480px] bg-[var(--bg-secondary)] border-l border-[var(--border)] flex flex-col shadow-2xl">

        <div className="flex-shrink-0 flex items-center gap-3 px-4 py-3 border-b border-[var(--border)] bg-[var(--bg-base)]">
          <div className="flex-1 min-w-0">
            {loading ? (
              <div className="h-5 w-32 bg-[var(--bg-elevated)] rounded animate-pulse" />
            ) : data ? (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-base font-bold text-[var(--text-primary)]">{ticker.toUpperCase()}</span>
                  <span className="text-[11px] text-[var(--text-muted)] truncate">{data.companyName}</span>
                  {data.multiFactorScore && (
                    <SignalBadge label={data.multiFactorScore.label} score={data.multiFactorScore.finalScore} />
                  )}
                </div>
                {data.quote && (
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-lg font-bold num text-[var(--text-primary)]">{formatPrice(data.quote.price)}</span>
                    <span className={cn('text-xs num font-medium', changeColor(data.quote.change))}>
                      {data.quote.change >= 0 ? '+' : ''}{data.quote.change.toFixed(2)}
                      {' '}({data.quote.changePercent >= 0 ? '+' : ''}{data.quote.changePercent.toFixed(2)}%)
                    </span>
                  </div>
                )}
              </>
            ) : (
              <span className="text-base font-bold text-[var(--text-primary)]">{ticker.toUpperCase()}</span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <a href={'/analysis/' + ticker.toUpperCase()} className="flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline">
              Full page <ExternalLink className="w-3 h-3" />
            </a>
            <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-sm hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-shrink-0 flex border-b border-[var(--border)] overflow-x-auto">
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={cn('px-4 py-2.5 text-[11px] font-medium whitespace-nowrap border-b-2 transition-colors',
                tab === t.id ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]')}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading && (
            <div className="flex flex-col gap-3 p-4">
              {[1,2,3,4,5].map(i => <div key={i} className="h-10 bg-[var(--bg-elevated)] rounded-sm animate-pulse" />)}
            </div>
          )}
          {!loading && error && (
            <div className="p-6 text-center">
              <p className="text-sm text-[var(--text-muted)]">{error}</p>
              <button onClick={() => fetchData(ticker.toUpperCase())} className="mt-3 text-xs text-[var(--accent)] hover:underline">Retry</button>
            </div>
          )}
          {!loading && !error && data && (
            <>
              {tab === 'overview'  && <OverviewTab  data={data} />}
              {tab === 'signals'   && <SignalsTab   data={data} />}
              {tab === 'news'      && <NewsTab      news={news} />}
              {tab === 'technical' && <TechnicalTab data={data} />}
              {tab === 'insider'   && <InsiderTab   data={data} />}
            </>
          )}
        </div>

        <div className="flex-shrink-0 border-t border-[var(--border)] px-4 py-2 flex items-center justify-between">
          <span className="text-[10px] text-[var(--text-muted)]">Press ESC to close</span>
          <a href={'/analysis/' + ticker.toUpperCase()} className="flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline">
            Deep Analysis <ChevronRight className="w-3 h-3" />
          </a>
        </div>
      </div>
    </>
  )
}

function ScoreComponent({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-[10px] text-[var(--text-muted)]">{label}</span>
      <span className={cn('text-[10px] num font-medium', scoreColor(value))}>{formatScore(value)}</span>
    </div>
  )
}

function OverviewTab({ data }: { data: AnalysisData }) {
  const mf   = data.multiFactorScore
  const fund = data.fundamental
  const q    = data.quote
  const ee   = data.entryExit
  const tech = data.technical

  return (
    <div className="p-4 space-y-4">
      {mf && (
        <div className="bg-[var(--bg-tertiary)] border border-[var(--border)] rounded-sm p-3">
          <p className="panel-label mb-2">Multi-Factor Score</p>
          <div className="flex items-end gap-3">
            <span className={cn('text-3xl font-bold num', scoreColor(mf.finalScore))}>{formatScore(mf.finalScore)}</span>
            <span className="text-xs text-[var(--text-muted)] pb-0.5">/ 100</span>
            <SignalBadge label={mf.label} score={mf.finalScore} />
          </div>
          <div className="mt-2 h-1.5 bg-[var(--bg-base)] rounded-full overflow-hidden">
            <div className={cn('h-full rounded-full', mf.finalScore >= 65 ? 'bg-[var(--bullish)]' : mf.finalScore >= 45 ? 'bg-[var(--caution)]' : 'bg-[var(--bearish)]')} style={{ width: mf.finalScore + '%' }} />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
            <ScoreComponent label="News"       value={mf.newsScore}      />
            <ScoreComponent label="Technical"  value={mf.technicalScore} />
            <ScoreComponent label="Volume"     value={mf.volumeScore}    />
            <ScoreComponent label="Candle"     value={mf.candleScore}    />
            <ScoreComponent label="Valuation"  value={mf.valuationScore} />
            <ScoreComponent label="Confidence" value={mf.confidence}     />
          </div>
        </div>
      )}

      {q && (
        <div>
          <p className="panel-label mb-2">Quote</p>
          <StatRow label="Price"   value={formatPrice(q.price)} />
          <StatRow label="Change"  value={(q.change >= 0 ? '+' : '') + q.change.toFixed(2) + ' (' + q.changePercent.toFixed(2) + '%)'} color={changeColor(q.change)} />
          <StatRow label="Volume"  value={q.volume?.toLocaleString() ?? 'N/A'} />
        </div>
      )}

      {fund ? (
        <div>
          <p className="panel-label mb-2">Fundamentals</p>
          <StatRow label="P/E Ratio"     value={fund.peRatio?.toFixed(1) ?? 'N/A'} />
          <StatRow label="Forward P/E"   value={fund.forwardPE?.toFixed(1) ?? 'N/A'} />
          <StatRow label="EPS Growth"    value={fund.epsGrowth != null ? (fund.epsGrowth * 100).toFixed(1) + '%' : 'N/A'} color={(fund.epsGrowth ?? 0) >= 0 ? 'text-[var(--bullish)]' : 'text-[var(--bearish)]'} />
          <StatRow label="Rev Growth"    value={fund.revenueGrowth != null ? (fund.revenueGrowth * 100).toFixed(1) + '%' : 'N/A'} color={(fund.revenueGrowth ?? 0) >= 0 ? 'text-[var(--bullish)]' : 'text-[var(--bearish)]'} />
          <StatRow label="Profit Margin" value={fund.profitMargin != null ? (fund.profitMargin * 100).toFixed(1) + '%' : 'N/A'} />
          <StatRow label="ROE"           value={fund.roe != null ? (fund.roe * 100).toFixed(1) + '%' : 'N/A'} />
        </div>
      ) : (
        <div>
          <p className="panel-label mb-2">Fundamentals</p>
          <p className="text-[10px] text-text-muted italic">Fundamental data unavailable</p>
        </div>
      )}

      {ee && (
        <div>
          <p className="panel-label mb-2">Entry / Exit Zones</p>
          <StatRow label="Entry (Aggressive)"   value={formatPrice(ee.entryPoints?.aggressive ?? 0)}   color="text-[var(--bullish)]" />
          <StatRow label="Entry (Moderate)"     value={formatPrice(ee.entryPoints?.moderate ?? 0)}     color="text-[var(--bullish)]" />
          <StatRow label="Entry (Conservative)" value={formatPrice(ee.entryPoints?.conservative ?? 0)} color="text-[var(--bullish)]" />
          <StatRow label="Stop Loss"            value={formatPrice(ee.exitTargets?.stopLoss ?? 0)}     color="text-[var(--bearish)]" />
          <StatRow label="Target 1"             value={formatPrice(ee.exitTargets?.t1 ?? 0)}           color="text-[var(--bullish)]" />
          <StatRow label="Target 2"             value={formatPrice(ee.exitTargets?.t2 ?? 0)}           color="text-[var(--bullish)]" />
          <StatRow label="Risk/Reward"          value={(ee.riskReward?.ratio?.toFixed(2) ?? 'N/A') + 'x'} />
          <StatRow label="Confidence"           value={((ee.confidence ?? 0) * 100).toFixed(0) + '%'} />
        </div>
      )}

      {tech && (
        <div>
          <p className="panel-label mb-2">Technical Signal</p>
          <StatRow label="Signal"     value={tech.technicalLabel ?? 'N/A'} color={tech.technicalLabel?.includes('BUY') ? 'text-[var(--bullish)]' : tech.technicalLabel?.includes('SELL') ? 'text-[var(--bearish)]' : 'text-[var(--caution)]'} />
          <StatRow label="Tech Score" value={formatScore(tech.technicalScore)} color={scoreColor(tech.technicalScore)} />
          <StatRow label="RSI (14)"   value={tech.rsi14?.toFixed(1) ?? 'N/A'} color={tech.rsi14 > 70 ? 'text-[var(--bearish)]' : tech.rsi14 < 30 ? 'text-[var(--bullish)]' : 'text-[var(--caution)]'} />
        </div>
      )}
    </div>
  )
}

function SignalsTab({ data }: { data: AnalysisData }) {
  const signals = data.signals ?? []
  if (signals.length === 0) return <div className="p-6 text-center text-sm text-[var(--text-muted)]">No signals in last 24h</div>
  return (
    <div className="divide-y divide-[var(--border-subtle,var(--border))]">
      {signals.slice(0, 30).map((s: any, i: number) => (
        <div key={s.id ?? i} className="px-4 py-2.5 hover:bg-[var(--bg-hover,var(--bg-elevated))] transition-colors">
          <div className="flex items-center justify-between mb-0.5">
            <div className="flex items-center gap-2">
              <span className={cn('text-sm font-bold num', scoreColor(s.score))}>{formatScore(s.score)}</span>
              <SignalBadge label={s.label} score={s.score} />
            </div>
            <span className="text-[10px] text-[var(--text-muted)]">{s.generatedAt ? formatRelativeTime(s.generatedAt) : ''}</span>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">{s.headline ?? s.article?.title ?? 'N/A'}</p>
          <div className="flex items-center gap-3 mt-1 text-[10px] text-[var(--text-muted)]">
            <span>Sent {((s.sentiment ?? s.sentimentComponent ?? 0) * 100).toFixed(0)}%</span>
            <span>Rel  {((s.relevance  ?? s.relevanceComponent  ?? 0) * 100).toFixed(0)}%</span>
          </div>
        </div>
      ))}
    </div>
  )
}

function NewsTab({ news }: { news: Article[] }) {
  if (news.length === 0) return <div className="p-6 text-center text-sm text-[var(--text-muted)]">No recent news</div>
  return (
    <div className="divide-y divide-[var(--border-subtle,var(--border))]">
      {news.map((a: any, i: number) => {
        const sent = a.sentimentScore ?? 0
        const SentIcon = sent > 0.1 ? TrendingUp : sent < -0.1 ? TrendingDown : Minus
        const sentColor = sent > 0.1 ? 'text-[var(--bullish)]' : sent < -0.1 ? 'text-[var(--bearish)]' : 'text-[var(--text-muted)]'
        return (
          <a key={a.id ?? i} href={a.url} target="_blank" rel="noopener noreferrer"
            className="flex items-start gap-2 px-4 py-2.5 hover:bg-[var(--bg-hover,var(--bg-elevated))] transition-colors group">
            <SentIcon className={cn('w-3.5 h-3.5 flex-shrink-0 mt-0.5', sentColor)} />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors line-clamp-2">{a.title}</p>
              <div className="flex items-center gap-2 mt-0.5 text-[10px] text-[var(--text-muted)]">
                <span>{a.sourceName}</span>
                <span>·</span>
                <span>{a.publishedAt ? formatRelativeTime(a.publishedAt) : ''}</span>
              </div>
            </div>
          </a>
        )
      })}
    </div>
  )
}

function TechnicalTab({ data }: { data: AnalysisData }) {
  const t = data.technical
  if (!t) return <div className="p-6 text-center text-sm text-[var(--text-muted)]">No technical data</div>
  return (
    <div className="p-4 space-y-4">
      <div>
        <p className="panel-label mb-2">Momentum</p>
        <StatRow label="RSI (14)"    value={t.rsi14?.toFixed(1) ?? 'N/A'}      color={t.rsi14 > 70 ? 'text-[var(--bearish)]' : t.rsi14 < 30 ? 'text-[var(--bullish)]' : 'text-[var(--caution)]'} />
        <StatRow label="MACD Line"   value={t.macdLine?.toFixed(4) ?? 'N/A'}   color={t.macdLine > 0 ? 'text-[var(--bullish)]' : 'text-[var(--bearish)]'} />
        <StatRow label="MACD Signal" value={t.macdSignal?.toFixed(4) ?? 'N/A'} />
        <StatRow label="MACD Hist"   value={t.macdHistogram?.toFixed(4) ?? 'N/A'} color={t.macdHistogram > 0 ? 'text-[var(--bullish)]' : 'text-[var(--bearish)]'} />
        <StatRow label="Vol Ratio"   value={t.volumeRatio?.toFixed(2) ?? 'N/A'} />
        <StatRow label="Candle"      value={t.candlePattern ?? 'N/A'} />
      </div>
      <div>
        <p className="panel-label mb-2">Moving Averages</p>
        <StatRow label="SMA 20" value={formatPrice(t.sma20 ?? 0)} />
        <StatRow label="SMA 50" value={formatPrice(t.sma50 ?? 0)} />
      </div>
      <div>
        <p className="panel-label mb-2">Bollinger Bands</p>
        <StatRow label="BB Upper" value={formatPrice(t.bollingerUpper  ?? 0)} />
        <StatRow label="BB Mid"   value={formatPrice(t.bollingerMiddle ?? 0)} />
        <StatRow label="BB Lower" value={formatPrice(t.bollingerLower  ?? 0)} />
      </div>
      <div>
        <p className="panel-label mb-2">Signal</p>
        <StatRow label="Signal" value={t.technicalLabel ?? 'N/A'} color={t.technicalLabel?.includes('BUY') ? 'text-[var(--bullish)]' : t.technicalLabel?.includes('SELL') ? 'text-[var(--bearish)]' : 'text-[var(--caution)]'} />
        <StatRow label="Score"  value={formatScore(t.technicalScore)} color={scoreColor(t.technicalScore)} />
      </div>
    </div>
  )
}

function InsiderTab({ data }: { data: AnalysisData }) {
  const summary = data.insiderActivity
  if (!summary) return <div className="p-6 text-center text-sm text-[var(--text-muted)]">No insider data</div>
  const txns = summary.transactions ?? []
  return (
    <div className="p-4 space-y-4">
      <div className="bg-[var(--bg-tertiary)] border border-[var(--border)] rounded-sm p-3">
        <p className="panel-label mb-2">Summary</p>
        <div className="flex items-center gap-6">
          <div className="text-center">
            <p className="text-lg font-bold text-[var(--bullish)] num">{summary.totalBuys}</p>
            <p className="text-[10px] text-[var(--text-muted)]">Buys</p>
          </div>
          <div className="text-center">
            <p className="text-lg font-bold text-[var(--bearish)] num">{summary.totalSells}</p>
            <p className="text-[10px] text-[var(--text-muted)]">Sells</p>
          </div>
          <div className="text-center">
            <p className={cn('text-sm font-bold', summary.netSentiment === 'BULLISH' ? 'text-[var(--bullish)]' : summary.netSentiment === 'BEARISH' ? 'text-[var(--bearish)]' : 'text-[var(--text-muted)]')}>{summary.netSentiment ?? 'N/A'}</p>
            <p className="text-[10px] text-[var(--text-muted)]">Net</p>
          </div>
        </div>
      </div>
      {txns.length === 0 && <p className="text-sm text-[var(--text-muted)] text-center">No recent transactions</p>}
      <div className="divide-y divide-[var(--border-subtle,var(--border))]">
        {txns.slice(0, 20).map((t: any, i: number) => {
          const isBuy = t.transactionType?.toUpperCase().includes('P') || t.transactionType?.toUpperCase() === 'BUY'
          const color = isBuy ? 'text-[var(--bullish)]' : 'text-[var(--bearish)]'
          return (
            <div key={i} className="py-2.5">
              <div className="flex items-center justify-between mb-0.5">
                <span className={cn('text-xs font-bold', color)}>{t.transactionType ?? (isBuy ? 'BUY' : 'SELL')}</span>
                <span className="text-[10px] text-[var(--text-muted)]">{t.filingDate ? formatRelativeTime(t.filingDate) : ''}</span>
              </div>
              <p className="text-[11px] text-[var(--text-primary)] font-medium">{t.insiderName ?? 'N/A'}</p>
              <p className="text-[10px] text-[var(--text-muted)]">{t.title ?? ''}</p>
              <div className="flex items-center gap-3 mt-1 text-[10px]">
                {t.shares != null && <span className="text-[var(--text-secondary)]">{t.shares.toLocaleString()} sh</span>}
                {t.price  != null && <span className={color}>{formatPrice(t.price)}/sh</span>}
                {t.value  != null && <span className="text-[var(--text-muted)]">${(t.value / 1e3).toFixed(0)}k</span>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
