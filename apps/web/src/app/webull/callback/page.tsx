'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { exchangeWebullOAuthCode } from '@/lib/api'

function CallbackContent() {
  const params = useSearchParams()
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading')
  const [message, setMessage] = useState('Completing Webull login...')

  useEffect(() => {
    const code = params.get('code')
    if (!code) {
      setStatus('error')
      setMessage('Missing OAuth code. Please retry Webull login.')
      return
    }

    const redirectUri = `${window.location.origin}/webull/callback`
    exchangeWebullOAuthCode(code, redirectUri)
      .then((res) => {
        if (!res?.token) {
          setStatus('error')
          setMessage('Token exchange failed. Verify Webull OAuth client configuration.')
          return
        }
        setStatus('success')
        setMessage('Webull login completed. Return to AgenTrade and click Refresh in Webull window.')
      })
      .catch((err) => {
        setStatus('error')
        setMessage(err instanceof Error ? err.message : 'OAuth exchange failed.')
      })
  }, [params])

  return (
    <main className="min-h-screen bg-bg-base text-text-primary flex items-center justify-center p-6">
      <div className="w-full max-w-lg border border-border bg-bg-elevated p-6 space-y-3">
        <h1 className="text-sm font-black uppercase tracking-widest">Webull Connection</h1>
        <p className="text-xs text-text-secondary">{message}</p>
        <div className={`text-xs font-semibold uppercase tracking-wider ${status === 'success' ? 'text-bullish' : status === 'error' ? 'text-bearish' : 'text-accent'}`}>
          {status}
        </div>
      </div>
    </main>
  )
}

export default function WebullOAuthCallbackPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-bg-base" />}>
      <CallbackContent />
    </Suspense>
  )
}
