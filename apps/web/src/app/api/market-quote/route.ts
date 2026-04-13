import { NextRequest, NextResponse } from 'next/server'

const VALID_TICKERS = new Set(['SPY', 'QQQ', 'IWM', 'DIA', 'VXX'])

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const ticker = (searchParams.get('ticker') || '').toUpperCase()
  const range = searchParams.get('range') || '1mo'

  if (!VALID_TICKERS.has(ticker)) {
    return NextResponse.json({ error: 'Invalid ticker' }, { status: 400 })
  }

  const allowedRanges = ['5d', '1mo', '3mo', '6mo', '1y']
  if (!allowedRanges.includes(range)) {
    return NextResponse.json({ error: 'Invalid range' }, { status: 400 })
  }

  const rangeToDays: Record<string, number> = { '5d': 5, '1mo': 30, '3mo': 90, '6mo': 180, '1y': 365 }
  const days = rangeToDays[range] ?? 30

  // Primary: NestJS backend (has FMP key, works inside Docker)
  const apiUrl = process.env.API_URL || 'http://localhost:3001'
  try {
    const res = await fetch(`${apiUrl}/api/prices/chart?ticker=${ticker}&days=${days}`, {
      headers: { 'X-TRADER-KEY': process.env.TRADER_API_KEY || process.env.NEXT_PUBLIC_TRADER_KEY || '' },
      next: { revalidate: 300 },
    })
    if (res.ok) {
      const json = await res.json()
      if (json.data && Array.isArray(json.data) && json.data.length > 0) {
        return NextResponse.json(json)
      }
    }
  } catch {
    // Fall through
  }

  // Secondary: Yahoo Finance v8 (local dev fallback)
  const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=${range}`
  try {
    const res = await fetch(yahooUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: 'https://finance.yahoo.com',
        Origin: 'https://finance.yahoo.com',
      },
      next: { revalidate: 300 },
    })
    if (res.ok) {
      const json = await res.json()
      const result = json?.chart?.result?.[0]
      if (result) {
        const timestamps: number[] = result.timestamp || []
        const closes: number[] = result.indicators?.quote?.[0]?.close || []
        const meta = result.meta || {}
        const data = timestamps
          .map((ts, i) => ({
            date: new Date(ts * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
            price: closes[i] != null ? Math.round(closes[i] * 100) / 100 : null,
          }))
          .filter((d) => d.price != null)
        if (data.length > 0) {
          return NextResponse.json({
            ticker,
            currentPrice: meta.regularMarketPrice ?? data.at(-1)?.price ?? 0,
            previousClose: meta.chartPreviousClose ?? meta.previousClose ?? 0,
            data,
          })
        }
      }
    }
  } catch {
    // Fall through
  }

  return NextResponse.json({ error: 'Market data temporarily unavailable' }, { status: 503 })
}
