'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Search as SearchIcon, Loader2, X, Command } from 'lucide-react'
import { cn } from '@/lib/utils'
import { searchArticles, type Article } from '@/lib/api'

export function GlobalSearch() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Article[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setOpen(true)
      }
      if (e.key === '/') {
        // Only if not already focusing an input
        if (document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
          e.preventDefault()
          setOpen(true)
        }
      }
      if (e.key === 'Escape') {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 10)
    } else {
      setQuery('')
      setResults([])
    }
  }, [open])

  useEffect(() => {
    if (!query.trim()) {
      setResults([])
      return
    }

    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const data = await searchArticles(query)
        setResults(Array.isArray(data) ? data : [])
        setSelectedIndex(0)
      } catch (err) {
        console.error('Search failed', err)
      } finally {
        setLoading(false)
      }
    }, 300)

    return () => clearTimeout(timer)
  }, [query])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex(prev => (prev + 1) % (results.length + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex(prev => (prev - 1 + results.length + 1) % (results.length + 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (selectedIndex === 0 && query.trim()) {
        // If it looks like a ticker, go to analysis
        if (/^[A-Z]{1,5}$/.test(query.toUpperCase().trim())) {
          router.push(`/analysis/${query.toUpperCase().trim()}`)
          setOpen(false)
        }
      } else if (results[selectedIndex - 1]) {
        window.open(results[selectedIndex - 1].url, '_blank')
        setOpen(false)
      }
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[15vh] px-4 bg-black/40 backdrop-blur-[2px]" onClick={() => setOpen(false)}>
      <div 
        className="w-full max-w-2xl bg-bg-secondary border border-border rounded-lg shadow-2xl overflow-hidden animate-fade-in-up"
        onClick={e => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center px-4 h-12 border-b border-border">
          <SearchIcon className="w-4 h-4 text-text-muted mr-3" />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search news, tickers (e.g. NVDA), or macro events..."
            className="flex-1 bg-transparent border-0 outline-none text-sm text-text-primary placeholder:text-text-muted h-full"
          />
          <div className="flex items-center gap-2">
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 text-accent animate-spin" />
            ) : (
              <kbd className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-border bg-bg-tertiary text-[10px] text-text-muted font-mono">
                ESC
              </kbd>
            )}
            <button onClick={() => setOpen(false)} className="p-1 hover:bg-bg-elevated rounded text-text-muted hover:text-text-primary">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Results Area */}
        <div className="max-h-[60vh] overflow-y-auto">
          {!query.trim() ? (
            <div className="p-8 text-center">
              <Command className="w-8 h-8 text-text-muted opacity-20 mx-auto mb-3" />
              <p className="text-xs text-text-muted">Type a ticker or keyword to search the intelligence database</p>
              <div className="flex justify-center gap-4 mt-4">
                <span className="text-[10px] text-text-muted">Try: <button onClick={() => setQuery('NVDA')} className="text-accent hover:underline">NVDA</button></span>
                <span className="text-[10px] text-text-muted"><button onClick={() => setQuery('Fed rate cut')} className="text-accent hover:underline">Fed rate cut</button></span>
                <span className="text-[10px] text-text-muted"><button onClick={() => setQuery('AI chips')} className="text-accent hover:underline">AI chips</button></span>
              </div>
            </div>
          ) : (
            <div className="p-2 space-y-1">
              {/* Ticker Quick Action */}
              {/^[A-Za-z]{1,5}$/.test(query.trim()) && (
                <button
                  onClick={() => { router.push(`/analysis/${query.toUpperCase().trim()}`); setOpen(false) }}
                  className={cn(
                    "w-full flex items-center justify-between px-3 py-2.5 rounded text-left transition-colors",
                    selectedIndex === 0 ? "bg-accent/10 border border-accent/20" : "hover:bg-bg-elevated border border-transparent"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded bg-accent/20 border border-accent/30 flex items-center justify-center text-xs font-bold text-accent">
                      {query.toUpperCase().trim()}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-text-primary">Analyze {query.toUpperCase().trim()}</p>
                      <p className="text-[10px] text-text-muted uppercase tracking-wider font-medium">Quick Quote & Full Intelligence Report</p>
                    </div>
                  </div>
                  <kbd className="text-[10px] text-text-muted font-mono">ENTER</kbd>
                </button>
              )}

              {/* News Results */}
              {results.length > 0 && (
                <div className="pt-2 px-2">
                  <p className="text-[9px] font-bold text-text-muted uppercase tracking-widest mb-2 px-1">News Intelligence</p>
                  {results.map((article, i) => (
                    <button
                      key={article.id}
                      onClick={() => { window.open(article.url, '_blank'); setOpen(false) }}
                      className={cn(
                        "w-full flex flex-col gap-0.5 px-3 py-2 rounded text-left transition-colors",
                        selectedIndex === (i + 1) ? "bg-bg-elevated border border-border" : "hover:bg-bg-hover border border-transparent"
                      )}
                      onMouseEnter={() => setSelectedIndex(i + 1)}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-accent">{article.sourceName}</span>
                        <span className="text-[10px] text-text-muted">{new Date(article.publishedAt).toLocaleDateString()}</span>
                      </div>
                      <p className="text-xs font-medium text-text-primary line-clamp-1">{article.title}</p>
                      {article.summary && <p className="text-[10px] text-text-muted line-clamp-1">{article.summary}</p>}
                    </button>
                  ))}
                </div>
              )}

              {query.trim() && !loading && results.length === 0 && !/^[A-Za-z]{1,5}$/.test(query.trim()) && (
                <div className="p-8 text-center text-xs text-text-muted">
                  No articles found for "{query}".
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-4 px-4 py-2 bg-bg-tertiary border-t border-border text-[10px] text-text-muted font-medium">
          <div className="flex items-center gap-1.5">
            <kbd className="px-1 py-0.5 rounded border border-border bg-bg-base font-mono">↑↓</kbd>
            <span>Navigate</span>
          </div>
          <div className="flex items-center gap-1.5">
            <kbd className="px-1 py-0.5 rounded border border-border bg-bg-base font-mono">ENTER</kbd>
            <span>Select</span>
          </div>
          <div className="flex items-center gap-1.5">
            <kbd className="px-1 py-0.5 rounded border border-border bg-bg-base font-mono">ESC</kbd>
            <span>Close</span>
          </div>
        </div>
      </div>
    </div>
  )
}
