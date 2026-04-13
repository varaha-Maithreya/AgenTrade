'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as api from '@/lib/api'

interface WebullStatus {
  environment: string
  configured: boolean
}

interface WebullAccount {
  id: string
  label: string
}

interface WebullPosition {
  symbol: string
  qty: number
  last: number
  marketValue: number
  pnl: number
}

interface WebullTokenState {
  status: 'idle' | 'creating' | 'pending' | 'verified' | 'expired' | 'failed'
  token: string | null
  message: string
}

type WebullApi = typeof api & {
  getWebullStatus?: () => Promise<unknown>
  getWebullAccounts?: () => Promise<unknown>
  getWebullPortfolio?: (accountId?: string) => Promise<unknown>
  createWebullToken?: () => Promise<unknown>
  checkWebullToken?: (token: string) => Promise<unknown>
}

const webullApi = api as WebullApi

const asNumber = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

const asString = (value: unknown): string => (typeof value === 'string' ? value : '')

const formatMoney = (value: number) => `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const parseStatus = (raw: unknown): WebullStatus => {
  if (!raw || typeof raw !== 'object') {
    return { environment: 'Unknown', configured: false }
  }
  const data = raw as Record<string, unknown>
  const configured = Boolean(
    data.configured ??
    data.isConfigured ??
    (Boolean(data.hasAppKey) && Boolean(data.hasAppSecret)),
  )
  return {
    environment: asString(data.environment || data.env) || 'Unknown',
    configured,
  }
}

const parseAccounts = (raw: unknown): WebullAccount[] => {
  const rows = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).accounts)
      ? ((raw as Record<string, unknown>).accounts as unknown[])
      : []

  return rows
    .map((row): WebullAccount | null => {
      if (!row || typeof row !== 'object') return null
      const item = row as Record<string, unknown>
      const id = asString(item.id || item.accountId || item.accountNo)
      if (!id) return null
      const labelBase = asString(item.accountName || item.name || item.type)
      return { id, label: labelBase ? `${labelBase} (${id})` : id }
    })
    .filter((row): row is WebullAccount => row !== null)
}

const parsePositions = (raw: unknown): WebullPosition[] => {
  const source = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? ((raw as Record<string, unknown>).positions as unknown[]) || ((raw as Record<string, unknown>).holdings as unknown[]) || []
      : []

  return source
    .map((row): WebullPosition | null => {
      if (!row || typeof row !== 'object') return null
      const item = row as Record<string, unknown>
      const symbol = asString(item.symbol || item.ticker).toUpperCase()
      if (!symbol) return null
      const qty = asNumber(item.qty ?? item.quantity ?? item.position)
      const last = asNumber(item.last ?? item.lastPrice ?? item.price)
      const marketValue = asNumber(item.marketValue ?? item.value) || qty * last
      const pnl = asNumber(item.pnl ?? item.unrealizedPnl ?? item.unrealizedProfitLoss)
      return { symbol, qty, last, marketValue, pnl }
    })
    .filter((row): row is WebullPosition => row !== null)
}

const parseToken = (raw: unknown): string => {
  if (typeof raw === 'string') return raw
  if (!raw || typeof raw !== 'object') return ''
  const data = raw as Record<string, unknown>
  return asString(data.token || data.id || data.code)
}

const parseTokenCheck = (raw: unknown): 'pending' | 'verified' | 'expired' | 'failed' => {
  if (!raw || typeof raw !== 'object') return 'pending'
  const data = raw as Record<string, unknown>
  const status = asString(data.status).toLowerCase()
  if (status === 'verified' || status === 'approved' || data.verified === true || data.approved === true) return 'verified'
  if (status === 'expired' || status === 'timeout') return 'expired'
  if (status === 'failed' || status === 'error') return 'failed'
  return 'pending'
}

export function WebullWindow() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<WebullStatus>({ environment: 'Unknown', configured: false })
  const [accounts, setAccounts] = useState<WebullAccount[]>([])
  const [selectedAccount, setSelectedAccount] = useState<string>('')
  const [positions, setPositions] = useState<WebullPosition[]>([])
  const [tokenState, setTokenState] = useState<WebullTokenState>({ status: 'idle', token: null, message: '' })
  const pollTimerRef = useRef<number | null>(null)

  const clearPollTimer = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }

  const loadPortfolio = async (accountId?: string) => {
    if (typeof webullApi.getWebullPortfolio !== 'function') {
      setPositions([])
      return
    }
    const data = await webullApi.getWebullPortfolio(accountId)
    setPositions(parsePositions(data))
  }

  const loadStatusAndAccounts = async () => {
    if (typeof webullApi.getWebullStatus !== 'function' || typeof webullApi.getWebullAccounts !== 'function') {
      setError('Webull client API is unavailable in this build.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    try {
      const [statusRaw, accountsRaw] = await Promise.all([
        webullApi.getWebullStatus(),
        webullApi.getWebullAccounts(),
      ])
      const parsedStatus = parseStatus(statusRaw)
      const parsedAccounts = parseAccounts(accountsRaw)
      setStatus(parsedStatus)
      setAccounts(parsedAccounts)

      const target = parsedAccounts.find(a => a.id === selectedAccount)?.id || parsedAccounts[0]?.id || ''
      setSelectedAccount(target)
      if (target) {
        await loadPortfolio(target)
      } else {
        setPositions([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Webull data.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadStatusAndAccounts()
    return () => clearPollTimer()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onSelectAccount = async (accountId: string) => {
    setSelectedAccount(accountId)
    setError(null)
    try {
      await loadPortfolio(accountId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load portfolio positions.')
    }
  }

  const onStart2FA = async () => {
    if (typeof webullApi.createWebullToken !== 'function' || typeof webullApi.checkWebullToken !== 'function') {
      setError('2FA Webull API functions are unavailable in this build.')
      return
    }

    clearPollTimer()
    setError(null)
    setTokenState({ status: 'creating', token: null, message: 'Creating 2FA token...' })

    try {
      const created = await webullApi.createWebullToken()
      const token = parseToken(created)
      if (!token) {
        setTokenState({ status: 'failed', token: null, message: 'Token creation failed.' })
        return
      }

      setTokenState({ status: 'pending', token, message: 'Awaiting approval...' })
      const startedAt = Date.now()

      pollTimerRef.current = window.setInterval(async () => {
        if (!token || typeof webullApi.checkWebullToken !== 'function') return

        if (Date.now() - startedAt >= 120000) {
          clearPollTimer()
          setTokenState(prev => ({ ...prev, status: 'expired', message: '2FA session timed out.' }))
          return
        }

        try {
          const check = await webullApi.checkWebullToken(token)
          const next = parseTokenCheck(check)
          if (next === 'verified') {
            clearPollTimer()
            setTokenState({ status: 'verified', token, message: '2FA approved. Webull connected.' })
            void loadStatusAndAccounts()
            return
          }
          if (next === 'expired' || next === 'failed') {
            clearPollTimer()
            setTokenState({ status: next, token, message: next === 'expired' ? '2FA token expired.' : '2FA verification failed.' })
          }
        } catch {
          clearPollTimer()
          setTokenState(prev => ({ ...prev, status: 'failed', message: 'Unable to verify token status.' }))
        }
      }, 4000)
    } catch (err) {
      setTokenState({ status: 'failed', token: null, message: err instanceof Error ? err.message : 'Failed to start 2FA auth.' })
    }
  }

  const summary = useMemo(() => {
    const totalMarketValue = positions.reduce((sum, row) => sum + row.marketValue, 0)
    const winningPositions = positions.filter(row => row.pnl > 0).length
    return {
      totalPositions: positions.length,
      totalMarketValue,
      winningPositions,
    }
  }, [positions])

  return (
    <div className="absolute inset-0 flex flex-col bg-bg-base">
      <div className="flex-shrink-0 h-9 px-3 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-3 text-[10px] uppercase tracking-widest">
          <span className="text-text-muted">Env</span>
          <span className="text-text-primary font-semibold tabular-nums">{status.environment}</span>
          <span className={status.configured ? 'text-bullish font-semibold' : 'text-bearish font-semibold'}>
            {status.configured ? 'Configured' : 'Not Configured'}
          </span>
        </div>
        <button
          onClick={() => void loadStatusAndAccounts()}
          className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-accent hover:text-white transition-colors"
        >
          Refresh
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 space-y-3">
        {loading && <div className="text-[10px] uppercase tracking-widest text-text-muted animate-pulse">Loading Webull...</div>}
        {error && <div className="text-[11px] text-bearish">{error}</div>}

        {!status.configured && !loading && (
          <div className="border border-border bg-bg-elevated/70 p-3 rounded-sm text-[11px] text-text-secondary">
            Configure WEBULL_APP_KEY and WEBULL_APP_SECRET in the API environment to enable Webull account sync.
          </div>
        )}

        <div className="border border-border bg-bg-elevated/70 rounded-sm p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-text-muted">2FA Auth</span>
            <button
              onClick={() => void onStart2FA()}
              className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider bg-accent/20 border border-accent/40 text-accent hover:bg-accent hover:text-white transition-colors"
            >
              Start 2FA Auth
            </button>
          </div>
          <div className="text-[11px] text-text-secondary">
            <span className="font-semibold text-text-primary">Status:</span> {tokenState.status.toUpperCase()}
            {tokenState.token ? <span className="ml-2 text-text-muted tabular-nums">{tokenState.token}</span> : null}
          </div>
          {tokenState.message && <div className="text-[11px] text-text-muted">{tokenState.message}</div>}
        </div>

        <div className="border border-border bg-bg-elevated/70 rounded-sm p-3 space-y-3">
          <div className="flex items-center gap-2">
            <label htmlFor="webull-account" className="text-[10px] uppercase tracking-widest text-text-muted font-semibold">
              Account
            </label>
            <select
              id="webull-account"
              value={selectedAccount}
              onChange={e => void onSelectAccount(e.target.value)}
              className="h-8 bg-bg-base border border-border text-[11px] text-text-primary px-2 rounded-sm min-w-[220px]"
            >
              {accounts.length === 0 && <option value="">No accounts</option>}
              {accounts.map(account => (
                <option key={account.id} value={account.id}>{account.label}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <div className="border border-border bg-bg-base/70 rounded-sm p-2">
              <div className="text-[9px] uppercase tracking-widest text-text-muted">Total Positions</div>
              <div className="text-sm font-semibold text-text-primary tabular-nums">{summary.totalPositions}</div>
            </div>
            <div className="border border-border bg-bg-base/70 rounded-sm p-2">
              <div className="text-[9px] uppercase tracking-widest text-text-muted">Total Market Value</div>
              <div className="text-sm font-semibold text-text-primary tabular-nums">{formatMoney(summary.totalMarketValue)}</div>
            </div>
            <div className="border border-border bg-bg-base/70 rounded-sm p-2">
              <div className="text-[9px] uppercase tracking-widest text-text-muted">Winning Positions</div>
              <div className="text-sm font-semibold text-bullish tabular-nums">{summary.winningPositions}</div>
            </div>
          </div>

          <div className="overflow-x-auto border border-border rounded-sm">
            <table className="w-full text-[11px]">
              <thead className="bg-bg-base/90 border-b border-border">
                <tr className="text-left text-[9px] uppercase tracking-widest text-text-muted">
                  <th className="px-2 py-2">Symbol</th>
                  <th className="px-2 py-2">Qty</th>
                  <th className="px-2 py-2">Last</th>
                  <th className="px-2 py-2">Market Value</th>
                  <th className="px-2 py-2">PnL</th>
                </tr>
              </thead>
              <tbody>
                {positions.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-2 py-6 text-center text-text-muted">No positions available.</td>
                  </tr>
                )}
                {positions.map(row => (
                  <tr key={row.symbol} className="border-b border-border/50 last:border-b-0">
                    <td className="px-2 py-1.5 text-text-primary font-semibold">{row.symbol}</td>
                    <td className="px-2 py-1.5 tabular-nums text-text-secondary">{row.qty.toLocaleString('en-US')}</td>
                    <td className="px-2 py-1.5 tabular-nums text-text-secondary">{formatMoney(row.last)}</td>
                    <td className="px-2 py-1.5 tabular-nums text-text-secondary">{formatMoney(row.marketValue)}</td>
                    <td className={`px-2 py-1.5 tabular-nums font-semibold ${row.pnl >= 0 ? 'text-bullish' : 'text-bearish'}`}>
                      {row.pnl >= 0 ? '+' : '-'}{formatMoney(Math.abs(row.pnl))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
