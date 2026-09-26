'use client'

import { type HTMLAttributes } from 'react'

// ── Base skeleton ──

interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  className?: string
}

function SkeletonBase({ className = '', ...props }: SkeletonProps) {
  return (
    <div
      role="presentation"
      aria-hidden="true"
      className={`animate-pulse rounded-md bg-bg-tertiary ${className}`}
      {...props}
    />
  )
}

// ── Specific skeletons ──

export function SkeletonCard({ className = '' }: SkeletonProps) {
  return (
    <div className={`rounded-xl border border-bg-tertiary p-4 ${className}`}>
      <SkeletonBase className="mb-3 h-4 w-3/4" />
      <SkeletonBase className="mb-2 h-3 w-full" />
      <SkeletonBase className="mb-2 h-3 w-5/6" />
      <SkeletonBase className="h-3 w-2/3" />
    </div>
  )
}

export function SkeletonTable({ rows = 5, className = '' }: { rows?: number } & SkeletonProps) {
  return (
    <div className={`space-y-3 ${className}`}>
      <div className="flex gap-3">
        <SkeletonBase className="h-4 flex-1" />
        <SkeletonBase className="h-4 flex-1" />
        <SkeletonBase className="h-4 w-20" />
        <SkeletonBase className="h-4 w-24" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex gap-3">
          <SkeletonBase className="h-4 flex-1" />
          <SkeletonBase className="h-4 flex-1" />
          <SkeletonBase className="h-4 w-20" />
          <SkeletonBase className="h-4 w-24" />
        </div>
      ))}
    </div>
  )
}

export function SkeletonText({ lines = 3, className = '' }: { lines?: number } & SkeletonProps) {
  return (
    <div className={`space-y-2 ${className}`}>
      {Array.from({ length: lines }).map((_, i) => (
        <SkeletonBase
          key={i}
          className={`h-3 ${i === lines - 1 ? 'w-3/4' : 'w-full'}`}
        />
      ))}
    </div>
  )
}

export function SkeletonCircle({ size = 'md', className = '' }: { size?: 'sm' | 'md' | 'lg' } & SkeletonProps) {
  const sizeMap = { sm: 'h-6 w-6', md: 'h-10 w-10', lg: 'h-14 w-14' }
  return <SkeletonBase className={`rounded-full ${sizeMap[size]} ${className}`} />
}

export function SkeletonChart({ className = '' }: SkeletonProps) {
  return (
    <div className={className}>
      <SkeletonBase className="mb-3 h-5 w-40" />
      <SkeletonBase className="h-48 w-full" />
    </div>
  )
}

export function SkeletonButton({ className = '' }: SkeletonProps) {
  return <SkeletonBase className="h-10 w-28 rounded-lg" />
}

// ── Export base for custom usage ──
export { SkeletonBase as Skeleton }
