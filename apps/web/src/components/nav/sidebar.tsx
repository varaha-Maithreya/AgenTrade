'use client'

import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { dispatchOpenWindow } from '@/lib/contexts/WorkspaceContext'
import {
  LayoutDashboard,
  Zap,
  Newspaper,
  BarChart3,
  Briefcase,
  PieChart,
  History,
  ShieldCheck,
  Eye,
  Globe,
  TrendingUp,
  Activity,
  MessageSquare,
  Calculator,
  Search,
} from 'lucide-react'

interface LauncherItem {
  type: string
  title: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  isDashboard?: boolean
}

const LAUNCHER_ITEMS: LauncherItem[] = [
  { type: 'dashboard', title: 'Dashboard',          label: 'Dashboard',          icon: LayoutDashboard, isDashboard: true },
  { type: 'SIGNALS',   title: 'Signal Feed',         label: 'Signals',            icon: Zap },
  { type: 'NEWS',      title: 'News Feed',           label: 'News Feed',          icon: Newspaper },
  { type: 'SCREENER',  title: 'Screener',            label: 'Screener',           icon: TrendingUp },
  { type: 'PORTFOLIO', title: 'Portfolio',           label: 'Portfolio',          icon: Briefcase },
  { type: 'BUCKETS',   title: 'Portfolio Buckets',   label: 'Buckets',            icon: PieChart },
  { type: 'BACKTEST',  title: 'Backtest Lab',        label: 'Backtest',           icon: History },
  { type: 'PAPER',     title: 'Paper Trading',       label: 'Paper Trading',      icon: ShieldCheck },
  { type: 'QUANT',     title: 'Quant Lab',           label: 'Quant',              icon: Calculator },
  { type: 'WATCHLIST', title: 'Watchlist',           label: 'Watchlist',          icon: Eye },
  { type: 'MACRO',     title: 'Macro Intelligence',  label: 'Macro Intel',        icon: Globe },
  { type: 'ANALYSIS',  title: 'Analysis',            label: 'Analysis',           icon: BarChart3 },
  { type: 'CHAT',      title: 'AI Copilot',          label: 'AI Copilot',         icon: MessageSquare },
]

export function Sidebar() {
  const pathname = usePathname()
  const isOnDashboard = pathname === '/'

  return (
    <aside className="w-12 flex-shrink-0 border-r border-border bg-bg-base flex flex-col h-screen sticky top-0">
      {/* Logo mark */}
      <div className="h-12 flex items-center justify-center border-b border-border flex-shrink-0">
        <div className="flex items-center justify-center w-7 h-7 rounded-sm bg-accent/20 border border-accent/30">
          <Activity className="w-3.5 h-3.5 text-accent" />
        </div>
      </div>

      {/* Search trigger */}
      <div className="flex-shrink-0 border-b border-border">
        <button
          onClick={() => window.dispatchEvent(new CustomEvent('openGlobalSearch'))}
          title="Search (Ctrl+K)"
          className="w-10 h-9 flex items-center justify-center text-text-muted hover:text-accent hover:bg-bg-elevated transition-colors mx-auto my-1 rounded-sm"
        >
          <Search className="w-4 h-4" />
        </button>
      </div>

      {/* App Launcher Rail */}
      <nav className="flex-1 flex flex-col items-center py-2 gap-0.5 overflow-y-auto">
        {LAUNCHER_ITEMS.map(item => {
          const isActive = item.isDashboard && isOnDashboard

          return (
            <button
              key={item.type}
              title={item.label}
              onClick={() => {
                if (item.isDashboard) {
                  if (typeof window !== 'undefined') {
                    window.location.href = '/'
                  }
                } else {
                  dispatchOpenWindow(item.type, item.title)
                }
              }}
              className={cn(
                'relative group w-10 h-9 flex items-center justify-center rounded-sm transition-colors',
                isActive
                  ? 'bg-accent/10 text-accent'
                  : 'text-text-muted hover:text-text-primary hover:bg-bg-elevated',
              )}
            >
              {isActive && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-accent rounded-r-sm" />
              )}
              <item.icon className="w-4 h-4 flex-shrink-0" />

              {/* Tooltip */}
              <span className="absolute left-full ml-2 px-2 py-1 bg-bg-base border border-border rounded-sm text-[11px] font-medium text-text-primary whitespace-nowrap pointer-events-none opacity-0 group-hover:opacity-100 z-50 transition-opacity">
                {item.label}
              </span>
            </button>
          )
        })}
      </nav>

      {/* System status */}
      <div className="h-10 flex items-center justify-center border-t border-border flex-shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-bullish blink" title="System Online" />
      </div>
    </aside>
  )
}
