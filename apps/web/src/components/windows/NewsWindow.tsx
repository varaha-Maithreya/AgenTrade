'use client'

import React, { useEffect, useState } from 'react'
import { getNews, type Article } from '@/lib/api'
import { formatRelativeTime, sentimentColor } from '@/lib/utils'
import { dispatchOpenWindow } from '@/lib/contexts/WorkspaceContext'

export function NewsWindow() {
  const [articles, setArticles] = useState<Article[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const load = async () => {
    setLoading(true)
    setError(false)
    try {
      const data = await getNews({ limit: 60 })
      setArticles(data)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-bg-base">
        <div className="text-[10px] text-text-muted uppercase tracking-widest animate-pulse">Loading News Feed...</div>
      </div>
    )
  }
  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 bg-bg-base">
        <p className="text-xs text-text-muted">Failed to load news</p>
        <button onClick={load} className="px-3 py-1 text-[10px] bg-accent text-white rounded-sm">Retry</button>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col bg-bg-base">
      {/* Header */}
      <div className="flex-shrink-0 flex items-center justify-between px-3 h-8 border-b border-border">
        <span className="panel-label">News Feed</span>
        <div className="flex items-center gap-2">
          <span className="text-[9px] text-text-muted">{articles.length} articles</span>
          <button onClick={load} className="text-[9px] text-accent hover:text-white transition-colors">↻ Refresh</button>
        </div>
      </div>

      {/* Article list */}
      <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-border-subtle">
        {articles.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-40 gap-2">
            <p className="text-xs text-text-secondary">No articles ingested yet.</p>
            <p className="text-[10px] text-text-muted">Run the news ingestion pipeline to populate articles.</p>
          </div>
        ) : articles.map(article => (
          <a
            key={article.id}
            href={article.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block px-3 py-2.5 hover:bg-bg-hover transition-colors"
          >
            <div className="flex items-start gap-2.5">
              <div className={`mt-1.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                (article.sentimentScore ?? 0) > 0.2 ? 'bg-bullish' :
                (article.sentimentScore ?? 0) < -0.2 ? 'bg-bearish' :
                'bg-caution'
              }`} />
              <div className="flex-1 min-w-0">
                <p className="text-[12px] font-medium text-text-primary leading-snug">{article.title}</p>
                {article.summary && (
                  <p className="text-[10px] text-text-muted mt-0.5 line-clamp-2 leading-relaxed">{article.summary}</p>
                )}
                <div className="flex items-center gap-2.5 mt-1.5 text-[9px] text-text-muted flex-wrap">
                  <span className="text-text-secondary">{article.sourceName}</span>
                  <span>{formatRelativeTime(article.publishedAt)}</span>
                  {article.sentimentLabel && (
                    <span className={sentimentColor(article.sentimentScore ?? 0)}>
                      {article.sentimentLabel}{article.sentimentScore != null && ` (${(article.sentimentScore * 100).toFixed(0)})`}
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
                  {article.velocityScore != null && article.velocityScore > 0.3 && (
                    <span className="text-caution">🔥 {(article.velocityScore * 10).toFixed(0)} sources</span>
                  )}
                  {article.tickers && article.tickers.length > 0 && (
                    <div className="flex items-center gap-1">
                      {article.tickers.slice(0, 3).map((t, i) => {
                        const sym = typeof t === 'string' ? t : t.ticker
                        return (
                          <button
                            key={`${sym}-${i}`}
                            onClick={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              dispatchOpenWindow('ANALYSIS', `Analysis: ${sym}`, { ticker: sym })
                            }}
                            className="px-1 bg-bg-elevated border border-border text-text-secondary hover:text-accent hover:border-accent/50 rounded-sm transition-colors"
                          >
                            {sym}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </a>
        ))}
      </div>
    </div>
  )
}
