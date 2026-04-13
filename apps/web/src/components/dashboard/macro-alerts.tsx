import type { Article, Alert } from '@/lib/api'
import { formatRelativeTime } from '@/lib/utils'
import { AlertTriangle, Bell } from 'lucide-react'

interface Props {
  events: Article[]
  alerts: Alert[]
}

import { clsx } from 'clsx'

export function MacroAlerts({ events, alerts }: Props) {
  return (
    <div className="flex flex-col h-full bg-bg-base overflow-hidden">
      {/* Alerts Section */}
      <div className="p-2 border-b border-border-subtle bg-bg-secondary/40 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bell className="w-3 h-3 text-caution" />
          <span className="text-[10px] font-bold text-text-secondary uppercase tracking-widest">System Alerts</span>
        </div>
        {alerts.length > 0 && (
          <span className="text-[9px] bg-bearish text-white px-1.5 py-0.5 font-black tabular-nums">
            {alerts.filter(a => !a.isRead).length} NEW
          </span>
        )}
      </div>
      
      <div className="divide-y divide-border-subtle overflow-y-auto custom-scrollbar h-1/2">
        {alerts.map(alert => (
          <div key={alert.id} className="px-3 py-2 hover:bg-bg-elevated transition-colors border-l-2 border-bearish/40">
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black text-accent tracking-tighter">{alert.ticker}</span>
                <span className="text-[10px] text-bearish font-black tabular-nums">{alert.score}</span>
              </div>
              <span className="text-[8px] font-mono text-text-disabled">{formatRelativeTime(alert.generatedAt)}</span>
            </div>
            <p className="text-[9px] text-text-muted truncate leading-tight uppercase font-mono">{alert.headline}</p>
          </div>
        ))}
        {alerts.length === 0 && (
          <div className="p-4 text-center text-[9px] text-text-disabled uppercase tracking-widest italic">No active alerts</div>
        )}
      </div>

      {/* Macro Events Section */}
      <div className="p-2 border-y border-border-subtle bg-bg-secondary/40 flex items-center gap-2">
        <AlertTriangle className="w-3 h-3 text-caution" />
        <span className="text-[10px] font-bold text-text-secondary uppercase tracking-widest">Macro Environment</span>
      </div>

      <div className="divide-y divide-border-subtle overflow-y-auto custom-scrollbar flex-1">
        {events.map(event => (
          <div key={event.id} className="px-3 py-2 hover:bg-bg-elevated transition-colors">
            <div className="flex items-center gap-2 mb-1">
              <span className={clsx(
                "px-1 py-0.5 text-[8px] font-black uppercase tracking-tighter border",
                event.eventSeverity === 'critical' ? 'border-bearish/50 text-bearish bg-bearish/5' :
                event.eventSeverity === 'high' ? 'border-caution/50 text-caution bg-caution/5' :
                'border-accent/50 text-accent bg-accent/5'
              )}>
                {event.eventType}
              </span>
              <span className="text-[8px] font-mono text-text-disabled">{formatRelativeTime(event.publishedAt)}</span>
            </div>
            <p className="text-[10px] text-text-primary truncate font-bold leading-tight">{event.title}</p>
          </div>
        ))}
        {events.length === 0 && (
          <div className="p-4 text-center text-[9px] text-text-disabled uppercase tracking-widest italic">Stable macro environment</div>
        )}
      </div>
    </div>
  )
}
