import type { MultiFactorEntry } from '@/lib/api'
import Link from 'next/link'
import { formatScore, scoreColor, scoreBgColor } from '@/lib/utils'
import { TrendingUp } from 'lucide-react'

interface Props {
  entries: MultiFactorEntry[]
}

export function TopMovers({ entries }: Props) {
  return (
    <div className="bg-bg-card border border-border rounded-lg">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-3.5 h-3.5 text-accent" />
          <h2 className="text-sm font-medium text-text-secondary">Top Multi-Factor</h2>
        </div>
        <Link href="/screener" className="text-xs text-accent hover:text-accent-hover">
          Full screener →
        </Link>
      </div>

      {/* Table header */}
      <div className="grid grid-cols-12 gap-2 px-4 py-2 text-[10px] font-medium text-text-muted border-b border-border-subtle">
        <div className="col-span-1">#</div>
        <div className="col-span-3">TICKER</div>
        <div className="col-span-4">NAME</div>
        <div className="col-span-2 text-right">SCORE</div>
        <div className="col-span-2 text-right">SIGNAL</div>
      </div>

      {/* Table rows */}
      <div className="divide-y divide-border-subtle max-h-80 overflow-y-auto">
        {entries.map((entry, i) => (
          <Link
            key={entry.ticker}
            href={`/analysis/${entry.ticker}`}
            className="grid grid-cols-12 gap-2 px-4 py-2 text-xs hover:bg-bg-hover transition-colors items-center"
          >
            <div className="col-span-1 text-text-muted tabular-nums">{i + 1}</div>
            <div className="col-span-3 font-bold text-accent">{entry.ticker}</div>
            <div className="col-span-4 text-text-secondary truncate">{entry.companyName}</div>
            <div className={`col-span-2 text-right font-bold tabular-nums ${scoreColor(entry.finalScore)}`}>
              {formatScore(entry.finalScore)}
            </div>
            <div className="col-span-2 text-right">
              <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${scoreBgColor(entry.finalScore)}`}>
                {entry.label}
              </span>
            </div>
          </Link>
        ))}
        {entries.length === 0 && (
          <div className="px-4 py-6 text-center text-xs text-text-muted">
            Multi-factor scores compute daily at 8pm
          </div>
        )}
      </div>
    </div>
  )
}
