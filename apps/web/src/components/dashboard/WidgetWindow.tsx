'use client'

import React from 'react'
import { Rnd } from 'react-rnd'
import { X, Minus, RefreshCw } from 'lucide-react'
import { useWorkspace, WidgetState } from '@/lib/contexts/WorkspaceContext'
import { clsx } from 'clsx'

interface Props {
  widget: WidgetState
  children: React.ReactNode
  dragHandleClassName?: string
  cancelDragSelector?: string
}

export function WidgetWindow({
  widget,
  children,
  dragHandleClassName = 'window-drag-handle',
  cancelDragSelector,
}: Props) {
  const { updateWidget, bringToFront, closeWidget } = useWorkspace()
  const [refreshKey, setRefreshKey] = React.useState(0)

  if (widget.isMinimized) return null

  return (
    <Rnd
      size={{ width: widget.width, height: widget.height }}
      position={{ x: widget.x, y: widget.y }}
      onDragStop={(e, d) => {
        updateWidget(widget.id, { x: d.x, y: d.y })
      }}
      onResizeStop={(e, direction, ref, delta, position) => {
        updateWidget(widget.id, {
          width: parseInt(ref.style.width, 10) || widget.width,
          height: parseInt(ref.style.height, 10) || widget.height,
          ...position,
        })
      }}
      onDragStart={() => bringToFront(widget.id)}
      onMouseDown={() => bringToFront(widget.id)}
      dragHandleClassName={dragHandleClassName}
      cancel={cancelDragSelector}
      bounds="parent"
      minWidth={200}
      minHeight={100}
      style={{ zIndex: widget.zIndex }}
      className="bg-bg-card terminal-border shadow-2xl overflow-hidden group"
    >
      {/* Inner flex wrapper — react-rnd forces display:inline-block via inline style,
          overriding Tailwind's flex class.  This wrapper provides the actual flex column. */}
      <div className="flex flex-col w-full h-full">
        {/* Title Bar */}
        <div 
          className={clsx(
            "window-header flex items-center justify-between shrink-0 select-none",
            dragHandleClassName
          )}
        >
          <div className="flex items-center gap-2 overflow-hidden">
            <div className="w-1.5 h-1.5 rounded-full bg-accent/40" />
            <span className="text-[10px] font-bold text-text-secondary uppercase tracking-widest truncate">
              {widget.title}
            </span>
          </div>
          
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={() => setRefreshKey(k => k + 1)}
              title="Refresh"
              className="p-1 hover:bg-bg-hover text-text-muted hover:text-accent transition-colors"
            >
              <RefreshCw size={9} />
            </button>
            <button 
              onClick={() => updateWidget(widget.id, { isMinimized: true })}
              className="p-1 hover:bg-bg-hover text-text-muted hover:text-text-primary transition-colors"
            >
              <Minus size={10} />
            </button>
            <button 
              onClick={() => closeWidget(widget.id)}
              className="p-1 hover:bg-bg-hover text-bearish/70 hover:text-bearish transition-colors"
            >
              <X size={10} />
            </button>
          </div>
        </div>

        {/* Content Area — min-h-0 ensures h-full resolves in children; overflow-auto allows scrolling if children overflow */}
        <div key={refreshKey} className="flex-1 min-h-0 overflow-auto relative bg-bg-base/40">
          {children}
        </div>
      </div>
    </Rnd>
  )
}
