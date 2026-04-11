import type { TechnicalAnalysis } from '@/lib/api'
import { scoreColor, formatScore } from '@/lib/utils'

interface Props {
  t: TechnicalAnalysis | null
}

export function TechnicalPanel({ t }: Props) {
  if (!t) {
    return (
      <div className="bg-bg-card border border-border rounded-lg p-4 h-full flex items-center justify-center">
        <span className="text-xs text-text-muted">Technical analysis requires 20+ days of price data</span>
      </div>
    )
  }

  return (
    <div className="bg-bg-card border border-border rounded-lg p-4 h-full">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-medium text-text-secondary">Technical Analysis</h2>
        <span className={`text-xs font-medium px-2 py-0.5 rounded ${
          t.technicalLabel === 'strong_buy' || t.technicalLabel === 'buy' ? 'bg-bullish/15 text-bullish' :
          t.technicalLabel === 'neutral' ? 'bg-caution/15 text-caution' :
          'bg-bearish/15 text-bearish'
        }`}>
          {t.technicalLabel.toUpperCase()}
        </span>
      </div>

      {/* Score */}
      <div className="text-center mb-4">
        <div className={`text-3xl font-bold tabular-nums ${scoreColor(t.technicalScore)}`}>
          {formatScore(t.technicalScore)}
        </div>
      </div>

      {/* Indicators */}
      <div className="space-y-2">
        {/* RSI */}
        <Indicator label="RSI (14)" value={t.rsi14?.toFixed(1) ?? 'N/A'} status={
          t.rsi14 > 70 ? 'overbought' : t.rsi14 < 30 ? 'oversold' : 'neutral'
        } />

        {/* MACD */}
        <div className="flex items-center justify-between text-sm p-2 rounded bg-bg-primary border border-border">
          <span className="text-text-muted">MACD</span>
          <div className="flex items-center gap-2">
            <span className={`tabular-nums ${t.macdHistogram >= 0 ? 'text-bullish' : 'text-bearish'}`}>
              {t.macdLine?.toFixed(2) ?? '0.00'}
            </span>
            <span className="text-text-muted text-[10px]">sig: {t.macdSignal?.toFixed(2) ?? '0.00'}</span>
          </div>
        </div>

        {/* SMA Cross */}
        <div className="flex items-center justify-between text-sm p-2 rounded bg-bg-primary border border-border">
          <span className="text-text-muted">SMA 20 / 50</span>
          <span className="tabular-nums">
            {t.sma20?.toFixed(2) ?? '0.00'} / {t.sma50?.toFixed(2) ?? '0.00'}
          </span>
        </div>

        {/* Bollinger */}
        <div className="flex items-center justify-between text-sm p-2 rounded bg-bg-primary border border-border">
          <span className="text-text-muted">Bollinger</span>
          <span className="tabular-nums text-[10px]">
            {t.bollingerLower?.toFixed(2) ?? '0.00'} — {t.bollingerUpper?.toFixed(2) ?? '0.00'}
          </span>
        </div>

        {/* Volume Ratio */}
        <Indicator label="Volume Ratio" value={(t.volumeRatio?.toFixed(2) ?? '1.00') + 'x'} status={
          t.volumeRatio > 1.5 ? 'high' : t.volumeRatio < 0.5 ? 'low' : 'neutral'
        } />

        {/* Candle Pattern */}
        {t.candlePattern && t.candlePattern !== 'none' && (
          <div className="flex items-center justify-between text-xs">
            <span className="text-text-muted">Pattern</span>
            <span className={`font-medium ${
              ['hammer', 'engulfing_bull', 'strong_bull'].includes(t.candlePattern) ? 'text-bullish' :
              ['shooter', 'engulfing_bear', 'strong_bear'].includes(t.candlePattern) ? 'text-bearish' :
              'text-caution'
            }`}>
              {t.candlePattern.replace(/_/g, ' ')}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

function Indicator({ label, value, status }: { label: string; value: string; status: string }) {
  const color = status === 'overbought' || status === 'high' ? 'text-caution' :
                status === 'oversold' || status === 'low' ? 'text-bearish' :
                'text-text-primary'
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="text-text-muted">{label}</span>
      <div className="flex items-center gap-2">
        <span className={`tabular-nums font-medium ${color}`}>{value}</span>
        {status !== 'neutral' && (
          <span className={`text-[10px] px-1 py-0.5 rounded ${
            status === 'overbought' ? 'bg-caution/15 text-caution' :
            status === 'oversold' ? 'bg-bearish/15 text-bearish' :
            status === 'high' ? 'bg-caution/15 text-caution' :
            'bg-info/15 text-info'
          }`}>
            {status}
          </span>
        )}
      </div>
    </div>
  )
}
