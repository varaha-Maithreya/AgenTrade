'use client'

import { useEffect, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { useAuth } from './AuthProvider'

export function AuthDialog() {
  const { dialogOpen, dialogMode, closeAuthDialog, openAuthDialog, login, register } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!dialogOpen) {
      setEmail('')
      setPassword('')
      setDisplayName('')
      setSubmitting(false)
      setError(null)
    }
  }, [dialogOpen, dialogMode])

  if (!dialogOpen) return null

  const isRegister = dialogMode === 'register'

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    setError(null)

    try {
      if (isRegister) {
        await register({ email, password, displayName: displayName.trim() || undefined })
      } else {
        await login({ email, password })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 backdrop-blur-sm px-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          closeAuthDialog()
        }
      }}
    >
      <div className="w-full max-w-md rounded-sm border border-border bg-bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">
              {isRegister ? 'Create Account' : 'Sign In'}
            </h2>
            <p className="text-[11px] text-text-muted">
              {isRegister ? 'Create your own portfolio and watchlist workspace.' : 'Access your personal portfolio and watchlist.'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthDialog}
            className="flex h-7 w-7 items-center justify-center rounded-sm text-text-muted hover:bg-bg-elevated hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {isRegister && (
            <div>
              <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-text-muted">
                Display Name
              </label>
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Trader name"
                className="w-full rounded-sm border border-border bg-bg-elevated px-3 py-2 text-sm text-text-primary outline-none focus:border-accent"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-text-muted">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-sm border border-border bg-bg-elevated px-3 py-2 text-sm text-text-primary outline-none focus:border-accent"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-text-muted">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full rounded-sm border border-border bg-bg-elevated px-3 py-2 text-sm text-text-primary outline-none focus:border-accent"
              minLength={8}
              required
            />
          </div>

          {error && <p className="text-[11px] text-bearish">{error}</p>}

          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => openAuthDialog(isRegister ? 'login' : 'register')}
              className="text-[11px] text-text-muted hover:text-accent"
            >
              {isRegister ? 'Already have an account?' : 'Need an account?'}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-sm bg-accent px-4 py-2 text-[11px] font-semibold text-white hover:bg-accent/85 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isRegister ? 'Create Account' : 'Sign In'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}