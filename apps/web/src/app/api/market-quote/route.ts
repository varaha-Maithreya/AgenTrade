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

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=${range}`

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'application/json',
      },
      next: { revalidate: 300 }, // cache 5 min
    })

    if (!res.ok) {
      return NextResponse.json({ error: 'Upstream error' }, { status: 502 })
    }

    const json = await res.json()
    const result = json?.chart?.result?.[0]
    if (!result) {
      return NextResponse.json({ error: 'No data' }, { status: 404 })
    }

    const timestamps: number[] = result.timestamp || []
    const closes: number[] = result.indicators?.quote?.[0]?.close || []
    const meta = result.meta || {}

    const data = timestamps
      .map((ts, i) => ({
        date: new Date(ts * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        price: closes[i] != null ? Math.round(closes[i] * 100) / 100 : null,
      }))
      .filter((d) => d.price != null)

    return NextResponse.json({
      ticker,
      currentPrice: meta.regularMarketPrice ?? data.at(-1)?.price ?? 0,
      previousClose: meta.chartPreviousClose ?? meta.previousClose ?? 0,
      data,
    })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch market data' }, { status: 503 })
  }
}
