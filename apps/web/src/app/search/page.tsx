'use client'

import { useSearchParams, useRouter } from 'next/navigation'
import { useState, useEffect, Suspense } from 'react'
import { Search as SearchIcon, Loader2, ExternalLink, TrendingUp, BarChart3, Clock, ArrowRight } from 'lucide-react'
import { searchArticles, webSearch, type Article, type WebSearchResult } from '@/lib/api'
import { cn } from '@/lib/utils'
import Link from 'next/link'

function SearchResults() {
  const searchParams = useSearchParams()
  const initialQuery = searchParams.get('q') || ''
  const [query, setQuery] = useState(initialQuery)
  const [activeQuery, setActiveQuery] = useState(initialQuery)
  const [articles, setArticles] = useState<Article[]>([])
  const [webResults, setWebResults] = useState<WebSearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [mode, setActiveMode] = useState<'INTERNAL' | 'WEB'>('INTERNAL')
  const router = useRouter()

  useEffect(() => {
    if (initialQuery) {
      handleSearch(initialQuery)
    }
  }, [initialQuery])

  async function handleSearch(q: string) {
    if (!q.trim()) return
    setLoading(true)
    setActiveQuery(q)
    
    // Update URL without refresh
    const params = new URLSearchParams(window.location.search)
    params.set('q', q)
    window.history.replaceState(null, '', `?${params.toString()}`)

    try {
      if (mode === 'INTERNAL') {
        const data = await searchArticles(q)
        setArticles(data)
      } else {
        const data = await webSearch(q)
        setWebResults(data)
      }
    } catch (err) {
      console.error('Search failed', err)
    } finally {
      setLoading(false)
    }
  }

  const isTicker = /^[A-Z]{1,5}$/.test(activeQuery.toUpperCase().trim())

  return (
    <div className="flex flex-col h-full bg-bg-primary">
      {/* Search Header */}
      <div className="border-b border-border bg-bg-secondary/50 p-4 sticky top-0 z-10 backdrop-blur-md">
        <div className="max-w-5xl mx-auto flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <div className="relative flex-1">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
              <input
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSearch(query)}
                placeholder="Search institutional intelligence..."
                className="w-full bg-bg-primary border border-border rounded-sm py-2 pl-10 pr-4 text-sm focus:border-accent focus:ring-1 focus:ring-accent outline-none transition-all font-mono"
              />
            </div>
            <button 
              onClick={() => handleSearch(query)}
              disabled={loading}
              className="bg-accent hover:bg-accent-hover text-white text-xs font-black uppercase tracking-widest px-6 py-2 transition-all disabled:opacity-50 h-[38px]"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Execute'}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex gap-4">
              <button 
                onClick={() => { setActiveMode('INTERNAL'); handleSearch(query) }}
                className={cn(
                  "text-[10px] font-black uppercase tracking-[0.2em] pb-1 border-b-2 transition-all",
                  mode === 'INTERNAL' ? "border-accent text-accent" : "border-transparent text-text-muted hover:text-text-secondary"
                )}
              >
                Intelligence DB
              </button>
              <button 
                onClick={() => { setActiveMode('WEB'); handleSearch(query) }}
                className={cn(
                  "text-[10px] font-black uppercase tracking-[0.2em] pb-1 border-b-2 transition-all",
                  mode === 'WEB' ? "border-accent text-accent" : "border-transparent text-text-muted hover:text-text-secondary"
                )}
              >
                Global Web
              </button>
            </div>
            <div className="text-[10px] text-text-disabled font-mono uppercase">
              Found {mode === 'INTERNAL' ? articles.length : webResults.length} records for "{activeQuery}"
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-auto">
        <div className="max-w-5xl mx-auto p-6 grid grid-cols-12 gap-8">
          {/* Results Column */}
          <div className="col-span-12 lg:col-span-8 space-y-6">
            {loading ? (
              <div className="flex flex-col items-center justify-center py-20 gap-4">
                <Loader2 className="w-8 h-8 text-accent animate-spin" />
                <span className="text-[10px] font-black text-text-muted uppercase tracking-[0.3em] animate-pulse">Syncing Intelligence...</span>
              </div>
            ) : mode === 'INTERNAL' ? (
              <div className="space-y-4">
                {articles.map((art) => (
                  <div key={art.id} className="group bg-bg-secondary/30 border border-border hover:border-accent/30 p-4 transition-all hover:bg-bg-secondary/50">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black text-accent uppercase">{art.sourceName}</span>
                        <div className="w-1 h-1 rounded-full bg-text-disabled" />
                        <span className="text-[10px] text-text-muted font-mono">{new Date(art.publishedAt).toLocaleString()}</span>
                      </div>
                      {art.sentimentScore !== undefined && (
                        <div className={cn(
                          "text-[9px] font-black px-1.5 py-0.5 border uppercase tracking-tighter",
                          (art.sentimentScore ?? 0) >= 0.6 ? "border-bullish text-bullish bg-bullish/5" :
                          (art.sentimentScore ?? 0) <= 0.4 ? "border-bearish text-bearish bg-bearish/5" :
                          "border-text-muted text-text-muted bg-text-muted/5"
                        )}>
                          SENT: {((art.sentimentScore ?? 0) * 100).toFixed(0)}
                        </div>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-text-primary mb-2 group-hover:text-white transition-colors line-clamp-2">{art.title}</h3>
                    <p className="text-xs text-text-secondary line-clamp-2 mb-4 leading-relaxed">{art.summary}</p>
                    <div className="flex items-center justify-between">
                      <div className="flex gap-2">
                        {Array.isArray(art.tickers) && art.tickers.map((t: any) => (
                          <Link 
                            key={typeof t === 'string' ? t : t.ticker} 
                            href={`/analysis/${typeof t === 'string' ? t : t.ticker}`}
                            className="text-[9px] font-bold text-accent bg-accent/10 border border-accent/20 px-2 py-0.5 hover:bg-accent hover:text-white transition-all"
                          >
                            ${typeof t === 'string' ? t : t.ticker}
                          </Link>
                        ))}
                      </div>
                      <a 
                        href={art.url} 
                        target="_blank" 
                        rel="noreferrer"
                        className="text-[10px] font-black text-text-muted hover:text-accent flex items-center gap-1.5 uppercase transition-all"
                      >
                        Source <ExternalLink size={10} />
                      </a>
                    </div>
                  </div>
                ))}
                {articles.length === 0 && !loading && (
                  <div className="py-20 text-center border border-dashed border-border">
                    <p className="text-xs text-text-muted uppercase tracking-widest">No internal intelligence records found</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {webResults.map((res, i) => (
                  <div key={i} className="bg-bg-secondary/30 border border-border p-4 hover:bg-bg-secondary/50 transition-all">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[10px] font-mono text-text-disabled truncate max-w-[300px]">{res.url}</span>
                      <ExternalLink size={10} className="text-text-disabled" />
                    </div>
                    <a href={res.url} target="_blank" rel="noreferrer" className="block mb-2">
                      <h3 className="text-sm font-bold text-accent hover:underline leading-tight">{res.title}</h3>
                    </a>
                    <p className="text-xs text-text-secondary leading-relaxed line-clamp-3">{res.snippet}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sidebar Tools */}
          <div className="col-span-12 lg:col-span-4 space-y-6">
            {/* Quick Analysis Card */}
            {isTicker && (
              <div className="bg-bg-elevated border border-accent/20 p-5 shadow-[0_0_20px_rgba(79,110,247,0.1)]">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 bg-accent flex items-center justify-center font-black text-white text-lg">
                    {activeQuery.toUpperCase().trim()}
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-text-primary uppercase tracking-widest">Entity Detected</h4>
                    <p className="text-[10px] text-text-muted font-mono uppercase">Primary Subject Found</p>
                  </div>
                </div>
                <div className="space-y-3">
                  <Link 
                    href={`/analysis/${activeQuery.toUpperCase().trim()}`}
                    className="w-full flex items-center justify-between p-3 bg-bg-secondary hover:bg-accent/10 border border-border hover:border-accent/40 transition-all group"
                  >
                    <div className="flex items-center gap-3">
                      <TrendingUp size={14} className="text-accent" />
                      <span className="text-[10px] font-bold uppercase">Technical Analysis</span>
                    </div>
                    <ArrowRight size={12} className="text-text-disabled group-hover:text-accent group-hover:translate-x-1 transition-all" />
                  </Link>
                  <Link 
                    href={`/quant?ticker=${activeQuery.toUpperCase().trim()}`}
                    className="w-full flex items-center justify-between p-3 bg-bg-secondary hover:bg-accent/10 border border-border hover:border-accent/40 transition-all group"
                  >
                    <div className="flex items-center gap-3">
                      <BarChart3 size={14} className="text-accent" />
                      <span className="text-[10px] font-bold uppercase">Quantitative Models</span>
                    </div>
                    <ArrowRight size={12} className="text-text-disabled group-hover:text-accent group-hover:translate-x-1 transition-all" />
                  </Link>
                </div>
              </div>
            )}

            {/* Station Status */}
            <div className="bg-bg-secondary/50 border border-border p-4">
              <div className="flex items-center gap-2 mb-4">
                <Clock size={12} className="text-text-muted" />
                <span className="text-[10px] font-black text-text-muted uppercase tracking-widest">Station Stats</span>
              </div>
              <div className="space-y-3 font-mono text-[9px]">
                <div className="flex justify-between border-b border-border/50 pb-1">
                  <span className="text-text-disabled uppercase">Server</span>
                  <span className="text-text-secondary">GT-NODE-ALPHA</span>
                </div>
                <div className="flex justify-between border-b border-border/50 pb-1">
                  <span className="text-text-disabled uppercase">Latency</span>
                  <span className="text-bullish">12ms</span>
                </div>
                <div className="flex justify-between border-b border-border/50 pb-1">
                  <span className="text-text-disabled uppercase">Indexer</span>
                  <span className="text-text-secondary">ELASTIC-V8</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-disabled uppercase">Last Sync</span>
                  <span className="text-text-secondary">{new Date().toLocaleTimeString()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function SearchPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-8 h-8 text-accent animate-spin" />
      </div>
    }>
      <SearchResults />
    </Suspense>
  )
}
