import { getSignals, type Signal } from '@/lib/api'
import { SignalTable } from '@/components/signals/signal-table'

export const dynamic = 'force-dynamic'

export default async function SignalsPage() {
  let signals: Signal[]
  try {
    signals = await getSignals({ limit: 100 })
  } catch {
    signals = []
  }

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Signal Feed</h1>
        <span className="text-xs text-text-muted">{signals.length} signals (24h)</span>
      </div>
      <SignalTable signals={signals} />
    </div>
  )
}
