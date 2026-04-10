'use client'
import useSWR from 'swr'

const fetcher = (url: string) =>
  fetch(url).then(r => {
    if (!r.ok) throw new Error(`${r.status}`)
    return r.json()
  })

export function useTickerData(ticker: string | null) {
  const { data, error, isLoading } = useSWR(
    ticker ? `/api/analysis/${ticker}` : null,
    fetcher,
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
    ? `/api/signals?ticker=${params.ticker}&limit=${params.limit ?? 20}`
    : `/api/signals?limit=${params?.limit ?? 25}`
  const { data, error, isLoading } = useSWR(key, fetcher, {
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
