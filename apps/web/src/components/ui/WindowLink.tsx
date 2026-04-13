'use client'

import React from 'react'
import { dispatchOpenWindow } from '@/lib/contexts/WorkspaceContext'

interface Props {
  type: string
  title: string
  params?: Record<string, string>
  children: React.ReactNode
  className?: string
  asSpan?: boolean
}

/**
 * Drop-in replacement for <Link href="/analysis/AAPL">.
 * Opens a floating window instead of navigating.
 */
export function WindowLink({ type, title, params, children, className, asSpan }: Props) {
  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dispatchOpenWindow(type, title, params)
  }

  if (asSpan) {
    return (
      <span role="button" tabIndex={0} onClick={handleClick} onKeyDown={e => e.key === 'Enter' && handleClick(e as any)} className={className}>
        {children}
      </span>
    )
  }

  return (
    <button type="button" onClick={handleClick} className={className}>
      {children}
    </button>
  )
}
