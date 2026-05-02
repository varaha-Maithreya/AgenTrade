'use client'

import { useState, useEffect, useCallback } from 'react'
import { Plus, X, Search, TrendingUp, TrendingDown, AlertCircle, Target, ChevronDown, ChevronUp, Trash2 } from 'lucide-react'
import { AuthPrompt } from '@/components/auth/RequireAuth'
import { useAuth } from '@/components/auth/AuthProvider'
import { cn, formatPrice, formatScore, scoreColor, scoreBgColor, changeColor } from '@/lib/utils'
import { dispatchOpenWindow } from '@/lib/contexts/WorkspaceContext'
import { fetchAPI } from '@/lib/api'

interface WatchlistCompany {
  ticker:       string
  name:         string
  thesis?:      string
  targetPrice?: number
  addedAt:      string
}

interface WatchlistTheme {
  id:           string
  name:         string
  description?: string
  emoji?:       string
  companies:    WatchlistCompany[]
}

interface EntryExit {
  currentPrice: number
  entry?: { aggressive: number; moderate: number; conservative: number; reasoning: string }
  exit?:  { target1: number; target2: number; stopLoss: number; trailingStop: number; reasoning: string }
  riskReward?: { ratio: number; riskPct: number; rewardPct: number; positionSizing: string }
  confidence?: number
  warnings?:   string[]
}

// ─── EECell ────────────────────────────────────────────────────
function EECell({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="bg-[var(--bg-elevated)] rounded-sm px-2 py-1.5 text-center">
      <p className="text-[9px] text-[var(--text-muted)] mb-0.5">{label}</p>
      <p className={cn('text-[11px] font-bold num', color)}>{value}</p>
    </div>
  )
}

// ─── Add Stock Modal ───────────────────────────────────────────
function AddStockModal({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [ticker, setTicker]       = useState('')
  const [name, setName]           = useState('')
  const [thesis, setThesis]       = useState('')
  const [themeId, setThemeId]     = useState('')
  const [themes, setThemes]       = useState<WatchlistTheme[]>([])
  const [loading, setLoading]     = useState(false)
  const [error, setError]         = useState('')
  const [ee, setEe]               = useState<EntryExit | null>(null)
  const [eeLoading, setEeLoading] = useState(false)

  useEffect(() => {
    fetchAPI<WatchlistTheme[]>('/watchlist').then(d => setThemes(Array.isArray(d) ? d : [])).catch(() => {})
  }, [])

  const lookupEE = useCallback(async (t: string) => {
    if (!t) return
    setEeLoading(true)
    try {
      const data = await fetchAPI<EntryExit>('/watchlist/entry-exit/' + t.toUpperCase())
      setEe(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load entry/exit data')
    }
    setEeLoading(false)
  }, [])

  const handleTickerBlur = () => {
    if (ticker.length >= 1) lookupEE(ticker)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ticker.trim() || !name.trim()) { setError('Ticker and name are required'); return }
    setLoading(true)
    setError('')
    try {
      await fetchAPI('/watchlist/companies', {
        method: 'POST',
        body: JSON.stringify({
          ticker:      ticker.toUpperCase().trim(),
          name:        name.trim(),
          thesis:      thesis.trim() || undefined,
          themeId:     themeId || undefined,
          targetPrice: ee?.exit?.target1 || undefined,
        }),
      })
      onAdded()
    } catch {
      setError('Failed to add stock. Check ticker is valid.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px]"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-sm shadow-2xl w-full max-w-lg mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border)]">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Add to Watchlist</h2>
            <p className="text-[10px] text-[var(--text-muted)]">Entry & exit points are auto-calculated from technicals</p>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center rounded-sm hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Ticker + Name */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-medium text-[var(--text-muted)] mb-1">TICKER *</label>
              <input
                value={ticker}
                onChange={e => setTicker(e.target.value.toUpperCase())}
                onBlur={handleTickerBlur}
                placeholder="AAPL"
                className="w-full px-3 py-2 text-sm font-bold bg-[var(--bg-elevated)] border border-[var(--border)] rounded-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                required
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium text-[var(--text-muted)] mb-1">COMPANY NAME *</label>
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Apple Inc."
                className="w-full px-3 py-2 text-sm bg-[var(--bg-elevated)] border border-[var(--border)] rounded-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                required
              />
            </div>
          </div>

          {/* Theme */}
          <div>
            <label className="block text-[10px] font-medium text-[var(--text-muted)] mb-1">THEME (optional)</label>
            <select
              value={themeId}
              onChange={e => setThemeId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[var(--bg-elevated)] border border-[var(--border)] rounded-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            >
              <option value="">No theme — standalone</option>
              {themes.map(t => (
                <option key={t.id} value={t.id}>{t.emoji} {t.name}</option>
              ))}
            </select>
          </div>

          {/* Thesis */}
          <div>
            <label className="block text-[10px] font-medium text-[var(--text-muted)] mb-1">THESIS (optional)</label>
            <textarea
              value={thesis}
              onChange={e => setThesis(e.target.value)}
              placeholder="Why are you watching this stock? E.g. 'Exposure to AI data centers via NVDA supply chain'"
              rows={2}
              className="w-full px-3 py-2 text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)] resize-none"
            />
          </div>

          {/* Auto-calculated Entry/Exit */}
          {(eeLoading || ee) && (
            <div className="border border-[var(--border)] rounded-sm overflow-hidden">
              <div className="px-3 py-2 bg-[var(--bg-tertiary)] border-b border-[var(--border)]">
                <p className="text-[10px] font-semibold text-[var(--text-muted)]">AUTO-CALCULATED ENTRY / EXIT</p>
              </div>
              {eeLoading && (
                <div className="p-3 text-[11px] text-[var(--text-muted)]">Calculating from technicals...</div>
              )}
              {ee && !eeLoading && (
                <div className="p-3 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] text-[var(--text-muted)]">Current</span>
                    <span className="text-sm font-bold num text-[var(--text-primary)]">{formatPrice(ee.currentPrice)}</span>
                    {ee.confidence != null && (
                      <span className="text-[10px] text-[var(--accent)] ml-auto">{(ee.confidence * 100).toFixed(0)}% confidence</span>
                    )}
                  </div>
                  {ee.entry && (
                    <div className="grid grid-cols-3 gap-1.5">
                      <EECell label="Entry Agg."  value={formatPrice(ee.entry.aggressive)}   color="text-[var(--bullish)]" />
                      <EECell label="Entry Mod."  value={formatPrice(ee.entry.moderate)}     color="text-[var(--bullish)]" />
                      <EECell label="Entry Con."  value={formatPrice(ee.entry.conservative)} color="text-[var(--bullish)]" />
                    </div>
                  )}
                  {ee.exit && (
                    <div className="grid grid-cols-3 gap-1.5">
                      <EECell label="Target 1"   value={formatPrice(ee.exit.target1)}      color="text-[var(--bullish)]" />
                      <EECell label="Stop Loss"  value={formatPrice(ee.exit.stopLoss)}     color="text-[var(--bearish)]" />
                      <EECell label="Trail Stop" value={formatPrice(ee.exit.trailingStop)} color="text-[var(--caution)]" />
                    </div>
                  )}
                  {ee.riskReward && (
                    <div className="flex items-center gap-4 text-[10px] text-[var(--text-muted)]">
                      <span>R/R: <span className="font-bold text-[var(--bullish)] num">{ee.riskReward.ratio.toFixed(2)}x</span></span>
                      <span>Risk: <span className="text-[var(--bearish)] num">{ee.riskReward.riskPct.toFixed(1)}%</span></span>
                      <span>Reward: <span className="text-[var(--bullish)] num">{ee.riskReward.rewardPct.toFixed(1)}%</span></span>
                      <span className="ml-auto text-[var(--accent)]">{ee.riskReward.positionSizing}</span>
                    </div>
                  )}
                  {ee.warnings && ee.warnings.length > 0 && (
                    <div className="flex items-start gap-1.5 text-[10px] text-[var(--caution)]">
                      <AlertCircle className="w-3 h-3 mt-0.5 flex-shrink-0" />
                      <span>{ee.warnings[0]}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {error && <p className="text-[11px] text-[var(--bearish)]">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 text-[11px] font-semibold bg-[var(--accent)] text-white rounded-sm hover:bg-[var(--accent)]/80 disabled:opacity-50 transition-colors"
            >
              {loading ? 'Adding...' : <><Plus className="w-3.5 h-3.5" /> Add to Watchlist</>}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Watchlist Row ─────────────────────────────────────────────
function WatchlistRow({
  company,
  onRemove,
  onTickerClick,
}: {
  company: WatchlistCompany
  onRemove: (ticker: string) => void
  onTickerClick: (ticker: string) => void
}) {
  const [ee, setEe]           = useState<EntryExit | null>(null)
  const [expanded, setExp]    = useState(false)
  const [eeLoaded, setLoaded] = useState(false)
  const [error, setError]     = useState('')

  const loadEE = async () => {
    if (eeLoaded) { setExp(x => !x); return }
    try {
      const data = await fetchAPI<EntryExit>('/watchlist/entry-exit/' + company.ticker)
      setEe(data)
      setLoaded(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load entry/exit data')
    }
    setExp(true)
  }

  return (
    <div>
      <div className="flex items-center gap-3 px-4 py-2.5 hover:bg-[var(--bg-hover,var(--bg-elevated))] transition-colors">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <button
              onClick={() => onTickerClick(company.ticker)}
              className="text-xs font-bold text-[var(--accent)] hover:underline"
            >
              {company.ticker}
            </button>
            <span className="text-[11px] text-[var(--text-secondary)]">{company.name}</span>
          </div>
          {company.thesis && (
            <p className="text-[10px] text-[var(--text-muted)] mt-0.5 truncate">{company.thesis}</p>
          )}
        </div>

        {company.targetPrice != null && company.targetPrice > 0 && (
          <div className="text-center flex-shrink-0">
            <p className="text-[9px] text-[var(--text-muted)]">Target</p>
            <p className="text-[11px] font-bold text-[var(--bullish)] num">{formatPrice(company.targetPrice)}</p>
          </div>
        )}

        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            onClick={loadEE}
            className="flex items-center gap-1 px-2.5 py-1 text-[10px] font-medium border border-[var(--border)] rounded-sm text-[var(--text-muted)] hover:text-[var(--accent)] hover:border-[var(--accent)] transition-colors"
          >
            <Target className="w-3 h-3" /> Entry/Exit
            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
          <button
            onClick={() => onRemove(company.ticker)}
            className="w-6 h-6 flex items-center justify-center rounded-sm text-[var(--text-muted)] hover:text-[var(--bearish)] hover:bg-[var(--bearish)]/10 transition-colors"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Expanded EE panel */}
      {expanded && (
        <div className="px-4 pb-3 border-b border-[var(--border)]">
          {error && <p className="text-[11px] text-[var(--bearish)] py-2">{error}</p>}
          {!error && !eeLoaded && <p className="text-[11px] text-[var(--text-muted)] py-2">Loading entry/exit data...</p>}
          {ee && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-[10px] text-[var(--text-muted)]">Current price</span>
                <span className="text-sm font-bold num text-[var(--text-primary)]">{formatPrice(ee.currentPrice)}</span>
                {ee.confidence != null && (
                  <span className="text-[10px] text-[var(--accent)] ml-auto">{(ee.confidence * 100).toFixed(0)}% confidence</span>
                )}
              </div>
              {ee.entry && (
                <div className="grid grid-cols-3 gap-2">
                  <EECell label="Entry Aggressive"   value={formatPrice(ee.entry.aggressive)}   color="text-[var(--bullish)]" />
                  <EECell label="Entry Moderate"     value={formatPrice(ee.entry.moderate)}     color="text-[var(--bullish)]" />
                  <EECell label="Entry Conservative" value={formatPrice(ee.entry.conservative)} color="text-[var(--bullish)]" />
                </div>
              )}
              {ee.exit && (
                <div className="grid grid-cols-4 gap-2">
                  <EECell label="Target 1"   value={formatPrice(ee.exit.target1)}       color="text-[var(--bullish)]" />
                  <EECell label="Target 2"   value={formatPrice(ee.exit.target2 ?? 0)}  color="text-[var(--bullish)]" />
                  <EECell label="Stop Loss"  value={formatPrice(ee.exit.stopLoss)}      color="text-[var(--bearish)]" />
                  <EECell label="Trail Stop" value={formatPrice(ee.exit.trailingStop)}  color="text-[var(--caution)]" />
                </div>
              )}
              {ee.riskReward && (
                <div className="flex items-center gap-4 text-[10px] text-[var(--text-muted)]">
                  <span>R/R: <span className="font-bold text-[var(--bullish)] num">{ee.riskReward.ratio.toFixed(2)}x</span></span>
                  <span>Risk: <span className="text-[var(--bearish)] num">{ee.riskReward.riskPct.toFixed(1)}%</span></span>
                  <span>Upside: <span className="text-[var(--bullish)] num">{ee.riskReward.rewardPct.toFixed(1)}%</span></span>
                  <span className="text-[var(--accent)] ml-auto">{ee.riskReward.positionSizing}</span>
                </div>
              )}
              {ee.entry?.reasoning && (
                <p className="text-[10px] text-[var(--text-muted)] italic">{ee.entry.reasoning}</p>
              )}
              {ee.warnings && ee.warnings.length > 0 && (
                <div className="flex items-start gap-1.5 text-[10px] text-[var(--caution)]">
                  <AlertCircle className="w-3 h-3 mt-0.5 flex-shrink-0" />
                  <span>{ee.warnings.join(' · ')}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ─── WatchlistWindow ───────────────────────────────────────────
export function WatchlistWindow() {
  const { user, loading: authLoading } = useAuth()
  const [themes, setThemes]   = useState<WatchlistTheme[]>([])
  const [loading, setLoading] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const [error, setError]     = useState('')

  const loadThemes = useCallback(async () => {
    if (!user) {
      setThemes([])
      setError('')
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      const data = await fetchAPI<WatchlistTheme[]>('/watchlist')
      setThemes(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load themes')
    }
    setLoading(false)
  }, [user])

  useEffect(() => {
    if (authLoading) return
    void loadThemes()
  }, [authLoading, loadThemes])

  const handleRemove = async (ticker: string) => {
    if (!confirm('Remove ' + ticker + ' from watchlist?')) return
    try {
      await fetchAPI('/watchlist/companies/' + ticker, { method: 'DELETE' })
      loadThemes()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove stock')
    }
  }

  const handleAdded = () => {
    setShowAdd(false)
    loadThemes()
  }

  const handleTickerClick = (ticker: string) => {
    dispatchOpenWindow('ANALYSIS', `Analysis: ${ticker}`, { ticker })
  }

  const totalStocks = themes.reduce((s, t) => s + t.companies.length, 0)

  if (authLoading) {
    return (
      <div className="h-full flex items-center justify-center bg-bg-base">
        <div className="text-[10px] text-text-muted uppercase tracking-widest animate-pulse">Loading Watchlist...</div>
      </div>
    )
  }

  if (!user) {
    return <AuthPrompt feature="watchlist" />
  }

  return (
    <div className="h-full flex flex-col bg-bg-base overflow-hidden">
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold text-[var(--text-primary)]">Watchlist</h1>
            <p className="text-xs text-[var(--text-muted)]">{themes.length} themes · {totalStocks} stocks · entry/exit auto-calculated</p>
          </div>
          <button
            onClick={() => setShowAdd(true)}
            className="flex items-center gap-2 px-4 py-2 text-[11px] font-semibold bg-[var(--accent)] text-white rounded-sm hover:bg-[var(--accent)]/80 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add Stock
          </button>
        </div>

        {/* Error */}
        {error && <p className="text-[11px] text-[var(--bearish)]">{error}</p>}

        {/* Loading */}
        {loading && (
          <div className="flex flex-col gap-3">
            {[1, 2].map(i => (
              <div key={i} className="h-32 bg-[var(--bg-card,var(--bg-secondary))] border border-[var(--border)] rounded-sm animate-pulse" />
            ))}
          </div>
        )}

        {/* Empty state */}
        {!loading && themes.length === 0 && (
          <div className="bg-[var(--bg-card,var(--bg-secondary))] border border-[var(--border)] rounded-sm p-8 text-center">
            <p className="text-sm text-[var(--text-muted)] mb-4">Your watchlist is empty.</p>
            <button
              onClick={() => setShowAdd(true)}
              className="flex items-center gap-2 mx-auto px-4 py-2 text-[11px] font-semibold bg-[var(--accent)] text-white rounded-sm hover:bg-[var(--accent)]/80 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Add your first stock
            </button>
          </div>
        )}

        {/* Themes */}
        {!loading && themes.length > 0 && (
          <div className="space-y-4">
            {themes.map(theme => (
              <div key={theme.id} className="bg-[var(--bg-card,var(--bg-secondary))] border border-[var(--border)] rounded-sm overflow-hidden">
                {/* Theme header */}
                <div className="px-4 py-3 border-b border-[var(--border)] flex items-center gap-2 bg-[var(--bg-secondary)]">
                  <span className="text-base">{theme.emoji || '📋'}</span>
                  <div className="flex-1">
                    <h2 className="text-sm font-medium text-[var(--text-primary)]">{theme.name}</h2>
                    {theme.description && (
                      <p className="text-[10px] text-[var(--text-muted)]">{theme.description}</p>
                    )}
                  </div>
                  <span className="text-[10px] text-[var(--text-muted)]">{theme.companies.length} stocks</span>
                </div>

                {/* Companies */}
                {theme.companies.length === 0 ? (
                  <p className="px-4 py-3 text-[11px] text-[var(--text-muted)]">No stocks in this theme yet.</p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle,var(--border))]">
                    {theme.companies.map(c => (
                      <WatchlistRow
                        key={c.ticker}
                        company={c}
                        onRemove={handleRemove}
                        onTickerClick={handleTickerClick}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal */}
      {showAdd && <AddStockModal onClose={() => setShowAdd(false)} onAdded={handleAdded} />}
    </div>
  )
}
