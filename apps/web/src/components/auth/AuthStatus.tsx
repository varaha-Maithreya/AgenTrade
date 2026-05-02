'use client'

import { Loader2, LogOut, UserRound } from 'lucide-react'
import { useAuth } from './AuthProvider'

function getDisplayName(email: string, displayName: string | null) {
  if (displayName) return displayName
  return email.split('@')[0]
}

export function AuthStatus() {
  const { user, loading, openAuthDialog, logout } = useAuth()

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-[10px] text-text-muted">
        <Loader2 className="h-3 w-3 animate-spin" /> SESSION
      </div>
    )
  }

  if (!user) {
    return (
      <button
        onClick={() => openAuthDialog('login')}
        className="rounded-sm border border-border px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-text-secondary hover:border-accent hover:text-accent"
      >
        Sign In
      </button>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <div className="hidden items-center gap-1.5 text-[10px] text-text-secondary sm:flex">
        <UserRound className="h-3 w-3 text-accent" />
        <span className="max-w-[120px] truncate font-semibold text-text-primary">
          {getDisplayName(user.email, user.displayName)}
        </span>
      </div>
      <button
        onClick={() => { void logout() }}
        className="inline-flex items-center gap-1 rounded-sm border border-border px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-text-secondary hover:border-bearish hover:text-bearish"
      >
        <LogOut className="h-3 w-3" />
        <span className="hidden sm:inline">Logout</span>
      </button>
    </div>
  )
}