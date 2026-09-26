'use client'

import useSWR from 'swr'
import { swrFetcher, RiskDashboard, calculatePositionSize, type PositionSizeResult, PortfolioHolding, getCorrelation, type CorrelationMatrix } from '@/lib/api'
import { useState } from 'react'
import { ShieldAlert, TrendingDown, Target, AlertTriangle, BarChart3, Layers, Loader2 } from 'lucide-react'
import { CorrelationMatrix as CorrelationMatrixComponent } from '@/components/risk/correlation-matrix'
import { SectorPieChart } from '@/components/risk/sector-pie'
import { ConcentrationBars } from '@/components/risk/concentration-bars'

function RiskGauge({ score, level }: { score: number; level: string }) {
  const color = score >= 70 ? 'text-bullish' : score >= 40 ? 'text-caution' : 'text-bearish'
  return (
    <div className="flex items-center gap-4">
      <div className="relative w-24 h-24">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeWidth="6" className="text-border" />
          <circle
            cx="50" cy="50" r="42" fill="none" strokeWidth="6"
            className={color}
            stroke="currentColor"
            strokeDasharray={`${Math.max(0, Math.min(100, score)) * 2.639} 263.9`}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={`text-xl font-bold ${color}`}>{score}</span>
        </div>
      </div>
      <div>
        <p className={`text-lg font-semibold ${color}`}>{level} Risk</p>
        <p className="text-xs text-text-muted">Portfolio Health Score</p>
      </div>
    </div>
  )
}

function MetricCard({ label, value, unit, desc }: { label: string; value: number; unit?: string; desc?: string }) {
  return (
    <div className="bg-bg-secondary rounded-lg border border-border p-3">
      <p className="text-xs text-text-muted mb-1">{label}</p>
      <p className="text-lg font-semibold text-text-primary">{value}{unit || '%'}</p>
      {desc && <p className="text-xs text-text-muted mt-0.5">{desc}</p>}
    </div>
  )
}

function PositionSizer() {
  const [form, setForm] = useState({ ticker: '', entryPrice: '', stopLoss: '', portfolioValue: '' })
  const [result, setResult] = useState<PositionSizeResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleCalc(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (!form.ticker.trim() || !(Number(form.entryPrice) > 0) || !(Number(form.stopLoss) > 0) || !(Number(form.portfolioValue) > 0)) {
      setResult(null)
      setError('Enter a ticker and positive entry, stop loss and portfolio values.')
      return
    }
    setLoading(true)
    try {
      const res = await calculatePositionSize({
        ticker: form.ticker,
        entryPrice: Number(form.entryPrice),
        stopLoss: Number(form.stopLoss),
        portfolioValue: Number(form.portfolioValue),
      })
      setResult(res)
    } catch (err) {
      setResult(null)
      setError(err instanceof Error ? err.message : 'Position size calculation failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-bg-secondary rounded-lg border border-border p-4">
      <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
        <Target className="w-4 h-4 text-accent" />
        Position Size Calculator
      </h3>
      <form onSubmit={handleCalc} className="grid grid-cols-4 gap-2 mb-3">
        <input placeholder="Ticker" value={form.ticker} onChange={e => setForm(f => ({ ...f, ticker: e.target.value }))}
          className="bg-bg-primary border border-border rounded px-2 py-1.5 text-xs text-text-primary" />
        <input placeholder="Entry $" type="number" step="0.01" value={form.entryPrice} onChange={e => setForm(f => ({ ...f, entryPrice: e.target.value }))}
          className="bg-bg-primary border border-border rounded px-2 py-1.5 text-xs text-text-primary" />
        <input placeholder="Stop Loss $" type="number" step="0.01" value={form.stopLoss} onChange={e => setForm(f => ({ ...f, stopLoss: e.target.value }))}
          className="bg-bg-primary border border-border rounded px-2 py-1.5 text-xs text-text-primary" />
        <input placeholder="Portfolio $" type="number" value={form.portfolioValue} onChange={e => setForm(f => ({ ...f, portfolioValue: e.target.value }))}
          className="bg-bg-primary border border-border rounded px-2 py-1.5 text-xs text-text-primary" />
      </form>
      <button onClick={handleCalc} disabled={loading}
        className="text-xs px-3 py-1.5 bg-accent text-white rounded hover:bg-accent/80 disabled:opacity-40">
        Calculate
      </button>
      {error && <p className="mt-2 text-xs text-bearish">{error}</p>}
      {result && (
        <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
          <div><span className="text-text-muted">Shares:</span> <span className="text-text-primary font-medium">{result.shares}</span></div>
          <div><span className="text-text-muted">Size:</span> <span className="text-text-primary font-medium">${result.positionSize?.toLocaleString()}</span></div>
          <div><span className="text-text-muted">% Port:</span> <span className="text-text-primary font-medium">{(result.portfolioPercent * 100).toFixed(1)}%</span></div>
          <div><span className="text-text-muted">Risk $:</span> <span className="text-bearish font-medium">${result.riskAmount?.toFixed(0)}</span></div>
          {(result.kellyFraction ?? 0) > 0 && (
            <div className="col-span-4"><span className="text-text-muted">Kelly Fraction:</span> <span className="text-accent font-medium">{((result.kellyFraction ?? 0) * 100).toFixed(1)}%</span></div>
          )}
          {result.warnings?.map((w: string, i: number) => (
            <div key={i} className="col-span-4 text-caution">{w}</div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function RiskPage() {
  const { data: risk } = useSWR<RiskDashboard>('/api/risk', swrFetcher, { refreshInterval: 60000 })
  const { data: portfolio } = useSWR<PortfolioHolding[]>('/api/portfolio', swrFetcher)
  
  const portfolioTickers = portfolio?.map(h => h.ticker) || []
  const { data: correlationData } = useSWR<CorrelationMatrix>(
    portfolioTickers.length >= 2 ? () => getCorrelation(portfolioTickers) : null,
    { refreshInterval: 60000 }
  )

  if (!risk) {
    return <div className="p-6 text-text-muted">Loading risk dashboard...</div>
  }

  const holdings = portfolio?.map(h => ({ ticker: h.ticker, weight: h.weight })) || []

  return (
    <div className="p-6 space-y-6 overflow-y-auto">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-text-primary flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-accent" />
          Risk Management
        </h1>
      </div>

      {/* Risk Score + Core Metrics */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-3 bg-bg-secondary rounded-lg border border-border p-4 flex items-center justify-center">
          <RiskGauge score={risk.riskScore} level={risk.riskLevel} />
        </div>
        <div className="col-span-9 grid grid-cols-4 gap-3">
          <MetricCard label="Annualized Vol" value={risk.metrics.annualizedVolatility} desc="Yearly standard deviation" />
          <MetricCard label="VaR 95%" value={risk.metrics.var95} desc="1-day worst loss (95% conf)" />
          <MetricCard label="CVaR 95%" value={risk.metrics.cvar95} desc="Expected shortfall" />
          <MetricCard label="Max Drawdown" value={risk.metrics.maxDrawdown} desc="Peak-to-trough decline" />
          <MetricCard label="Sharpe Ratio" value={risk.metrics.sharpe} unit="" desc="Risk-adjusted return" />
          <MetricCard label="Sortino Ratio" value={risk.metrics.sortino} unit="" desc="Downside-adjusted" />
          <MetricCard label="VaR 99%" value={risk.metrics.var99} desc="Tail risk (99% conf)" />
          <MetricCard label="Daily Vol" value={risk.metrics.dailyVolatility} desc="Daily return volatility" />
        </div>
      </div>

      {/* Concentration + Sector + Correlation */}
      <div className="grid grid-cols-3 gap-4">
        {/* Concentration */}
        <div className="bg-bg-secondary rounded-lg border border-border p-4">
          <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
            <Layers className="w-4 h-4 text-accent" />
            Concentration Risk
          </h3>
          <ConcentrationBars holdings={holdings} />
          <div className="mt-4 space-y-2 text-xs border-t border-border pt-4">
            <div className="flex justify-between">
              <span className="text-text-muted">Top 3 Weight</span>
              <span className="text-text-primary">{risk.concentration.top3Weight}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">HHI Index</span>
              <span className="text-text-primary">{risk.concentration.hhi}</span>
            </div>
          </div>
        </div>

        {/* Sector Exposure */}
        <div className="bg-bg-secondary rounded-lg border border-border p-4">
          <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-accent" />
            Sector Exposure
          </h3>
          <SectorPieChart data={risk.sectorExposure} />
        </div>

        {/* Correlation Risk */}
        <div className="bg-bg-secondary rounded-lg border border-border p-4">
          <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
            <TrendingDown className="w-4 h-4 text-accent" />
            Correlation Matrix
          </h3>
          <CorrelationMatrixComponent 
            tickers={correlationData?.tickers || portfolioTickers} 
            matrix={correlationData?.matrix || []} 
          />
          <div className="mt-4 space-y-2 text-xs border-t border-border pt-4">
            <div className="flex justify-between">
              <span className="text-text-muted">Avg Correlation</span>
              <span className="text-text-primary">{risk.correlationRisk.avgPairwiseCorrelation}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Diversification</span>
              <span className={risk.correlationRisk.diversificationLevel === 'POOR' ? 'text-bearish' : risk.correlationRisk.diversificationLevel === 'MODERATE' ? 'text-caution' : 'text-bullish'}>
                {risk.correlationRisk.diversificationLevel}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Stress Tests */}
      <div className="bg-bg-secondary rounded-lg border border-border p-4">
        <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-caution" />
          Stress Tests
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-text-muted text-xs border-b border-border">
                <th className="text-left py-2">Scenario</th>
                <th className="text-right py-2">Market Impact</th>
                <th className="text-right py-2">Est. Portfolio Loss</th>
                <th className="text-right py-2">Est. Recovery (days)</th>
                <th className="text-right py-2">Worst Historical</th>
              </tr>
            </thead>
            <tbody>
              {risk.stressTests.map(s => (
                <tr key={s.name} className="border-b border-border/50">
                  <td className="py-2 text-text-primary">{s.name}</td>
                  <td className="py-2 text-right text-bearish">{s.impact}%</td>
                  <td className="py-2 text-right text-bearish">{s.estimatedLoss}%</td>
                  <td className="py-2 text-right text-text-muted">{s.recoveryDays}d</td>
                  <td className="py-2 text-right text-bearish">{s.worstHistorical}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Position Sizer */}
      <PositionSizer />

      {/* Recommendations */}
      <div className="bg-bg-secondary rounded-lg border border-border p-4">
        <h3 className="text-sm font-semibold text-text-primary mb-3">Recommendations</h3>
        <ul className="space-y-2">
          {risk.recommendations.map((r, i) => (
            <li key={i} className="text-sm text-text-secondary flex gap-2">
              <span className="text-accent">•</span>
              {r}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
