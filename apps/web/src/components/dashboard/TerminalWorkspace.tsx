'use client'

import React from 'react'
import { useWorkspace } from '@/lib/contexts/WorkspaceContext'
import { cn } from '@/lib/utils'
import { getWebullStatus } from '@/lib/api'
import { WidgetWindow } from './WidgetWindow'
import { MarketChart } from './market-chart'
import { SectorHeatmap } from './sector-heatmap'
import { SignalFeed } from './signal-feed'
import { MarketOverview } from './market-overview'
import { MacroAlerts } from './macro-alerts'
import { TopMovers } from './top-movers'
import { AnalysisWindow } from '@/components/windows/AnalysisWindow'
import { NewsWindow } from '@/components/windows/NewsWindow'
import { SignalsWindow } from '@/components/windows/SignalsWindow'
import { PortfolioWindow } from '@/components/windows/PortfolioWindow'
import { WatchlistWindow } from '@/components/windows/WatchlistWindow'
import { ScreenerWindow } from '@/components/windows/ScreenerWindow'
import { MacroWindow } from '@/components/windows/MacroWindow'
import { QuantWindow } from '@/components/windows/QuantWindow'
import { ChatWindow } from '@/components/windows/ChatWindow'
import { SectorWindow } from '@/components/windows/SectorWindow'
import { WebullWindow } from '@/components/windows/WebullWindow'
import { BacktestWindow } from '@/components/windows/BacktestWindow'
import type { OverviewData, Signal, MultiFactorEntry } from '@/lib/api'

interface Props {
  data: {
    overview: OverviewData | undefined
    signals: Signal[] | undefined
    topFactors: MultiFactorEntry[] | undefined
  }
}

export function TerminalWorkspace({ data }: Props) {
  const { widgets, addWidget, openWindow } = useWorkspace()
  const [showAddMenu, setShowAddMenu] = React.useState(false)
  const [webullConnected, setWebullConnected] = React.useState(false)
  const [webullOauthReady, setWebullOauthReady] = React.useState(false)

  React.useEffect(() => {
    let cancelled = false
    getWebullStatus()
      .then((s) => {
        if (cancelled) return
        setWebullConnected(Boolean(s.hasAppKey && s.hasAppSecret))
        setWebullOauthReady(Boolean(s.hasOAuthClientId))
      })
      .catch(() => {
        if (cancelled) return
        setWebullConnected(false)
        setWebullOauthReady(false)
      })
    return () => { cancelled = true }
  }, [])

  const WIDGET_TYPES = [
    { type: 'MARKET_CHART',    title: 'Market Chart',      icon: '📈', group: 'Market' },
    { type: 'SECTOR_HEATMAP', title: 'Sector Heat',         icon: '🗺️', group: 'Market' },
    { type: 'SIGNAL_FEED',    title: 'Signal Feed',         icon: '🔔', group: 'Market' },
    { type: 'MARKET_OVERVIEW',title: 'Market Overview',     icon: '📊', group: 'Market' },
    { type: 'MACRO_ALERTS',   title: 'Macro Alerts',        icon: '⚠️', group: 'Market' },
    { type: 'TOP_MOVERS',     title: 'Top Multi-Factor',    icon: '🚀', group: 'Market' },
    { type: 'ANALYSIS',       title: 'Analysis',            icon: '📉', group: 'Tools' },
    { type: 'SIGNALS',        title: 'Signals (Full)',       icon: '⚡', group: 'Tools' },
    { type: 'QUANT',          title: 'Quant Lab',           icon: '⚛️', group: 'Tools' },
    { type: 'BACKTEST',       title: 'Backtest Lab',        icon: '🧪', group: 'Tools' },
    { type: 'SCREENER',       title: 'Screener',            icon: '🔍', group: 'Tools' },
    { type: 'PORTFOLIO',      title: 'Portfolio',           icon: '💼', group: 'Tools' },
    { type: 'WATCHLIST',      title: 'Watchlist',           icon: '👁️', group: 'Tools' },
    { type: 'NEWS',           title: 'News Feed',           icon: '📰', group: 'Tools' },
    { type: 'MACRO',          title: 'Macro Intelligence',  icon: '🌐', group: 'Tools' },
    { type: 'CHAT',           title: 'AI Copilot',          icon: '🤖', group: 'Tools' },
    { type: 'WEBULL',         title: 'Webull Portfolio',    icon: '🏦', group: 'Tools' },
  ]

  const renderWidgetContent = (widget: { type: string; id: string; params?: Record<string, string> }) => {
    switch (widget.type) {
      case 'MARKET_CHART':
        return <MarketChart />
      case 'SECTOR_HEATMAP':
        return <SectorHeatmap sectors={data.overview?.sectorHeatmap ?? []} />
      case 'SIGNAL_FEED':
        return <SignalFeed signals={data.signals ?? []} />
      case 'MARKET_OVERVIEW':
        return data.overview ? (
          <MarketOverview data={data.overview} />
        ) : (
          <div className="flex items-center justify-center h-full text-text-muted text-[10px] uppercase animate-pulse">
            Awaiting Market Data...
          </div>
        )
      case 'MACRO_ALERTS':
        return <MacroAlerts events={data.overview?.macroEvents ?? []} alerts={data.overview?.recentAlerts ?? []} />
      case 'TOP_MOVERS':
        return <TopMovers entries={data.topFactors ?? []} />
      case 'ANALYSIS':
        return <AnalysisWindow ticker={widget.params?.ticker} />
      case 'NEWS':
        return <NewsWindow />
      case 'SIGNALS':
        return <SignalsWindow />
      case 'PORTFOLIO':
        return <PortfolioWindow />
      case 'WATCHLIST':
        return <WatchlistWindow />
      case 'SCREENER':
        return <ScreenerWindow />
      case 'MACRO':
        return <MacroWindow />
      case 'SECTOR':
        return <SectorWindow slug={widget.params?.slug} mode={widget.params?.mode as 'static' | 'dynamic' | undefined} />
      case 'QUANT':
        return <QuantWindow ticker={widget.params?.ticker} />
      case 'BACKTEST':
        return <BacktestWindow initialTicker={widget.params?.ticker} />
      case 'CHAT':
        return <ChatWindow ticker={widget.params?.ticker} />
      case 'WEBULL':
        return <WebullWindow />
      case 'PAGE_SIGNALS':   return <SignalsWindow />
      case 'PAGE_QUANT':     return <QuantWindow />
      case 'PAGE_SCREENER':  return <ScreenerWindow />
      case 'PAGE_PORTFOLIO': return <PortfolioWindow />
      case 'PAGE_WATCHLIST': return <WatchlistWindow />
      case 'PAGE_ANALYSIS':  return <AnalysisWindow />
      case 'PAGE_CHAT':      return <ChatWindow />
      case 'PAGE_WEBULL':    return <WebullWindow />
      default:
        return (
          <div className="flex items-center justify-center h-full text-text-muted text-[10px] uppercase">
            No content for {widget.type}
          </div>
        )
    }
  }

  return (
    <div className="w-full h-full relative overflow-hidden bg-bg-base/30">
      <div
        className="absolute inset-0 opacity-[0.04] pointer-events-none"
        style={{ backgroundImage: 'radial-gradient(var(--color-border) 1.5px, transparent 1.5px)', backgroundSize: '32px 32px' }}
      />
      <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_-20%,rgba(79,110,247,0.05),transparent_50%)]" />
      <div className="absolute inset-0 pointer-events-none opacity-[0.015] bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.06),rgba(0,255,0,0.02),rgba(0,0,255,0.06))] bg-[length:100%_4px,3px_100%]" />

      {widgets.map(widget => (
        <WidgetWindow
          key={widget.id}
          widget={widget}
          dragHandleClassName="terminal-window-drag-handle"
          cancelDragSelector={widget.type === 'QUANT' ? '[data-quant-window], [data-quant-window] *' : undefined}
        >
          {renderWidgetContent(widget)}
        </WidgetWindow>
      ))}

      <div className="absolute bottom-4 left-4 right-4 h-10 flex items-center justify-between px-4 bg-bg-elevated/90 backdrop-blur-xl border border-white/10 rounded-sm shadow-[0_0_30px_rgba(0,0,0,0.6)] pointer-events-auto z-[9999]">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <div className="w-2 h-2 rounded-full bg-bullish animate-pulse" />
              <div className="absolute inset-0 w-2 h-2 rounded-full bg-bullish/40 animate-ping" />
            </div>
            <span className="text-[11px] font-black text-white uppercase tracking-[0.25em]">
              AgenTrade <span className="text-accent">Terminal</span> v4.0
            </span>
          </div>
          <div className="h-4 w-[1px] bg-white/10" />
          <div className="flex items-center gap-5 text-[9px] font-mono text-text-muted">
            <span><span className="opacity-40">NODE: </span><span className="text-accent font-bold">GT-EDGE-01</span></span>
            <span><span className="opacity-40">RTT: </span><span className="text-bullish font-bold">8.42MS</span></span>
          </div>
        </div>

        <div className="flex items-center gap-4 relative">
          <button
            onClick={() => openWindow('WEBULL', 'Webull Portfolio')}
            className={cn(
              'px-3 py-1.5 border text-[9px] font-black uppercase tracking-widest transition-colors',
              webullConnected
                ? 'bg-bullish/15 border-bullish/40 text-bullish hover:bg-bullish hover:text-black'
                : webullOauthReady
                  ? 'bg-caution/15 border-caution/40 text-caution hover:text-white'
                  : 'bg-bg-card border-white/10 text-text-muted hover:text-white'
            )}
            title={webullConnected ? 'Webull connected' : webullOauthReady ? 'OAuth configured, connect account' : 'Webull not configured'}
          >
            ● WEBULL
          </button>
          <button 
            className="px-3 py-1.5 bg-bg-card border border-white/5 text-text-muted text-[9px] font-black uppercase tracking-widest hover:text-bearish transition-colors"
            onClick={() => {
              if (confirm('Erase all dashboard widgets?')) {
                window.location.reload()
              }
            }}
          >
            Clear
          </button>
          <span className="text-[10px] font-bold text-text-secondary uppercase hidden md:block">
            <span className="text-accent/80 font-black tabular-nums">{widgets.length}</span> CHANNELS ACTIVE
          </span>
          <button
            onClick={() => setShowAddMenu(!showAddMenu)}
            className={cn(
              'flex items-center gap-2 px-4 py-1.5 rounded-sm text-[10px] font-black uppercase tracking-widest transition-all active:scale-95',
              showAddMenu
                ? 'bg-white text-black border border-white shadow-[0_0_0_1px_rgba(255,255,255,0.45)]'
                : 'bg-accent border border-accent/90 text-white shadow-[0_6px_20px_rgba(79,110,247,0.35)] hover:brightness-110'
            )}
          >
            {showAddMenu ? 'Select Module' : '+ Add Widget'}
          </button>

          {showAddMenu && (
            <div className="absolute bottom-12 right-0 w-52 bg-bg-elevated border border-white/10 shadow-2xl p-1 max-h-[60vh] overflow-y-auto custom-scrollbar z-10">
              {(['Market', 'Tools'] as const).map(group => {
                const groupWidgets = WIDGET_TYPES.filter(w => w.group === group)
                return (
                  <div key={group}>
                    <div className="text-[8px] font-black text-text-muted px-2 py-1 uppercase tracking-widest border-b border-white/5 mb-1 mt-1 first:mt-0">
                      {group === 'Tools' ? '⊞ Tool Windows' : '◈ Market Widgets'}
                    </div>
                    {groupWidgets.map(w => (
                      <button
                        key={w.type}
                        onClick={() => { addWidget(w.type, w.title); setShowAddMenu(false) }}
                        className="w-full text-left px-2 py-1.5 text-[10px] font-bold text-text-secondary hover:bg-bg-hover hover:text-white flex items-center gap-2 transition-colors"
                      >
                        <span className="text-xs opacity-70">{w.icon}</span>
                        {w.title}
                      </button>
                    ))}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
