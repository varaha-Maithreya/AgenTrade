'use client'

import React, { Suspense } from 'react'
import dynamic from 'next/dynamic'
import { WorkspaceProvider } from '@/lib/contexts/WorkspaceContext'

// Dynamically import the quant page to avoid SSR issues with useSearchParams
const QuantPage = dynamic(() => import('@/app/quant/page'), { ssr: false })

interface Props {
  ticker?: string
}

export function QuantWindow({ ticker }: Props) {
  return (
    // Isolated storageKey prevents quant widgets from overwriting the main dashboard workspace
    <WorkspaceProvider storageKey="agentrade_quant_workspace" defaultWidgets={[]}>
      <div className="h-full overflow-hidden bg-bg-base relative" data-quant-window>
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
