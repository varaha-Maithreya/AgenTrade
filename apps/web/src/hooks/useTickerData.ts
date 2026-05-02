'use client'
import useSWR from 'swr'
import { swrFetcher } from '@/lib/api'

export function useTickerData(ticker: string | null) {
  const { data, error, isLoading } = useSWR(
    ticker ? `/analysis/${ticker}` : null,
    swrFetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60_000,
      keepPreviousData: true,
    }
  )
  return { data, error, isLoading }
}

export function useSignals(params?: { ticker?: string; limit?: number }) {
  const key = params?.ticker
    ? `/signals?ticker=${params.ticker}&limit=${params.limit ?? 20}`
    : `/signals?limit=${params?.limit ?? 25}`
  const { data, error, isLoading } = useSWR(key, swrFetcher, {
    revalidateOnFocus: false,
    refreshInterval: 120_000,
    dedupingInterval: 30_000,
  })
  return {
    signals: data?.signals ?? (Array.isArray(data) ? data : []),
    error,
    isLoading,
  }
}
