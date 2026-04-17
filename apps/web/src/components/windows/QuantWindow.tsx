'use client'

import React, { Suspense } from 'react'
import dynamic from 'next/dynamic'
import { WorkspaceProvider } from '@/lib/contexts/WorkspaceContext'
import type { WidgetState } from '@/lib/contexts/WorkspaceContext'

// Dynamically import the quant page to avoid SSR issues with useSearchParams
const QuantPage = dynamic(() => import('@/app/quant/page'), { ssr: false })

interface Props {
  ticker?: string
}

const DEFAULT_QUANT_WIDGETS: WidgetState[] = [
  {
    id: 'quant-docs-init',
    type: 'quant-docs',
    title: 'Quant Documentation',
    x: 680,
    y: 24,
    width: 340,
    height: 480,
    zIndex: 3,
    isMinimized: false,
    isMaximized: false,
  },
  {
    id: 'quant-risk-metrics',
    type: 'risk-metrics',
    title: 'Portfolio Risk',
    x: 24,
    y: 24,
    width: 320,
    height: 280,
    zIndex: 1,
    isMinimized: false,
    isMaximized: false,
  },
  {
    id: 'quant-kalman',
    type: 'kalman',
    title: 'Kalman Filter',
    x: 360,
    y: 24,
    width: 300,
    height: 220,
    zIndex: 2,
    isMinimized: false,
    isMaximized: false,
  },
]

export function QuantWindow({ ticker }: Props) {
  return (
    // Isolated storageKey prevents quant widgets from overwriting the main dashboard workspace
    <WorkspaceProvider storageKey="agentrade_quant_workspace" defaultWidgets={DEFAULT_QUANT_WIDGETS}>
      <div className="absolute inset-0 flex flex-col bg-bg-base" data-quant-window>
        <Suspense fallback={
          <div className="h-full flex items-center justify-center">
            <div className="text-[10px] text-text-muted uppercase tracking-widest animate-pulse">Loading Quant Lab...</div>
          </div>
        }>
          <QuantPage />
        </Suspense>
      </div>
    </WorkspaceProvider>
  )
}
