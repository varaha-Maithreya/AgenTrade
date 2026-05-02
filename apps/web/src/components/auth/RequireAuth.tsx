'use client'

import { LockKeyhole } from 'lucide-react'
import { useAuth } from './AuthProvider'

export function AuthPrompt({ feature }: { feature: string }) {
  const { openAuthDialog } = useAuth()

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-bg-base px-6 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-accent/30 bg-accent/10 text-accent">
        <LockKeyhole className="h-5 w-5" />
      </div>
      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-text-primary">Sign in required</h2>
        <p className="max-w-sm text-xs text-text-muted">
          Create an account or sign in to manage your personal {feature}, synced to your own secure session.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <button
          onClick={() => openAuthDialog('login')}
          className="rounded-sm border border-border px-4 py-2 text-[11px] font-semibold text-text-primary hover:border-accent hover:text-accent"
        >
          Sign In
        </button>
        <button
          onClick={() => openAuthDialog('register')}
          className="rounded-sm bg-accent px-4 py-2 text-[11px] font-semibold text-white hover:bg-accent/85"
        >
          Create Account
        </button>
      </div>
    </div>
  )
}