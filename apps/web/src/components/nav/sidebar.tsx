'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import {
  LayoutDashboard,
  Zap,
  Newspaper,
  BarChart3,
  Briefcase,
  Eye,
  Globe,
  TrendingUp,
  Activity,
  MessageSquare,
  Calculator,
} from 'lucide-react'

const NAV_ITEMS = [
  { href: '/',           label: 'Dashboard',   icon: LayoutDashboard },
  { href: '/signals',    label: 'Signals',      icon: Zap },
  { href: '/news',       label: 'News Feed',    icon: Newspaper },
  { href: '/screener',   label: 'Screener',     icon: TrendingUp },
  { href: '/portfolio',  label: 'Portfolio',    icon: Briefcase },
  { href: '/quant',      label: 'Quant',        icon: Calculator },
  { href: '/watchlist',  label: 'Watchlist',    icon: Eye },
  { href: '/macro',      label: 'Macro Intel',  icon: Globe },
  { href: '/analysis',   label: 'Analysis',     icon: BarChart3 },
  { href: '/chat',       label: 'AI Copilot',   icon: MessageSquare },
]

export function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="w-12 flex-shrink-0 border-r border-border bg-bg-base flex flex-col h-screen sticky top-0">
      {/* Logo mark */}
      <div className="h-12 flex items-center justify-center border-b border-border flex-shrink-0">
        <div className="flex items-center justify-center w-7 h-7 rounded-sm bg-accent/20 border border-accent/30">
          <Activity className="w-3.5 h-3.5 text-accent" />
        </div>
      </div>

      {/* Navigation rail */}
      <nav className="flex-1 flex flex-col items-center py-2 gap-0.5 overflow-y-auto">
        {NAV_ITEMS.map(item => {
          const isActive = pathname === item.href ||
            (item.href !== '/' && pathname.startsWith(item.href))

          return (
            <Link
              key={item.href}
              href={item.href}
              title={item.label}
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
            </Link>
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
