'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, BookOpen, ExternalLink } from 'lucide-react'
import {
  getAnalysis,
  getFmpAnalystEstimates,
  getFmpFinancialGrowth,
  getFmpKeyMetrics,
  getFmpOptionsChain,
  getFmpPeers,
  getFmpProfile,
  getFmpStockNews,
  getFmpUpgradesDowngrades,
  getGarch,
  getNews,
  getOptionChain,
  type AnalysisData,
  type Article,
} from '@/lib/api'
import { ProMarketChart } from '@/components/chart/pro-market-chart'
import { FactorBreakdown } from '@/components/analysis/factor-breakdown'
import { TechnicalChart } from '@/components/analysis/technical-chart'
import { TechnicalPanel } from '@/components/analysis/technical-panel'
import { EntryExit } from '@/components/analysis/entry-exit'
import { InsiderPanel } from '@/components/analysis/insider-panel'
import { SignalHistory } from '@/components/analysis/signal-history'
import { PythonTerminal } from '@/components/analysis/PythonTerminal'
import {
  changeColor,
  cn,
  formatLargeNumber,
  formatPercent,
  formatPrice,
  formatRelativeTime,
  formatScore,
  scoreColor,
  sentimentColor,
} from '@/lib/utils'

type TabId = 'overview' | 'technical' | 'fundamentals' | 'news' | 'options' | 'insider' | 'signals' | 'quant'

type SupplementalData = {
  profile: Record<string, unknown> | null
  peers: string[]
  fmpNews: any[]
  internalNews: Article[]
  optionsChain: any[]
  keyMetrics: any[]
  analystEstimates: any[]
  upgradesDowngrades: any
  financialGrowth: any[]
}

type AnalysisWorkspaceProps = {
  ticker: string
  embedded?: boolean
  onTickerSelect?: (ticker: string) => void
}

type SharedQuantParams = {
  monte: { days: number; sims: number }
  regression: { lookback: number; forecast: number; confidence: number }
  garch: { rangeMode: 'chart' | 'custom'; lookback: number; omega: number; alpha: number; beta: number }
}

const DEFAULT_SHARED_QUANT_PARAMS: SharedQuantParams = {
  monte: { days: 30, sims: 2000 },
  regression: { lookback: 120, forecast: 20, confidence: 95 },
  garch: { rangeMode: 'chart', lookback: 120, omega: 0.000002, alpha: 0.1, beta: 0.85 },
}

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'technical', label: 'Technical' },
  { id: 'fundamentals', label: 'Fundamentals' },
  { id: 'news', label: 'News' },
  { id: 'options', label: 'Options' },
  { id: 'insider', label: 'Insider' },
  { id: 'signals', label: 'Signals' },
  { id: 'quant', label: 'Quant' },
]

const EMPTY_SUPPLEMENTAL: SupplementalData = {
  profile: null,
  peers: [],
  fmpNews: [],
  internalNews: [],
  optionsChain: [],
  keyMetrics: [],
  analystEstimates: [],
  upgradesDowngrades: null,
  financialGrowth: [],
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? value : []
}

function asObject<T extends Record<string, unknown>>(value: unknown): T | null {
  return value != null && typeof value === 'object' && !Array.isArray(value) ? (value as T) : null
}

function asStringArray(value: unknown, limit?: number): string[] {
  const values = asArray<unknown>(value)
    .map((entry) => {
      if (typeof entry === 'string') {
        return entry
      }
      if (entry && typeof entry === 'object' && typeof (entry as { symbol?: unknown }).symbol === 'string') {
        return (entry as { symbol: string }).symbol
      }
      return null
    })
    .filter((entry): entry is string => Boolean(entry))

  return typeof limit === 'number' ? values.slice(0, limit) : values
}

function SkeletonBlock({ className }: { className: string }) {
  return <div className={cn('animate-pulse rounded-2xl bg-white/6', className)} />
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-[24px] border border-white/10 bg-white/[0.03] p-10 text-center">
      <div className="text-sm font-semibold text-white">{title}</div>
      <div className="mt-2 text-sm text-text-muted">{body}</div>
    </div>
  )
}

function Panel({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="rounded-[24px] border border-white/10 bg-white/[0.03] p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-[0.22em] text-text-muted">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  )
}

function MetricTile({ label, value, tone = 'text-white' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="text-[10px] uppercase tracking-[0.2em] text-text-muted">{label}</div>
      <div className={cn('mt-2 text-lg font-semibold tabular-nums', tone)}>{value}</div>
    </div>
  )
}

function TabButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'rounded-full border px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.22em] transition-colors',
        active ? 'border-accent bg-accent/15 text-white' : 'border-white/10 text-text-muted hover:border-white/20 hover:text-white',
      )}
    >
      {label}
    </button>
  )
}

function buildSyntheticStrikes(spot: number) {
  const step = Math.max(2.5, Math.round((spot * 0.03) / 2.5) * 2.5)
  return [-3, -2, -1, 0, 1, 2, 3].map((offset) => Number((spot + step * offset).toFixed(2)))
}

function OptionChainTable({ contracts }: { contracts: any[] }) {
  if (!contracts.length) {
    return <div className="text-sm text-text-muted">No contracts for this expiry.</div>
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[680px] text-left text-xs">
        <thead>
          <tr className="border-b border-white/10 text-text-muted">
            <th className="px-3 py-2">Type</th>
            <th className="px-3 py-2 text-right">Strike</th>
            <th className="px-3 py-2 text-right">Last</th>
            <th className="px-3 py-2 text-right">Bid</th>
            <th className="px-3 py-2 text-right">Ask</th>
            <th className="px-3 py-2 text-right">Volume</th>
            <th className="px-3 py-2 text-right">OI</th>
            <th className="px-3 py-2 text-right">IV / Delta</th>
          </tr>
        </thead>
        <tbody>
          {contracts.slice(0, 24).map((contract, index) => (
            <tr key={`${contract.type ?? contract.optionType}-${contract.strike}-${index}`} className="border-b border-white/6 text-text-secondary last:border-b-0">
              <td className={cn('px-3 py-2 font-medium uppercase', (contract.type ?? contract.optionType) === 'call' ? 'text-bullish' : 'text-bearish')}>
                {String(contract.type ?? contract.optionType ?? 'n/a')}
              </td>
              <td className="px-3 py-2 text-right font-mono">{contract.strike != null ? Number(contract.strike).toFixed(2) : '--'}</td>
              <td className="px-3 py-2 text-right font-mono">{contract.lastPrice != null ? Number(contract.lastPrice).toFixed(2) : '--'}</td>
              <td className="px-3 py-2 text-right font-mono">{contract.bid != null ? Number(contract.bid).toFixed(2) : '--'}</td>
              <td className="px-3 py-2 text-right font-mono">{contract.ask != null ? Number(contract.ask).toFixed(2) : '--'}</td>
              <td className="px-3 py-2 text-right font-mono">{contract.volume != null ? formatLargeNumber(Number(contract.volume)) : '--'}</td>
              <td className="px-3 py-2 text-right font-mono">{contract.openInterest != null ? formatLargeNumber(Number(contract.openInterest)) : '--'}</td>
              <td className="px-3 py-2 text-right font-mono">
                {contract.impliedVolatility != null ? `${(Number(contract.impliedVolatility) * 100).toFixed(1)}%` : 'Model'}
                {contract.delta != null ? ` / ${Number(contract.delta).toFixed(2)}` : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function OverviewTab({
  data,
  supplemental,
  quantParams,
  embedded = false,
  onTickerSelect,
  liveSimulation,
}: {
  data: AnalysisData
  supplemental: SupplementalData
  quantParams: SharedQuantParams
  embedded?: boolean
  onTickerSelect?: (ticker: string) => void
  liveSimulation: boolean
}) {
  const keyMetrics = supplemental.keyMetrics[0] ?? null
  const profile = asObject<Record<string, any>>(supplemental.profile)
  const estimates = supplemental.analystEstimates[0] ?? null
  const upgrades = Array.isArray(supplemental.upgradesDowngrades) ? supplemental.upgradesDowngrades : []
  const peers = asStringArray(supplemental.peers)

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <ProMarketChart
          ticker={data.ticker}
          history={data.priceHistory ?? []}
          analysis={data}
          mode="analysis"
          liveSimulation={liveSimulation}
          quantOverlayPreset={{ monte: true, regression: true, timesfm: false, kalman: true, garch: false }}
          quantParams={{
            monteDays: quantParams.monte.days,
            monteSimulations: quantParams.monte.sims,
            regressionLookbackDays: quantParams.regression.lookback,
            regressionForecastDays: quantParams.regression.forecast,
            regressionConfidenceLevel: quantParams.regression.confidence,
            garchRangeMode: quantParams.garch.rangeMode,
            garchLookbackBars: quantParams.garch.lookback,
            garchOmega: quantParams.garch.omega,
            garchAlpha: quantParams.garch.alpha,
            garchBeta: quantParams.garch.beta,
          }}
          className="min-h-[460px]"
        />
        <div className="space-y-4">
          <FactorBreakdown mf={data.multiFactorScore} fundamental={data.fundamental} />

          {estimates && (
            <Panel title="Analyst consensus">
              <div className="grid gap-3 grid-cols-2">
                <MetricTile label="Target price" value={estimates.estimatedPriceAvg != null ? formatPrice(estimates.estimatedPriceAvg) : '--'} tone="text-accent" />
                <MetricTile label="Consensus" value={upgrades[0]?.newGrade || 'Buy'} tone="text-bullish" />
              </div>
              {estimates.estimatedEpsAvg != null && (
                <div className="mt-3 text-[10px] text-text-muted text-center uppercase tracking-widest">
                  Est. EPS: ${Number(estimates.estimatedEpsAvg).toFixed(2)} | {estimates.numberAnalystsEstimatedEps} Analysts
                </div>
              )}
            </Panel>
          )}

          <Panel title="Market snapshot">
            <div className="grid gap-3 sm:grid-cols-2">
              <MetricTile label="Market cap" value={data.fundamental?.marketCap != null ? formatLargeNumber(data.fundamental.marketCap) : '--'} />
              <MetricTile label="P/E" value={data.fundamental?.peRatio != null ? Number(data.fundamental.peRatio).toFixed(2) : '--'} />
              <MetricTile label="Forward P/E" value={data.fundamental?.forwardPe != null ? Number(data.fundamental.forwardPe).toFixed(2) : '--'} />
              <MetricTile label="Revenue growth" value={data.fundamental?.revenueGrowthYoy != null ? formatPercent(data.fundamental.revenueGrowthYoy * 100) : '--'} tone={data.fundamental?.revenueGrowthYoy != null && data.fundamental.revenueGrowthYoy >= 0 ? 'text-bullish' : 'text-bearish'} />
            </div>
          </Panel>

          {peers.length > 0 ? (
            <Panel title="Peers">
              <div className="space-y-2">
                {peers.map((peer) => (
                  embedded && onTickerSelect ? (
                    <button
                      key={peer}
                      type="button"
                      onClick={() => onTickerSelect(peer)}
                      className="flex w-full items-center justify-between rounded-2xl border border-white/10 px-3 py-2 text-left text-sm text-text-secondary transition-colors hover:border-accent/35 hover:text-white"
                    >
                      <span>{peer}</span>
                      <span className="text-text-muted">Load</span>
                    </button>
                  ) : (
                    <Link key={peer} href={`/analysis/${peer}`} className="flex items-center justify-between rounded-2xl border border-white/10 px-3 py-2 text-sm text-text-secondary transition-colors hover:border-accent/35 hover:text-white">
                      <span>{peer}</span>
                      <span className="text-text-muted">Open</span>
                    </Link>
                  )
                ))}
              </div>
            </Panel>
          ) : null}

          {profile ? (
            <Panel title="Profile">
              <div className="space-y-2 text-sm text-text-secondary">
                {profile.industry ? <div><span className="text-text-muted">Industry:</span> {String(profile.industry)}</div> : null}
                {profile.ceo ? <div><span className="text-text-muted">CEO:</span> {String(profile.ceo)}</div> : null}
                {profile.fullTimeEmployees ? <div><span className="text-text-muted">Employees:</span> {formatLargeNumber(Number(profile.fullTimeEmployees))}</div> : null}
                {profile.website ? <a href={String(profile.website)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">Website <ExternalLink className="h-3.5 w-3.5" /></a> : null}
                {profile.description ? <p className="pt-2 text-sm leading-6 text-text-muted">{String(profile.description)}</p> : null}
              </div>
            </Panel>
          ) : null}

          {keyMetrics ? (
            <Panel title="Balance sheet">
              <div className="grid gap-3 sm:grid-cols-2">
                {keyMetrics.currentRatio != null ? <MetricTile label="Current ratio" value={Number(keyMetrics.currentRatio).toFixed(2)} /> : null}
                {keyMetrics.debtToEquity != null ? <MetricTile label="Debt / Equity" value={Number(keyMetrics.debtToEquity).toFixed(2)} /> : null}
                {keyMetrics.returnOnEquity != null ? <MetricTile label="ROE" value={`${(Number(keyMetrics.returnOnEquity) * 100).toFixed(1)}%`} /> : null}
                {keyMetrics.freeCashFlowPerShare != null ? <MetricTile label="FCF / Share" value={`$${Number(keyMetrics.freeCashFlowPerShare).toFixed(2)}`} /> : null}
              </div>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function FundamentalsTab({
  data,
  supplemental,
}: {
  data: AnalysisData
  supplemental: SupplementalData
}) {
  const keyMetrics = supplemental.keyMetrics[0] ?? null
  const estimates = supplemental.analystEstimates[0] ?? null
  const upgrades = Array.isArray(supplemental.upgradesDowngrades) ? supplemental.upgradesDowngrades : []
  const growthRows = asArray<any>(supplemental.financialGrowth)

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <MetricTile label="Valuation score" value={formatScore(data.fundamental?.valuationScore)} tone={scoreColor(data.fundamental?.valuationScore)} />
        <MetricTile label="Growth score" value={formatScore(data.fundamental?.growthScore)} tone={scoreColor(data.fundamental?.growthScore)} />
        <MetricTile label="Health score" value={formatScore(data.fundamental?.healthScore)} tone={scoreColor(data.fundamental?.healthScore)} />
      </div>

      {keyMetrics ? (
        <Panel title="Latest financial metrics">
          <div className="grid gap-3 md:grid-cols-4">
            {keyMetrics.revenuePerShare != null ? <MetricTile label="Revenue / Share" value={`$${Number(keyMetrics.revenuePerShare).toFixed(2)}`} /> : null}
            {keyMetrics.netIncomePerShare != null ? <MetricTile label="NI / Share" value={`$${Number(keyMetrics.netIncomePerShare).toFixed(2)}`} /> : null}
            {keyMetrics.operatingCashFlowPerShare != null ? <MetricTile label="OCF / Share" value={`$${Number(keyMetrics.operatingCashFlowPerShare).toFixed(2)}`} /> : null}
            {keyMetrics.bookValuePerShare != null ? <MetricTile label="Book / Share" value={`$${Number(keyMetrics.bookValuePerShare).toFixed(2)}`} /> : null}
          </div>
        </Panel>
      ) : null}

      {growthRows.length > 0 ? (
        <Panel title="Growth history">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-text-muted">
                  <th className="px-3 py-2">Period</th>
                  <th className="px-3 py-2 text-right">Revenue growth</th>
                  <th className="px-3 py-2 text-right">EPS growth</th>
                  <th className="px-3 py-2 text-right">Net income growth</th>
                  <th className="px-3 py-2 text-right">FCF growth</th>
                </tr>
              </thead>
              <tbody>
                {growthRows.slice(0, 10).map((row, index) => (
                  <tr key={`${row.date ?? row.period ?? index}`} className="border-b border-white/6 last:border-b-0">
                    <td className="px-3 py-2 text-text-secondary">{row.date ?? row.period ?? `Period ${index + 1}`}</td>
                    <td className={cn('px-3 py-2 text-right font-mono', (row.revenueGrowth ?? 0) >= 0 ? 'text-bullish' : 'text-bearish')}>
                      {row.revenueGrowth != null ? `${(Number(row.revenueGrowth) * 100).toFixed(1)}%` : '--'}
                    </td>
                    <td className={cn('px-3 py-2 text-right font-mono', (row.epsgrowth ?? row.epsGrowth ?? 0) >= 0 ? 'text-bullish' : 'text-bearish')}>
                      {(row.epsgrowth ?? row.epsGrowth) != null ? `${(Number(row.epsgrowth ?? row.epsGrowth) * 100).toFixed(1)}%` : '--'}
                    </td>
                    <td className={cn('px-3 py-2 text-right font-mono', (row.netIncomeGrowth ?? 0) >= 0 ? 'text-bullish' : 'text-bearish')}>
                      {row.netIncomeGrowth != null ? `${(Number(row.netIncomeGrowth) * 100).toFixed(1)}%` : '--'}
                    </td>
                    <td className={cn('px-3 py-2 text-right font-mono', (row.freeCashFlowGrowth ?? 0) >= 0 ? 'text-bullish' : 'text-bearish')}>
                      {row.freeCashFlowGrowth != null ? `${(Number(row.freeCashFlowGrowth) * 100).toFixed(1)}%` : '--'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      {estimates ? (
        <Panel title="Analyst estimates">
          <div className="grid gap-3 md:grid-cols-4">
            {estimates.estimatedRevenueAvg != null ? <MetricTile label="Revenue avg" value={formatLargeNumber(Number(estimates.estimatedRevenueAvg))} /> : null}
            {estimates.estimatedEpsAvg != null ? <MetricTile label="EPS avg" value={`$${Number(estimates.estimatedEpsAvg).toFixed(2)}`} /> : null}
            {estimates.numberAnalystEstimatedRevenue != null ? <MetricTile label="# rev analysts" value={String(estimates.numberAnalystEstimatedRevenue)} /> : null}
            {estimates.numberAnalystsEstimatedEps != null ? <MetricTile label="# eps analysts" value={String(estimates.numberAnalystsEstimatedEps)} /> : null}
          </div>
        </Panel>
      ) : null}

      {upgrades.length > 0 ? (
        <Panel title="Recent rating actions">
          <div className="space-y-2">
            {upgrades.slice(0, 12).map((item: any, index: number) => (
              <div key={`${item.gradingCompany ?? item.company}-${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 px-3 py-2 text-sm text-text-secondary">
                <div>
                  <div className="font-medium text-white">{item.gradingCompany ?? item.company ?? 'Unknown'}</div>
                  <div className="text-xs text-text-muted">{item.publishedDate ?? item.date ?? '--'}</div>
                </div>
                <div className={cn('rounded-full px-3 py-1 text-[10px] uppercase tracking-[0.22em]', item.action === 'upgrade' ? 'bg-bullish/10 text-bullish' : item.action === 'downgrade' ? 'bg-bearish/10 text-bearish' : 'bg-white/5 text-text-secondary')}>
                  {item.newGrade ?? item.action ?? 'Update'}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}
    </div>
  )
}

function NewsTab({ supplemental }: { supplemental: SupplementalData }) {
  const internalNews = asArray<Article>(supplemental.internalNews)
  const fmpNews = asArray<any>(supplemental.fmpNews)
  const merged = useMemo(() => (
    [
      ...internalNews.map((article) => ({
        id: article.id,
        title: article.title,
        summary: article.summary,
        url: article.url,
        source: article.sourceName ?? 'Internal',
        publishedAt: article.publishedAt,
        sentimentScore: article.sentimentScore ?? null,
        sentimentLabel: article.sentimentLabel ?? null,
        internal: true,
      })),
      ...fmpNews.map((article: any) => ({
        id: article.url ?? article.title,
        title: article.title,
        summary: article.text ?? article.snippet ?? '',
        url: article.url,
        source: article.site ?? article.source ?? 'FMP',
        publishedAt: article.publishedDate ?? article.publishedAt,
        sentimentScore: null,
        sentimentLabel: article.sentiment ?? null,
        internal: false,
      })),
    ]
      .filter((value, index, array) => array.findIndex((candidate) => candidate.title === value.title) === index)
      .sort((left, right) => new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime())
  ), [fmpNews, internalNews])

  if (merged.length === 0) {
    return <EmptyState title="No news loaded" body="There are no external or AI-analyzed articles for this ticker right now." />
  }

  return (
    <div className="space-y-3">
      {merged.map((article) => (
        <a key={article.id} href={article.url} target="_blank" rel="noreferrer" className="block rounded-[24px] border border-white/10 bg-white/[0.03] p-4 transition-colors hover:border-accent/30">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-text-muted">
                <span>{article.source}</span>
                <span>{formatRelativeTime(article.publishedAt)}</span>
                {article.sentimentLabel ? <span className="rounded-full bg-white/5 px-2 py-0.5 uppercase tracking-[0.18em] text-text-secondary">{article.sentimentLabel}</span> : null}
                {article.sentimentScore != null ? <span className={sentimentColor(article.sentimentScore)}>{(article.sentimentScore * 100).toFixed(0)}</span> : null}
                {article.internal ? <span className="rounded-full bg-accent/10 px-2 py-0.5 uppercase tracking-[0.18em] text-accent">AI analyzed</span> : null}
              </div>
              <div className="text-base font-semibold text-white">{article.title}</div>
              {article.summary ? <p className="mt-2 text-sm leading-6 text-text-muted">{article.summary}</p> : null}
            </div>
            <ExternalLink className="mt-1 h-4 w-4 flex-shrink-0 text-text-muted" />
          </div>
        </a>
      ))}
    </div>
  )
}

function OptionsTab({ optionsChain }: { optionsChain: any[] }) {
  const expiries = asArray<any>(optionsChain)

  if (!expiries.length) {
    return <EmptyState title="No options surface" body="The chain feed was unavailable and no synthetic contracts were produced." />
  }

  return (
    <div className="space-y-4">
      {expiries.slice(0, 5).map((expiry: any, index: number) => {
        const expiryLabel = expiry.expirationDate ?? expiry.expiration ?? (expiry.daysToExpiry != null ? `${expiry.daysToExpiry}D` : `Expiry ${index + 1}`)
        const syntheticContracts = Array.isArray(expiry.legs)
          ? expiry.legs.flatMap((leg: any) => ([
              { type: 'call', optionType: 'call', strike: leg.strike, lastPrice: leg.call?.price, bid: leg.call?.price, ask: leg.call?.price, delta: leg.call?.delta },
              { type: 'put', optionType: 'put', strike: leg.strike, lastPrice: leg.put?.price, bid: leg.put?.price, ask: leg.put?.price, delta: leg.put?.delta },
            ]))
          : []
        const contracts = syntheticContracts.length > 0 ? syntheticContracts : (expiry.options ?? expiry.contracts ?? [])

        return (
          <Panel key={expiryLabel} title={`Expiry ${expiryLabel}`}>
            <OptionChainTable contracts={contracts} />
          </Panel>
        )
      })}
    </div>
  )
}

function InsiderTab({ data }: { data: AnalysisData }) {
  const transactions = asArray<any>(data.insiderActivity?.transactions)

  return (
    <div className="space-y-4">
      <InsiderPanel data={data.insiderActivity} />
      {transactions.length > 0 ? (
        <Panel title="Transaction tape">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-text-muted">
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Title</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2 text-right">Shares</th>
                  <th className="px-3 py-2 text-right">Price</th>
                  <th className="px-3 py-2 text-right">Value</th>
                  <th className="px-3 py-2 text-right">Date</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((transaction: any, index: number) => (
                  <tr key={`${transaction.name ?? transaction.insiderName}-${index}`} className="border-b border-white/6 last:border-b-0">
                    <td className="px-3 py-2 text-text-secondary">{transaction.name ?? transaction.insiderName ?? '--'}</td>
                    <td className="px-3 py-2 text-text-secondary">{transaction.title ?? transaction.typeOfOwner ?? '--'}</td>
                    <td className={cn('px-3 py-2 font-medium uppercase', transaction.transactionType === 'buy' || transaction.acquistionOrDisposition === 'A' ? 'text-bullish' : 'text-bearish')}>
                      {transaction.transactionType ?? (transaction.acquistionOrDisposition === 'A' ? 'buy' : 'sell')}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{transaction.shares != null ? formatLargeNumber(Number(transaction.shares)) : '--'}</td>
                    <td className="px-3 py-2 text-right font-mono">{transaction.price != null ? formatPrice(Number(transaction.price)) : '--'}</td>
                    <td className="px-3 py-2 text-right font-mono">{transaction.value != null ? formatLargeNumber(Number(transaction.value)) : '--'}</td>
                    <td className="px-3 py-2 text-right text-text-muted">{transaction.transactionDate ?? transaction.filingDate ?? '--'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}
    </div>
  )
}

const QUANT_MODELS = [
  { id: 'monte', label: 'Monte Carlo', description: 'Stochastic path simulation', doc: 'Simulates thousands of random price paths (Geometric Brownian Motion) to estimate the probability of future price levels and risk.', color: '#38bdf8' },
  { id: 'regression', label: 'Regression', description: 'Linear drift forecast', doc: 'Calculates the best-fit linear trend line for a historical period and projects it forward to identify trajectory bias.', color: '#f59e0b' },
  { id: 'garch', label: 'GARCH Vol', description: 'Volatility regime detection', doc: 'Generalized Autoregressive Conditional Heteroskedasticity. Models time-varying volatility to identify high-risk regimes.', color: '#e879f9' },
  { id: 'kalman', label: 'Kalman Filter', description: 'Adaptive trend tracking', doc: 'A recursive mathematical filter that reduces market noise while remaining highly responsive to actual trend changes.', color: '#f97316' },
  { id: 'timesfm', label: 'TimesFM', description: 'Google foundation model forecast', doc: "Institutional-grade zero-shot forecasting model trained on 100B+ data points for non-linear pattern recognition.", color: '#a78bfa' },
]

class QuantErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, errorMessage: '' }
  }

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : 'Unknown render error',
    }
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-[28px] border border-bearish/20 bg-bearish/5 p-8 text-center">
          <div className="text-[11px] font-bold uppercase tracking-widest text-bearish mb-2">Quant module error</div>
          <div className="text-[11px] text-text-muted mb-4">{this.state.errorMessage}</div>
          <button
            onClick={() => this.setState({ hasError: false, errorMessage: '' })}
            className="px-4 py-1.5 rounded-full border border-white/10 text-[10px] uppercase tracking-widest hover:bg-white/5 transition-colors"
          >
            Retry
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

function QuantTab({
  ticker,
  data,
  quantParams,
  onApplyQuantParams,
  liveSimulation,
  onToggleLive,
  historicalRange,
  onRangeChange,
}: {
  ticker: string
  data: AnalysisData
  quantParams: SharedQuantParams
  onApplyQuantParams: (next: SharedQuantParams) => void
  liveSimulation: boolean
  onToggleLive: (val: boolean) => void
  historicalRange: { start: string; end: string }
  onRangeChange: (range: { start: string; end: string }) => void
}) {
  const [draftParams, setDraftParams] = useState<SharedQuantParams>(quantParams)

  useEffect(() => {
    setDraftParams(quantParams)
  }, [quantParams])

  return (
    <div className="space-y-4">
      <ProMarketChart
        ticker={ticker}
        history={data.priceHistory ?? []}
        analysis={data}
        mode="quant"
        liveSimulation={liveSimulation}
        historicalRange={historicalRange}
        quantParams={{
          monteDays: quantParams.monte.days,
          monteSimulations: quantParams.monte.sims,
          regressionLookbackDays: quantParams.regression.lookback,
          regressionForecastDays: quantParams.regression.forecast,
          regressionConfidenceLevel: quantParams.regression.confidence,
          garchRangeMode: quantParams.garch.rangeMode,
          garchLookbackBars: quantParams.garch.lookback,
          garchOmega: quantParams.garch.omega,
          garchAlpha: quantParams.garch.alpha,
          garchBeta: quantParams.garch.beta,
        }}
        className="min-h-[520px]"
      />

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel 
          title="Execution mode" 
          right={
            <div className={cn("px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest", liveSimulation ? "bg-accent/20 text-accent animate-pulse" : "bg-white/5 text-text-muted")}>
              {liveSimulation ? 'Streaming' : 'Static'}
            </div>
          }
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-white">Live Data Analysis</div>
                <div className="text-[10px] text-text-muted">Re-run simulations on each new bar</div>
              </div>
              <button
                onClick={() => onToggleLive(!liveSimulation)}
                className={cn(
                  'h-6 w-11 rounded-full border transition-colors relative',
                  liveSimulation ? 'border-accent bg-accent/25' : 'border-white/10 bg-white/5',
                )}
              >
                <div className={cn('absolute top-1 left-1 h-3.5 w-3.5 rounded-full bg-white transition-transform', liveSimulation ? 'translate-x-5' : 'translate-x-0')} />
              </button>
            </div>
            <div className="pt-2 border-t border-white/5">
              <div className="text-[10px] uppercase tracking-widest text-text-muted mb-2">Historical Backtest</div>
              <div className="grid grid-cols-2 gap-2">
                <input 
                  type="date" 
                  value={historicalRange.start}
                  onChange={(e) => onRangeChange({ ...historicalRange, start: e.target.value })}
                  className="bg-black/40 border border-white/10 rounded-lg px-2 py-1.5 text-[10px] text-white focus:outline-none focus:border-accent/50" 
                />
                <input 
                  type="date" 
                  value={historicalRange.end}
                  onChange={(e) => onRangeChange({ ...historicalRange, end: e.target.value })}
                  className="bg-black/40 border border-white/10 rounded-lg px-2 py-1.5 text-[10px] text-white focus:outline-none focus:border-accent/50" 
                />
              </div>
              <button 
                onClick={() => onToggleLive(false)}
                className="w-full mt-2 py-1.5 rounded-lg border border-white/10 text-[9px] uppercase font-bold tracking-widest hover:bg-white/5 transition-colors"
              >
                Run Backtest
              </button>
            </div>
          </div>
        </Panel>

        <Panel title="Model parameters">
          <div className="space-y-3">
            <div>
              <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-text-muted">
                <span>Monte Carlo simulation days</span>
                <span className="font-mono text-white">{draftParams.monte.days}</span>
              </div>
              <input type="range" min="5" max="90" value={draftParams.monte.days} onChange={(e) => setDraftParams((p) => ({ ...p, monte: { ...p.monte, days: Number(e.target.value) } }))} className="w-full accent-[#38bdf8]" />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-text-muted">
                <span>Monte Carlo paths</span>
                <span className="font-mono text-white">{draftParams.monte.sims}</span>
              </div>
              <input type="range" min="500" max="10000" step="500" value={draftParams.monte.sims} onChange={(e) => setDraftParams((p) => ({ ...p, monte: { ...p.monte, sims: Number(e.target.value) } }))} className="w-full accent-[#38bdf8]" />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-text-muted">
                <span>Regression analysis range</span>
                <span className="font-mono text-white">{draftParams.regression.lookback}d</span>
              </div>
              <input type="range" min="20" max="365" value={draftParams.regression.lookback} onChange={(e) => setDraftParams((p) => ({ ...p, regression: { ...p.regression, lookback: Number(e.target.value) } }))} className="w-full accent-[#f59e0b]" />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-text-muted">
                <span>Regression forecast days</span>
                <span className="font-mono text-white">{draftParams.regression.forecast}d</span>
              </div>
              <input type="range" min="5" max="90" value={draftParams.regression.forecast} onChange={(e) => setDraftParams((p) => ({ ...p, regression: { ...p.regression, forecast: Number(e.target.value) } }))} className="w-full accent-[#f59e0b]" />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-text-muted">
                <span>Regression confidence</span>
                <span className="font-mono text-white">{draftParams.regression.confidence}%</span>
              </div>
              <input type="range" min="90" max="99" step="1" value={draftParams.regression.confidence} onChange={(e) => setDraftParams((p) => ({ ...p, regression: { ...p.regression, confidence: Number(e.target.value) } }))} className="w-full accent-[#f59e0b]" />
            </div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="mb-2 text-[10px] uppercase tracking-[0.2em] text-text-muted">GARCH filter</div>
              <div className="mb-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDraftParams((p) => ({ ...p, garch: { ...p.garch, rangeMode: 'chart' } }))}
                  className={cn('rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em]', draftParams.garch.rangeMode === 'chart' ? 'border-accent bg-accent/15 text-accent' : 'border-white/10 text-text-muted')}
                >
                  Use chart range
                </button>
                <button
                  type="button"
                  onClick={() => setDraftParams((p) => ({ ...p, garch: { ...p.garch, rangeMode: 'custom' } }))}
                  className={cn('rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em]', draftParams.garch.rangeMode === 'custom' ? 'border-accent bg-accent/15 text-accent' : 'border-white/10 text-text-muted')}
                >
                  Custom range
                </button>
              </div>
              {draftParams.garch.rangeMode === 'custom' ? (
                <div className="mb-2">
                  <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-text-muted">
                    <span>Lookback bars</span>
                    <span className="font-mono text-white">{draftParams.garch.lookback}</span>
                  </div>
                  <input type="range" min="30" max="365" step="5" value={draftParams.garch.lookback} onChange={(e) => setDraftParams((p) => ({ ...p, garch: { ...p.garch, lookback: Number(e.target.value) } }))} className="w-full accent-[#e879f9]" />
                </div>
              ) : null}
              <div className="mb-2">
                <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-text-muted">
                  <span>Omega</span>
                  <span className="font-mono text-white">{draftParams.garch.omega.toFixed(6)}</span>
                </div>
                <input type="range" min="0.000001" max="0.00005" step="0.000001" value={draftParams.garch.omega} onChange={(e) => setDraftParams((p) => ({ ...p, garch: { ...p.garch, omega: Number(e.target.value) } }))} className="w-full accent-[#e879f9]" />
              </div>
              <div className="mb-2">
                <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-text-muted">
                  <span>Alpha</span>
                  <span className="font-mono text-white">{draftParams.garch.alpha.toFixed(2)}</span>
                </div>
                <input type="range" min="0.05" max="0.4" step="0.01" value={draftParams.garch.alpha} onChange={(e) => setDraftParams((p) => ({ ...p, garch: { ...p.garch, alpha: Number(e.target.value) } }))} className="w-full accent-[#e879f9]" />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-text-muted">
                  <span>Beta</span>
                  <span className="font-mono text-white">{draftParams.garch.beta.toFixed(2)}</span>
                </div>
                <input type="range" min="0.5" max="0.98" step="0.01" value={draftParams.garch.beta} onChange={(e) => setDraftParams((p) => ({ ...p, garch: { ...p.garch, beta: Number(e.target.value) } }))} className="w-full accent-[#e879f9]" />
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const alpha = draftParams.garch.alpha
                const maxBeta = Math.max(0.5, 0.995 - alpha)
                const constrained: SharedQuantParams = {
                  ...draftParams,
                  garch: {
                    ...draftParams.garch,
                    beta: Math.min(draftParams.garch.beta, maxBeta),
                  },
                }
                onApplyQuantParams(constrained)
              }}
              className="w-full rounded-xl border border-accent/40 bg-accent/10 py-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-accent transition-colors hover:bg-accent/20"
            >
              Apply parameters to chart
            </button>
            <div className="text-[10px] text-text-muted">
              Active: regression {quantParams.regression.lookback}d/{quantParams.regression.forecast}d @ {quantParams.regression.confidence}% | GARCH {quantParams.garch.rangeMode === 'chart' ? 'chart range' : `${quantParams.garch.lookback} bars`}
            </div>
          </div>
        </Panel>

        <Panel title="Active overlays">
          <div className="space-y-2">
            {QUANT_MODELS.map((model) => (
              <div key={model.id} className="group flex items-start gap-3 rounded-2xl border border-white/10 bg-black/20 px-3 py-2 transition-colors hover:border-white/20">
                <div className="mt-1 h-2.5 w-2.5 rounded-full" style={{ backgroundColor: model.color }} />
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-semibold text-white">{model.label}</div>
                    <div className="relative">
                      <div className="peer p-1 cursor-help opacity-40 hover:opacity-100 transition-opacity">
                        <BookOpen size={10} className="text-accent" />
                      </div>
                      <div className="absolute bottom-full right-0 mb-2 w-48 p-2 bg-bg-elevated border border-white/10 rounded-lg text-[9px] text-text-secondary leading-relaxed opacity-0 pointer-events-none peer-hover:opacity-100 transition-opacity z-50 shadow-2xl">
                        {model.doc}
                      </div>
                    </div>
                  </div>
                  <div className="text-[10px] text-text-muted">{model.description}</div>
                </div>
              </div>
            ))}
            <div className="pt-2 text-[9px] text-text-disabled uppercase tracking-widest text-center italic">
              Toggle overlays in chart indicators
            </div>
          </div>
        </Panel>
      </div>

      <Panel title="Python coder" right={<div className="text-[11px] text-text-muted">Interactive research scratchpad</div>}>
        <PythonTerminal ticker={ticker} prices={data.priceHistory} />
      </Panel>
    </div>
  )
}

function AnalysisHeader({
  data,
  currentPrice,
  changePct,
  embedded,
}: {
  data: AnalysisData
  currentPrice: number
  changePct: number
  embedded: boolean
}) {
  const quote = data?.quote
  const preMarket = quote?.preMarketPrice ?? null
  const afterHours = quote?.afterHoursPrice ?? null
  const extendedPrice = afterHours ?? preMarket
  const extendedLabel = afterHours != null ? 'After-hours' : preMarket != null ? 'Pre-market' : null
  const extendedChangePct = extendedPrice != null && currentPrice ? ((extendedPrice - currentPrice) / currentPrice) * 100 : null

  return embedded ? (
    <header className="rounded-[24px] border border-white/10 bg-white/[0.03] p-4 shadow-[0_20px_50px_rgba(0,0,0,0.25)]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-text-muted">
            <span className="rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-accent">Live analysis</span>
            <span>{formatRelativeTime(new Date().toISOString())}</span>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <h1 className="text-3xl font-semibold tracking-tight text-white">{data.ticker}</h1>
            <div className="pb-0.5 text-base text-text-secondary">{data.companyName}</div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-text-muted">
            <span>{data.fundamental?.sector ?? 'Sector unavailable'}</span>
            <span>{data.fundamental?.industry ?? 'Industry unavailable'}</span>
          </div>
        </div>

        <div className={cn('grid gap-3', extendedLabel ? 'min-w-[360px] sm:grid-cols-4' : 'min-w-[280px] sm:grid-cols-3')}>
          <MetricTile label="Price" value={formatPrice(currentPrice)} />
          <MetricTile label="Move" value={`${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}%`} tone={changeColor(changePct)} />
          {extendedLabel && extendedPrice != null && (
            <MetricTile
              label={extendedLabel}
              value={`${formatPrice(extendedPrice)}${extendedChangePct != null ? ` (${extendedChangePct >= 0 ? '+' : ''}${extendedChangePct.toFixed(2)}%)` : ''}`}
              tone={extendedChangePct != null ? changeColor(extendedChangePct) : 'text-text-muted'}
            />
          )}
          <MetricTile label="Score" value={formatScore(data.multiFactorScore?.finalScore)} tone={scoreColor(data.multiFactorScore?.finalScore)} />
        </div>
      </div>
    </header>
  ) : (
    <header className="rounded-[30px] border border-white/10 bg-white/[0.03] p-6 shadow-[0_25px_80px_rgba(0,0,0,0.35)]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/dashboard" className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-text-muted transition-colors hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to dashboard
          </Link>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <h1 className="text-5xl font-semibold tracking-tight text-white">{data.ticker}</h1>
            <div className="pb-1 text-lg text-text-secondary">{data.companyName}</div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-text-muted">
            <span>{formatRelativeTime(new Date().toISOString())}</span>
            <span>{data.fundamental?.sector ?? 'Sector unavailable'}</span>
            <span>{data.fundamental?.industry ?? 'Industry unavailable'}</span>
          </div>
        </div>

        <div className={cn('grid gap-3', extendedLabel ? 'min-w-[420px] md:grid-cols-4' : 'min-w-[320px] md:grid-cols-3')}>
          <MetricTile label="Price" value={formatPrice(currentPrice)} />
          <MetricTile label="Move" value={`${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}%`} tone={changeColor(changePct)} />
          {extendedLabel && extendedPrice != null && (
            <MetricTile
              label={extendedLabel}
              value={`${formatPrice(extendedPrice)}${extendedChangePct != null ? ` (${extendedChangePct >= 0 ? '+' : ''}${extendedChangePct.toFixed(2)}%)` : ''}`}
              tone={extendedChangePct != null ? changeColor(extendedChangePct) : 'text-text-muted'}
            />
          )}
          <MetricTile label="Score" value={formatScore(data.multiFactorScore?.finalScore)} tone={scoreColor(data.multiFactorScore?.finalScore)} />
        </div>
      </div>
    </header>
  )
}

export function AnalysisWorkspace({ ticker, embedded = false, onTickerSelect }: AnalysisWorkspaceProps) {
  const normalizedTicker = ticker.trim().toUpperCase()
  const [activeTab, setActiveTab] = useState<TabId>('overview')
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<AnalysisData | null>(null)
  const [supplemental, setSupplemental] = useState<SupplementalData>(EMPTY_SUPPLEMENTAL)
  const [quantParams, setQuantParams] = useState<SharedQuantParams>(DEFAULT_SHARED_QUANT_PARAMS)
  const [isLiveSimulation, setIsLiveSimulation] = useState(true)
  const [historicalRange, setHistoricalRange] = useState<{ start: string; end: string }>({
    start: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    end: new Date().toISOString().split('T')[0],
  })

  useEffect(() => {
    setActiveTab('overview')
  }, [normalizedTicker])

  useEffect(() => {
    if (!normalizedTicker) {
      setData(null)
      setSupplemental(EMPTY_SUPPLEMENTAL)
      setLoading(false)
      return
    }

    let cancelled = false

    async function loadAll() {
      setLoading(true)

      const results = await Promise.allSettled([
        getAnalysis(normalizedTicker, 365),
        getFmpProfile(normalizedTicker),
        getFmpPeers(normalizedTicker),
        getFmpStockNews(normalizedTicker, 20),
        getNews({ ticker: normalizedTicker, limit: 20 }),
        getFmpOptionsChain(normalizedTicker),
        getFmpKeyMetrics(normalizedTicker),
        getFmpAnalystEstimates(normalizedTicker),
        getFmpUpgradesDowngrades(normalizedTicker),
        getFmpFinancialGrowth(normalizedTicker),
      ])

      if (cancelled) {
        return
      }

      const analysisPayload = results[0].status === 'fulfilled' ? results[0].value : null
      setData(analysisPayload)

      const nextSupplemental: SupplementalData = {
        profile: results[1].status === 'fulfilled' ? (Array.isArray(results[1].value) ? results[1].value[0] : results[1].value) : null,
        peers: results[2].status === 'fulfilled' ? asStringArray(results[2].value, 8) : [],
        fmpNews: results[3].status === 'fulfilled' ? asArray<any>(results[3].value) : [],
        internalNews: results[4].status === 'fulfilled' ? asArray<Article>(results[4].value) : [],
        optionsChain: results[5].status === 'fulfilled' ? asArray<any>(results[5].value) : [],
        keyMetrics: results[6].status === 'fulfilled' ? asArray<any>(results[6].value) : [],
        analystEstimates: results[7].status === 'fulfilled' ? asArray<any>(results[7].value) : [],
        upgradesDowngrades: results[8].status === 'fulfilled' ? asArray<any>(results[8].value) : [],
        financialGrowth: results[9].status === 'fulfilled' ? asArray<any>(results[9].value) : [],
      }

      if ((!Array.isArray(nextSupplemental.optionsChain) || nextSupplemental.optionsChain.length === 0) && analysisPayload?.quote?.price) {
        try {
          const garch = await getGarch(normalizedTicker)
          const synthetic = await getOptionChain({
            spot: Number(analysisPayload.quote.price),
            volatility: Math.max(garch.annualizedVol || 0.24, 0.12),
            daysToExpiry: [7, 30, 90],
            strikes: buildSyntheticStrikes(Number(analysisPayload.quote.price)),
            riskFreeRate: 0.045,
          })
          nextSupplemental.optionsChain = synthetic?.chains ?? []
        } catch {
          nextSupplemental.optionsChain = []
        }
      }

      if (!cancelled) {
        setSupplemental(nextSupplemental)
        setLoading(false)
      }
    }

    void loadAll()
    return () => {
      cancelled = true
    }
  }, [normalizedTicker])

  const currentPrice = data?.quote?.price ?? 0
  const changePct = data?.quote?.changePct ?? data?.quote?.changePercent ?? 0
  const shellClassName = embedded
    ? 'h-full overflow-y-auto bg-[radial-gradient(circle_at_top,rgba(45,212,191,0.12),transparent_40%),linear-gradient(180deg,#06101d,#050a14)] px-4 py-4 text-text-primary'
    : 'min-h-screen bg-[radial-gradient(circle_at_top,rgba(45,212,191,0.12),transparent_40%),linear-gradient(180deg,#06101d,#050a14)] px-6 py-8 text-text-primary'
  const loadingShellClassName = embedded
    ? 'h-full overflow-y-auto bg-[radial-gradient(circle_at_top,rgba(45,212,191,0.12),transparent_38%),linear-gradient(180deg,#06101d,#050a14)] px-4 py-4'
    : 'min-h-screen bg-[radial-gradient(circle_at_top,rgba(45,212,191,0.12),transparent_38%),linear-gradient(180deg,#06101d,#050a14)] px-6 py-8'
  const contentClassName = embedded ? 'mx-auto max-w-[1600px] space-y-4' : 'mx-auto max-w-[1600px] space-y-5'
  const tabsClassName = cn(
    'flex flex-wrap gap-2 rounded-[24px] border border-white/10 p-3',
    embedded ? 'sticky top-0 z-10 bg-[#091323]/95 backdrop-blur supports-[backdrop-filter]:bg-[#091323]/90' : 'bg-white/[0.03]',
  )

  if (loading && !data) {
    return (
      <div className={loadingShellClassName}>
        <div className={contentClassName}>
          <SkeletonBlock className={embedded ? 'h-20 w-full' : 'h-24 w-full'} />
          <SkeletonBlock className="h-14 w-full" />
          <SkeletonBlock className="h-[560px] w-full" />
        </div>
      </div>
    )
  }

  if (!normalizedTicker) {
    return (
      <div className={shellClassName}>
        <div className={embedded ? 'mx-auto max-w-[1200px]' : 'mx-auto max-w-[1200px] pt-4'}>
          <EmptyState title="Ticker required" body="Enter a ticker to load stock analysis." />
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className={shellClassName}>
        <div className="mx-auto max-w-[1200px]">
          <EmptyState title="Analysis unavailable" body={`No analysis payload was returned for ${normalizedTicker}.`} />
        </div>
      </div>
    )
  }

  return (
    <div className={shellClassName}>
      <div className={contentClassName}>
        <AnalysisHeader data={data} currentPrice={currentPrice} changePct={changePct} embedded={embedded} />

        <div className={tabsClassName}>
          {TABS.map((tab) => (
            <TabButton key={tab.id} active={activeTab === tab.id} label={tab.label} onClick={() => setActiveTab(tab.id)} />
          ))}
        </div>

        {activeTab === 'overview' ? <OverviewTab data={data} supplemental={supplemental} quantParams={quantParams} embedded={embedded} onTickerSelect={onTickerSelect} liveSimulation={isLiveSimulation} /> : null}

        {activeTab === 'technical' ? (
          <div className="space-y-4">
            <TechnicalChart technical={data.technical} />
            <div className="grid gap-4 lg:grid-cols-2">
              <TechnicalPanel t={data.technical} />
              <EntryExit data={data.entryExit} currentPrice={currentPrice} />
            </div>
          </div>
        ) : null}

        {activeTab === 'fundamentals' ? <FundamentalsTab data={data} supplemental={supplemental} /> : null}
        {activeTab === 'news' ? <NewsTab supplemental={supplemental} /> : null}
        {activeTab === 'options' ? <OptionsTab optionsChain={supplemental.optionsChain} /> : null}
        {activeTab === 'insider' ? <InsiderTab data={data} /> : null}
        {activeTab === 'signals' ? <SignalHistory signals={data.signals} /> : null}
        {activeTab === 'quant' ? (
          <QuantErrorBoundary>
            <QuantTab 
              ticker={normalizedTicker} 
              data={data} 
              quantParams={quantParams} 
              onApplyQuantParams={setQuantParams} 
              liveSimulation={isLiveSimulation} 
              onToggleLive={setIsLiveSimulation}
              historicalRange={historicalRange}
              onRangeChange={setHistoricalRange}
            />
          </QuantErrorBoundary>
        ) : null}
      </div>
    </div>
  )
}
