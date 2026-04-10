import { getOverview, getSignals, getTopMultiFactor } from '@/lib/api'
import { SectorHeatmap } from '@/components/dashboard/sector-heatmap'
import { SignalFeed } from '@/components/dashboard/signal-feed'
import { MarketOverview } from '@/components/dashboard/market-overview'
import { MacroAlerts } from '@/components/dashboard/macro-alerts'
import { TopMovers } from '@/components/dashboard/top-movers'
import { MarketChart } from '@/components/dashboard/market-chart'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  let overview, signals, topFactors

  try {
    ;[overview, signals, topFactors] = await Promise.all([
      getOverview(),
      getSignals({ limit: 25 }),
      getTopMultiFactor(),
    ])
  } catch {
    return <DashboardError />
  }

  return (
    <div className="p-3 space-y-2">
      {/* Context bar */}
      <div className="flex items-center justify-between h-8">
        <div className="flex items-center gap-3">
          <span className="panel-label">Market Intelligence</span>
          <span className="text-[10px] text-text-muted">{new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
        </div>
        <div className="flex items-center gap-3 text-[10px] text-text-muted">
          <span>
            <span className="text-bullish font-semibold">{overview.globalSentimentScore}</span>
            <span className="ml-1">/ 100 sentiment</span>
          </span>
          <span className="text-text-disabled">|</span>
          <span>{overview.articlesToday ?? 0} articles today</span>
        </div>
      </div>

      {/* Row 1: Market chart full width */}
      <MarketChart />

      {/* Row 2: Market overview + macro alerts */}
      <div className="grid grid-cols-12 gap-2">
        <div className="col-span-8">
          <MarketOverview data={overview} />
        </div>
        <div className="col-span-4">
          <MacroAlerts events={overview.macroEvents ?? []} alerts={overview.recentAlerts ?? []} />
        </div>
      </div>

      {/* Row 3: Sector heatmap + signal feed */}
      <div className="grid grid-cols-12 gap-2">
        <div className="col-span-7">
          <SectorHeatmap sectors={overview.sectorHeatmap} />
        </div>
        <div className="col-span-5">
          <SignalFeed signals={signals} />
        </div>
      </div>

      {/* Row 4: Top multi-factor */}
      <TopMovers entries={topFactors} />
    </div>
  )
}

function DashboardError() {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-3 text-center p-8">
      <div className="w-2 h-2 rounded-full bg-bearish" />
      <p className="text-sm font-medium text-text-primary">Unable to connect to GeoThread API</p>
      <p className="text-[11px] text-text-muted">Make sure all services are running: docker compose up -d</p>
    </div>
  )
}
