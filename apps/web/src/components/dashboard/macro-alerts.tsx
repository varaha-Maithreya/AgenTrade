import type { Article, Alert } from '@/lib/api'
import { formatRelativeTime } from '@/lib/utils'
import { AlertTriangle, Bell } from 'lucide-react'

interface Props {
  events: Article[]
  alerts: Alert[]
}

export function MacroAlerts({ events, alerts }: Props) {
  return (
    <div className="bg-bg-card border border-border rounded-lg h-full flex flex-col">
      {/* Alerts */}
      <div className="px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2">
          <Bell className="w-3.5 h-3.5 text-caution" />
          <h2 className="text-sm font-medium text-text-secondary">Alerts</h2>
          {alerts.length > 0 && (
            <span className="text-[10px] bg-bearish/20 text-bearish px-1.5 py-0.5 rounded-full font-medium">
              {alerts.filter(a => !a.isRead).length}
            </span>
          )}
        </div>
      </div>
      <div className="divide-y divide-border-subtle max-h-32 overflow-y-auto">
        {alerts.slice(0, 5).map(alert => (
          <div key={alert.id} className="px-4 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-accent">{alert.ticker}</span>
              <span className="text-bearish font-medium">{alert.score}</span>
              <span className="text-text-muted ml-auto">{formatRelativeTime(alert.generatedAt)}</span>
            </div>
            <p className="text-text-muted truncate">{alert.headline}</p>
          </div>
        ))}
        {alerts.length === 0 && (
          <div className="px-4 py-3 text-xs text-text-muted">No active alerts</div>
        )}
      </div>

      {/* Macro Events */}
      <div className="px-4 py-3 border-t border-border">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-caution" />
          <h2 className="text-sm font-medium text-text-secondary">Macro Events</h2>
        </div>
      </div>
      <div className="divide-y divide-border-subtle flex-1 overflow-y-auto">
        {events.slice(0, 5).map(event => (
          <div key={event.id} className="px-4 py-2 text-xs">
            <div className="flex items-center gap-2 mb-0.5">
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                event.eventSeverity === 'critical' ? 'bg-bearish/20 text-bearish' :
                event.eventSeverity === 'high' ? 'bg-caution/20 text-caution' :
                'bg-info/20 text-info'
              }`}>
                {event.eventType}
              </span>
              <span className="text-text-muted">{formatRelativeTime(event.publishedAt)}</span>
            </div>
            <p className="text-text-secondary truncate">{event.title}</p>
          </div>
        ))}
        {events.length === 0 && (
          <div className="px-4 py-3 text-xs text-text-muted">No macro events detected</div>
        )}
      </div>
    </div>
  )
}
