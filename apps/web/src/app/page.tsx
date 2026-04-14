import { getOverview, getSignals, getTopMultiFactor } from '@/lib/api'
import { TerminalWorkspace } from '@/components/dashboard/TerminalWorkspace'

export const dynamic = 'force-dynamic'

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  return Promise.race([
    promise.catch(() => undefined),
    new Promise<undefined>(resolve => setTimeout(() => resolve(undefined), ms)),
  ])
}

export default async function DashboardPage() {
  const [overview, signals, topFactors] = await Promise.all([
    withTimeout(getOverview(), 10000),
    withTimeout(getSignals({ limit: 25 }), 3500),
    withTimeout(getTopMultiFactor(), 3500),
  ])

  return (
    <div className="w-full h-full">
      <TerminalWorkspace
        data={{ overview, signals, topFactors }}
      />
    </div>
  )
}
