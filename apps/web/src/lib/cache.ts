import { swrFetcher, fetchAPI } from './api'

function isFastConnection(): boolean {
  if (typeof navigator === 'undefined') return false
  const conn = (navigator as any).connection
  if (!conn) return true
  if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g' || conn.effectiveType === '3g') return false
  if (conn.saveData) return false
  return true
}

function prefetchSafe(key: string | null) {
  if (!key || typeof window === 'undefined') return
  
  // Use fetchAPI for background prefetching with correct headers
  const path = key.replace(/^\/api/, '')
  fetchAPI(path)
    .then(data => {
      if (data) {
        const { mutate } = require('swr')
        mutate(key, data, false)
      }
    })
    .catch(() => {})
}

export function warmCache(route?: string) {
  if (typeof window === 'undefined') return
  if (!isFastConnection()) return

  prefetchSafe('/api/overview')
  prefetchSafe('/api/overview/sector/technology')

  switch (route) {
    case '/signals':
      prefetchSafe('/api/signals?limit=20')
      prefetchSafe('/api/signals/alerts')
      break
    case '/news':
      prefetchSafe('/api/news')
      break
    case '/portfolio':
      prefetchSafe('/api/portfolio')
      prefetchSafe('/api/portfolio/impact')
      break
    case '/macro':
      prefetchSafe('/api/macro/analyses')
      break
    case '/risk':
      prefetchSafe('/api/risk')
      break
    case '/watchlist':
      prefetchSafe('/api/watchlist')
      break
    case '/screener':
      prefetchSafe('/api/analysis/top/multifactor')
      break
  }
}
