import { getNews, type Article } from '@/lib/api'
import { formatRelativeTime, sentimentColor } from '@/lib/utils'

export const dynamic = 'force-dynamic'

export default async function NewsPage() {
  let articles: Article[]
  try {
    articles = await getNews()
  } catch {
    articles = []
  }

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">News Feed</h1>
        <span className="text-xs text-text-muted">{articles.length} articles</span>
      </div>

      <div className="bg-bg-card border border-border rounded-lg divide-y divide-border-subtle">
        {articles.map(article => (
          <a
            key={article.id}
            href={article.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block px-4 py-3 hover:bg-bg-hover transition-colors"
          >
            <div className="flex items-start gap-3">
              {/* Sentiment indicator */}
              <div className={`mt-1 w-2 h-2 rounded-full flex-shrink-0 ${
                (article.sentimentScore ?? 0) > 0.2 ? 'bg-bullish' :
                (article.sentimentScore ?? 0) < -0.2 ? 'bg-bearish' :
                'bg-caution'
              }`} />

              <div className="flex-1 min-w-0">
                <h3 className="text-sm text-text-primary leading-snug">
                  {article.title}
                </h3>
                {article.summary && (
                  <p className="text-xs text-text-muted mt-1 line-clamp-2">
                    {article.summary}
                  </p>
                )}
                <div className="flex items-center gap-3 mt-2 text-[10px] text-text-muted">
                  <span>{article.sourceName}</span>
                  <span>{formatRelativeTime(article.publishedAt)}</span>
                  {article.sentimentLabel != null && (
                    <span className={sentimentColor(article.sentimentScore ?? 0)}>
                      {article.sentimentLabel}
                      {article.sentimentScore != null && ` (${(article.sentimentScore * 100).toFixed(0)})`}
                    </span>
                  )}
                  {article.eventType && article.eventType !== 'unknown' && (
                    <span className={`px-1.5 py-0.5 rounded ${
                      article.eventSeverity === 'critical' ? 'bg-bearish/20 text-bearish' :
                      article.eventSeverity === 'high' ? 'bg-caution/20 text-caution' :
                      'bg-bg-tertiary text-text-secondary'
                    }`}>
                      {article.eventType}
                    </span>
                  )}
                  {article.velocityScore && article.velocityScore > 0.3 && (
                    <span className="text-caution">🔥 {(article.velocityScore * 10).toFixed(0)} sources</span>
                  )}
                  {article.tickers && article.tickers.length > 0 && (
                    <span className="text-text-secondary">
                      {article.tickers.slice(0, 3).map(t => typeof t === 'string' ? t : t.ticker).join(', ')}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </a>
        ))}
        {articles.length === 0 && (
          <div className="px-4 py-10 text-center space-y-2">
            <p className="text-sm text-text-secondary">No articles ingested yet.</p>
            <p className="text-xs text-text-muted">
              Ingestion runs every 30 minutes. Tickers and sentiment labels appear after the NLP service processes each article.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
