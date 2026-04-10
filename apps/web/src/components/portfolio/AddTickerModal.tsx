'use client'

import { useState } from 'react'
import { X, Plus } from 'lucide-react'
import { formatPrice } from '@/lib/utils'

interface EntryPoint {
  price: string
  quantity: string
}

interface Props {
  onClose: () => void
}

export function AddTickerModal({ onClose }: Props) {
  const [ticker, setTicker] = useState('')
  const [name, setName] = useState('')
  const [entries, setEntries] = useState<EntryPoint[]>([{ price: '', quantity: '' }])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const addEntry = () => setEntries(prev => [...prev, { price: '', quantity: '' }])

  const removeEntry = (idx: number) =>
    setEntries(prev => prev.filter((_, i) => i !== idx))

  const updateEntry = (idx: number, field: keyof EntryPoint, value: string) =>
    setEntries(prev => prev.map((e, i) => (i === idx ? { ...e, [field]: value } : e)))

  const totalQty = entries.reduce((sum, e) => sum + (parseFloat(e.quantity) || 0), 0)
  const totalInvested = entries.reduce((sum, e) => {
    const p = parseFloat(e.price) || 0
    const q = parseFloat(e.quantity) || 0
    return sum + p * q
  }, 0)
  const avgCost = totalQty > 0 ? totalInvested / totalQty : 0

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ticker.trim()) { setError('Ticker is required'); return }
    if (totalQty <= 0) { setError('Enter at least one quantity'); return }
    if (avgCost <= 0) { setError('Enter at least one price'); return }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticker: ticker.toUpperCase().trim(),
          name: name.trim() || undefined,
          quantity: totalQty,
          avgCost,
          weight: 0.05,
        }),
      })
      if (!res.ok) {
        const data: unknown = await res.json().catch(() => ({}))
        const msg = data && typeof data === 'object' && 'message' in data
          ? String((data as Record<string, unknown>).message)
          : `Error ${res.status}`
        throw new Error(msg)
      }
      window.location.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add holding')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-bg-secondary border border-border rounded-xl w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="text-sm font-semibold text-text-primary">Add Holding</h2>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary transition-colors">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-medium text-text-muted mb-1.5 uppercase tracking-wide">
                Ticker *
              </label>
              <input
                type="text"
                value={ticker}
                onChange={e => setTicker(e.target.value.toUpperCase())}
                placeholder="NVDA"
                autoFocus
                className="w-full bg-bg-tertiary border border-border rounded-lg px-3 py-2 text-sm font-bold uppercase text-text-primary placeholder-text-muted focus:outline-none focus:border-accent transition-colors"
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium text-text-muted mb-1.5 uppercase tracking-wide">
                Company Name
              </label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Optional"
                className="w-full bg-bg-tertiary border border-border rounded-lg px-3 py-2 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent transition-colors"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-medium text-text-muted uppercase tracking-wide">
                Entry Points
              </span>
              <button
                type="button"
                onClick={addEntry}
                className="flex items-center gap-1 text-[10px] text-accent hover:text-accent/80 transition-colors"
              >
                <Plus size={12} />
                Add entry point
              </button>
            </div>
            <div className="space-y-2">
              {entries.map((entry, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <div className="flex-1 relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted text-xs pointer-events-none">
                      $
                    </span>
                    <input
                      type="number"
                      value={entry.price}
                      onChange={e => updateEntry(idx, 'price', e.target.value)}
                      placeholder="0.00"
                      min="0"
                      step="0.01"
                      className="w-full bg-bg-tertiary border border-border rounded-lg pl-6 pr-3 py-2 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent transition-colors tabular-nums"
                    />
                  </div>
                  <div className="flex-1">
                    <input
                      type="number"
                      value={entry.quantity}
                      onChange={e => updateEntry(idx, 'quantity', e.target.value)}
                      placeholder="Shares"
                      min="0"
                      step="1"
                      className="w-full bg-bg-tertiary border border-border rounded-lg px-3 py-2 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent transition-colors tabular-nums"
                    />
                  </div>
                  {entries.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeEntry(idx)}
                      className="flex-shrink-0 text-text-muted hover:text-bearish transition-colors"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {(totalQty > 0 || totalInvested > 0) && (
            <div className="bg-bg-tertiary rounded-lg px-4 py-3 grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-[10px] text-text-muted mb-0.5">Total Shares</div>
                <div className="text-sm font-semibold tabular-nums text-text-primary">
                  {totalQty.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-text-muted mb-0.5">Avg Cost</div>
                <div className="text-sm font-semibold tabular-nums text-text-primary">
                  {avgCost > 0 ? formatPrice(avgCost) : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-text-muted mb-0.5">Total Invested</div>
                <div className="text-sm font-semibold tabular-nums text-text-primary">
                  {totalInvested > 0 ? formatPrice(totalInvested) : '—'}
                </div>
              </div>
            </div>
          )}

          {error && <p className="text-xs text-bearish">{error}</p>}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 text-xs text-text-secondary bg-bg-tertiary border border-border rounded-lg hover:bg-bg-hover transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 px-4 py-2.5 text-xs font-semibold text-white bg-accent hover:bg-accent/90 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Adding…' : 'Add Holding'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
