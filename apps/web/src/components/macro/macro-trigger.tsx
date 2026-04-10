'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Zap, Plus } from 'lucide-react'

const PRESET_EVENTS = [
  { title: 'Fed raises interest rates', eventType: 'rate_hike', severity: 'high' },
  { title: 'US inflation data released', eventType: 'inflation_data', severity: 'high' },
  { title: 'Major bank earnings beat', eventType: 'earnings', severity: 'medium' },
  { title: 'Geopolitical conflict escalation', eventType: 'geopolitical', severity: 'critical' },
]

export function MacroTrigger() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [detecting, setDetecting] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ title: '', eventType: 'macro', severity: 'high' })
  const [error, setError] = useState<string | null>(null)

  async function autoDetect() {
    setDetecting(true)
    setError(null)
    try {
      const res = await fetch('/api/macro/auto-detect', { method: 'POST' })
      if (!res.ok) {
        const txt = await res.text()
        throw new Error(txt || `HTTP ${res.status}`)
      }
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to auto-detect')
    } finally {
      setDetecting(false)
    }
  }

  async function submitManual(e: React.FormEvent) {
    e.preventDefault()
    if (!form.title.trim()) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/macro/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (!res.ok) throw new Error(await res.text() || `HTTP ${res.status}`)
      setShowForm(false)
      setForm({ title: '', eventType: 'macro', severity: 'high' })
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create analysis')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex gap-2">
        <button
          onClick={autoDetect}
          disabled={detecting}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-accent text-white text-xs font-medium rounded-md hover:bg-accent/80 disabled:opacity-50 transition-colors"
        >
          {detecting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
          Auto-Detect
        </button>
        <button
          onClick={() => setShowForm(s => !s)}
          className="flex items-center gap-1.5 px-3 py-1.5 border border-border text-xs text-text-secondary rounded-md hover:bg-bg-hover transition-colors"
        >
          <Plus className="w-3 h-3" />
          Manual
        </button>
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      {showForm && (
        <form onSubmit={submitManual} className="bg-bg-card border border-border rounded-lg p-4 space-y-3 w-80">
          <p className="text-xs font-medium text-text-primary">Trigger Macro Analysis</p>

          {/* Quick presets */}
          <div className="flex flex-wrap gap-1">
            {PRESET_EVENTS.map(p => (
              <button
                key={p.eventType}
                type="button"
                onClick={() => setForm({ title: p.title, eventType: p.eventType, severity: p.severity })}
                className="text-[10px] px-2 py-1 rounded bg-bg-secondary border border-border hover:border-accent/50 text-text-muted transition-colors"
              >
                {p.title.slice(0, 25)}…
              </button>
            ))}
          </div>

          <div>
            <label className="text-[10px] text-text-muted block mb-1">Event Title</label>
            <input
              value={form.title}
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              placeholder="e.g. Fed raises rates by 25bps"
              required
              className="w-full bg-bg-secondary border border-border rounded px-2.5 py-1.5 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-text-muted block mb-1">Type</label>
              <select
                value={form.eventType}
                onChange={e => setForm(f => ({ ...f, eventType: e.target.value }))}
                className="w-full bg-bg-secondary border border-border rounded px-2 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent"
              >
                <option value="rate_hike">Rate Hike</option>
                <option value="rate_cut">Rate Cut</option>
                <option value="inflation_data">Inflation Data</option>
                <option value="earnings">Earnings</option>
                <option value="geopolitical">Geopolitical</option>
                <option value="macro">Macro</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-text-muted block mb-1">Severity</label>
              <select
                value={form.severity}
                onChange={e => setForm(f => ({ ...f, severity: e.target.value }))}
                className="w-full bg-bg-secondary border border-border rounded px-2 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !form.title.trim()}
            className="w-full bg-accent text-white text-xs py-1.5 rounded hover:bg-accent/80 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
          >
            {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Analyze'}
          </button>
        </form>
      )}
    </div>
  )
}
