import type { EntryExitData } from '@/lib/api'
import { formatPrice, scoreColor } from '@/lib/utils'

interface Props {
  data: EntryExitData | null
  currentPrice?: number
}

export function EntryExit({ data, currentPrice }: Props) {
  if (!data) {
    return (
      <div className="bg-bg-card border border-border rounded-lg p-4 h-full flex items-center justify-center">
        <span className="text-xs text-text-muted">Entry/exit levels need technical data first</span>
      </div>
    )
  }

  const { entryPoints, exitTargets, riskReward, keyLevels, confidence, warnings } = data

  if (!entryPoints || !exitTargets) {
    return (
      <div className="bg-bg-card border border-border rounded-lg p-4 h-full flex items-center justify-center">
        <span className="text-xs text-text-muted">Entry/exit levels computing…</span>
      </div>
    )
  }

  const stopLoss = exitTargets.stopLoss
  const trailingStop = exitTargets.trailingStop
  const rrRatio = typeof riskReward?.ratio === 'number' ? riskReward.ratio : null
  const levels = keyLevels ?? ({} as Partial<EntryExitData['keyLevels']>)
  const confidencePct = typeof confidence === 'number' && Number.isFinite(confidence)
    ? (confidence * 100).toFixed(0)
    : '—'

  return (
    <div className="bg-bg-card border border-border rounded-lg p-4 h-full">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-medium text-text-secondary">Entry / Exit Strategy</h2>
        <span className="text-[10px] text-text-muted">
          Confidence: {confidencePct}%
        </span>
      </div>

      {/* Entry points */}
      <div className="mb-3">
        <div className="text-[10px] font-medium text-bullish mb-1.5">▲ ENTRY POINTS</div>
        <div className="space-y-1 text-xs">
          <LevelRow label="Aggressive" price={entryPoints.aggressive} current={currentPrice} />
          <LevelRow label="Moderate" price={entryPoints.moderate} current={currentPrice} />
          <LevelRow label="Conservative" price={entryPoints.conservative} current={currentPrice} />
        </div>
      </div>

      {/* Exit targets */}
      <div className="mb-3">
        <div className="text-[10px] font-medium text-accent mb-1.5">◆ PROFIT TARGETS</div>
        <div className="space-y-1 text-xs">
          <LevelRow label="T1 (Partial)" price={exitTargets.t1} current={currentPrice} />
          <LevelRow label="T2 (Main)" price={exitTargets.t2} current={currentPrice} />
          <LevelRow label="T3 (Full)" price={exitTargets.t3} current={currentPrice} />
        </div>
      </div>

      {/* Risk management */}
      <div className="mb-3">
        <div className="text-[10px] font-medium text-bearish mb-1.5">▼ RISK MANAGEMENT</div>
        <div className="space-y-1 text-xs">
          <LevelRow label="Stop Loss" price={stopLoss} current={currentPrice} />
          <LevelRow label="Trailing Stop" price={trailingStop} current={currentPrice} />
          <div className="flex justify-between">
            <span className="text-text-muted">Risk/Reward</span>
            <span className={`tabular-nums font-medium ${rrRatio == null ? 'text-text-muted' : rrRatio >= 2 ? 'text-bullish' : rrRatio >= 1.5 ? 'text-caution' : 'text-bearish'}`}>
              {rrRatio == null ? '—' : `1:${rrRatio.toFixed(1)}`}
            </span>
          </div>
        </div>
      </div>

      {/* Key levels */}
      <div className="pt-2 border-t border-border-subtle">
        <div className="text-[10px] font-medium text-text-muted mb-1.5">KEY LEVELS</div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[10px]">
          <div className="flex justify-between">
            <span className="text-text-muted">S1</span>
            <span className="tabular-nums">{formatPrice(levels.support1)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-text-muted">R1</span>
            <span className="tabular-nums">{formatPrice(levels.resistance1)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-text-muted">S2</span>
            <span className="tabular-nums">{formatPrice(levels.support2)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-text-muted">R2</span>
            <span className="tabular-nums">{formatPrice(levels.resistance2)}</span>
          </div>
        </div>
      </div>

      {/* Warnings */}
      {warnings?.length > 0 && (
        <div className="mt-3 pt-2 border-t border-border-subtle">
          {warnings.map((w, i) => (
            <div key={i} className="text-[10px] text-caution">⚠ {w}</div>
          ))}
        </div>
      )}
    </div>
  )
}

function LevelRow({ label, price, current }: { label: string; price?: number | null; current?: number }) {
  const hasPrice = typeof price === 'number' && Number.isFinite(price)
  const diff = hasPrice && current ? ((price - current) / current * 100) : null
  return (
    <div className="flex justify-between">
      <span className="text-text-muted">{label}</span>
      <span className="tabular-nums">
        {hasPrice ? formatPrice(price) : '—'}
        {diff != null && (
          <span className={`ml-1 text-[10px] ${diff >= 0 ? 'text-bullish/60' : 'text-bearish/60'}`}>
            ({diff >= 0 ? '+' : ''}{diff.toFixed(1)}%)
          </span>
        )}
      </span>
    </div>
  )
}
