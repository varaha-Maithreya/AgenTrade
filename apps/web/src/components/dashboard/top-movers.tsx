import type { MultiFactorEntry } from '@/lib/api'
import Link from 'next/link'
import { formatScore, scoreColor, scoreBgColor } from '@/lib/utils'
import { TrendingUp } from 'lucide-react'

interface Props {
  entries: MultiFactorEntry[]
}

import { clsx } from 'clsx'

export function TopMovers({ entries }: Props) {
  return (
    <div className="flex flex-col h-full bg-bg-base overflow-hidden">
      {/* Table header - High Density */}
      <div className="grid grid-cols-12 gap-2 px-3 py-1.5 text-[9px] font-black text-text-muted bg-bg-secondary/40 border-b border-border-subtle uppercase tracking-widest">
        <div className="col-span-1">#</div>
        <div className="col-span-2">TICKER</div>
        <div className="col-span-5">IDENTIFIER</div>
        <div className="col-span-2 text-right">SCORE</div>
        <div className="col-span-2 text-right">SIGNAL</div>
      </div>

      {/* Table rows */}
      <div className="divide-y divide-border-subtle overflow-y-auto custom-scrollbar flex-1">
        {entries.map((entry, i) => (
          <Link
            key={entry.ticker}
            href={`/analysis/${entry.ticker}`}
            className="grid grid-cols-12 gap-2 px-3 py-2 text-[10px] hover:bg-bg-elevated transition-colors items-center group border-l-2 border-transparent hover:border-accent"
          >
            <div className="col-span-1 text-text-disabled font-mono">{i + 1}</div>
            <div className="col-span-2 font-black text-accent tracking-tighter">{entry.ticker}</div>
            <div className="col-span-5 text-text-secondary truncate uppercase font-bold text-[9px]">{entry.companyName}</div>
            <div className={clsx("col-span-2 text-right font-black tabular-nums", scoreColor(entry.finalScore))}>
              {formatScore(entry.finalScore)}
            </div>
            <div className="col-span-2 text-right">
              <span className={clsx(
                "text-[8px] font-black px-1 py-0.5 uppercase tracking-tighter border",
                scoreColor(entry.finalScore),
                "border-current/30 bg-current/5"
              )}>
                {entry.label}
              </span>
            </div>
          </Link>
        ))}
        {entries.length === 0 && (
          <div className="p-8 text-center text-[9px] text-text-disabled uppercase tracking-widest italic">
            Computing quantitative factor scores…
          </div>
        )}
      </div>
    </div>
  )
}
