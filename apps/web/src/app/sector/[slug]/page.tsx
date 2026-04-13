import { getSectorOverview, type SectorDetail, type Article } from '@/lib/api'
import Link from 'next/link'
import { formatScore, scoreColor, scoreBgColor, formatPrice, formatPercent, changeColor, formatRelativeTime } from '@/lib/utils'
import { ArrowLeft } from 'lucide-react'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ slug: string }>
}

export default async function SectorPage({ params }: Props) {
  const { slug } = await params
  let data: SectorDetail | null

  try {
    data = await getSectorOverview(slug)
  } catch {
    return (
      <div className="p-8 text-center">
        <p className="text-text-secondary">Could not load sector data for "{slug}"</p>
        <Link href="/" className="text-xs text-accent mt-2 inline-block">← Back</Link>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="p-8 text-center">
        <p className="text-text-secondary">Sector not found: "{slug}"</p>
        <Link href="/" className="text-xs text-accent mt-2 inline-block">← Back to Dashboard</Link>
      </div>
    )
  }

  const tickers = data.companies.map((c: any) => c.ticker).join(',')
  let recentNews: Article[] = []
  try {
    const newsRes = await fetch(
      `${process.env.API_URL || 'http://api:3001'}/api/news?tickers=${tickers}&limit=15`,
      { cache: 'no-store' }
    )
    if (newsRes.ok) {
      const newsData = await newsRes.json()
      recentNews = Array.isArray(newsData) ? newsData : (newsData.articles ?? [])
    }
  } catch (err) {
    console.error('Failed to fetch recent news:', err)
  }

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center gap-4">
        <Link href="/" className="text-text-muted hover:text-text-primary">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-lg font-semibold">{data.sector.name}</h1>
          <p className="text-xs text-text-muted">{data.sector.description}</p>
        </div>
      </div>

      <div className="bg-bg-card border border-border rounded-lg overflow-hidden">
        {/* Header */}
        <div className="grid grid-cols-12 gap-2 px-4 py-2.5 text-[10px] font-medium text-text-muted border-b border-border bg-bg-secondary">
          <div className="col-span-2">TICKER</div>
          <div className="col-span-3">NAME</div>
          <div className="col-span-1 text-right">PRICE</div>
          <div className="col-span-2 text-right">CHANGE</div>
          <div className="col-span-2 text-right">SIGNAL SCORE</div>
          <div className="col-span-2 text-right">LABEL</div>
        </div>

        <div className="divide-y divide-border-subtle">
          {data.companies.map((c: any) => (
            <Link
              key={c.ticker}
              href={`/analysis/${c.ticker}`}
              className="grid grid-cols-12 gap-2 px-4 py-2.5 text-xs hover:bg-bg-hover transition-colors items-center"
            >
              <div className="col-span-2 font-bold text-accent">{c.ticker}</div>
              <div className="col-span-3 text-text-secondary truncate">{c.name}</div>
              <div className="col-span-1 text-right tabular-nums">
                {c.price != null ? formatPrice(c.price) : '—'}
              </div>
              <div className={`col-span-2 text-right tabular-nums ${changeColor(c.changePct || 0)}`}>
                {c.changePct != null ? formatPercent(c.changePct) : '—'}
              </div>
              <div className={`col-span-2 text-right font-bold tabular-nums ${scoreColor(c.score)}`}>
                {c.score > 0 ? formatScore(c.score) : '—'}
              </div>
              <div className="col-span-2 text-right">
                {c.label && (
                  <span className={`text-[10px] font-medium px-2 py-0.5 rounded border ${scoreBgColor(c.score)}`}>
                    {c.label}
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Sector News */}
      <div className="bg-bg-card border border-border rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-border">
          <h2 className="text-sm font-medium text-text-secondary">Latest News in {data.sector.name}</h2>
        </div>
        <div className="divide-y divide-border-subtle">
          {recentNews.map(article => (
            <a key={article.id} href={article.url} target="_blank" rel="noopener noreferrer"
               className="flex items-start gap-3 px-4 py-3 hover:bg-bg-hover transition-colors">
              <div className="flex-1 min-w-0">
                <p className="text-xs text-text-primary line-clamp-2">{article.title}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[10px] text-text-muted">{article.sourceName}</span>
                  <span className="text-[10px] text-text-disabled">·</span>
                  <span className="text-[10px] text-text-muted">{formatRelativeTime(article.publishedAt)}</span>
                </div>
              </div>
              {article.sentimentScore != null && (
                <span className={`text-[10px] font-medium tabular-nums flex-shrink-0 ${
                  article.sentimentScore > 0.6 ? 'text-bullish' : article.sentimentScore < 0.4 ? 'text-bearish' : 'text-text-muted'
                }`}>
                  {article.sentimentScore > 0.6 ? '↑' : article.sentimentScore < 0.4 ? '↓' : '—'}
                  {(article.sentimentScore * 100).toFixed(0)}%
                </span>
              )}
            </a>
          ))}
          {recentNews.length === 0 && (
            <p className="px-4 py-6 text-center text-xs text-text-muted">No recent news for this sector</p>
          )}
        </div>
      </div>
    </div>
  )
}
