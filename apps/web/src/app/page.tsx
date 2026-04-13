import { getOverview, getSignals, getTopMultiFactor } from '@/lib/api'
import { TerminalWorkspace } from '@/components/dashboard/TerminalWorkspace'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  let overview, signals, topFactors
  let error = null

  try {
    overview = await getOverview()
    signals = await getSignals({ limit: 25 })
    topFactors = await getTopMultiFactor()
  } catch (err) {
    error = err
    console.error('Dashboard error:', err)
  }

  if (error) {
    return <DashboardError error={error} />
  }

  return (
    <div className="w-full h-screen">
      <TerminalWorkspace 
        data={{
          overview,
          signals,
          topFactors
        }} 
      />
    </div>
  )
}

function DashboardError({ error }: { error: any }) {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-3 text-center p-8">
      <div className="w-2 h-2 rounded-full bg-bearish" />
      <p className="text-sm font-medium text-text-primary">Unable to connect to AgenTrade API</p>
      <p className="text-[11px] text-text-muted">
        {error?.message || 'Make sure all services are running: docker compose up -d'}
      </p>
      {error?.stack && (
        <pre className="text-xs text-text-muted bg-bg-base p-4 rounded w-full text-left">
          {error.stack}
        </pre>
      )}
    </div>
  )
}
