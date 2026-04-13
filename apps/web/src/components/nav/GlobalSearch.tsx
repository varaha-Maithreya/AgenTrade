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
      if (e.key === 'Escape') setOpen(false)
    }
    const handleOpen = () => setOpen(true)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('openGlobalSearch', handleOpen)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('openGlobalSearch', handleOpen)
    }
  }, [])

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 10)
      setQuery('')
      setResults([])
    }
  }, [open])

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (query.length < 2) {
        setResults([])
        return
      }
      setLoading(true)
      try {
        const data = await searchArticles(query)
        setResults(data.slice(0, 5))
      } catch (err) {
        console.error('Search failed', err)
      } finally {
        setLoading(false)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [query])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const totalItems = results.length + 2 // Ticker search + results + full search
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex(prev => (prev + 1) % totalItems)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex(prev => (prev - 1 + totalItems) % totalItems)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (selectedIndex === 0 && query.trim()) {
        if (/^[A-Za-z]{1,5}$/.test(query.trim())) {
          router.push(`/analysis/${query.toUpperCase().trim()}`)
          setOpen(false)
        }
      } else if (selectedIndex === results.length + 1) {
        router.push(`/search?q=${encodeURIComponent(query)}`)
        setOpen(false)
      } else if (results[selectedIndex - 1]) {
        window.open(results[selectedIndex - 1].url, '_blank')
        setOpen(false)
      }
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[10000] bg-black/60 backdrop-blur-sm flex items-start justify-center pt-[15vh] p-4" onClick={() => setOpen(false)}>
      <div 
        className="w-full max-w-2xl bg-bg-secondary border border-border shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border bg-bg-tertiary">
          <SearchIcon className="w-5 h-5 text-text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search tickers, news, or quantitative models..."
            className="flex-1 bg-transparent border-none outline-none text-sm text-text-primary placeholder:text-text-disabled font-medium"
          />
          <div className="flex items-center gap-2">
            <kbd className="px-1.5 py-0.5 rounded border border-border bg-bg-base text-[10px] text-text-muted font-mono">ESC</kbd>
            <button onClick={() => setOpen(false)} className="text-text-muted hover:text-text-primary transition-colors">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto max-h-[60vh] custom-scrollbar">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="w-6 h-6 text-accent animate-spin" />
              <p className="text-[10px] font-black text-text-muted uppercase tracking-[0.2em]">Searching Terminal DB...</p>
            </div>
          ) : (
            <div className="py-2">
              {query.trim() && /^[A-Za-z]{1,5}$/.test(query.trim()) && (
                <button
                  onClick={() => { router.push(`/analysis/${query.toUpperCase().trim()}`); setOpen(false) }}
                  className={cn(
                    "w-full flex items-center gap-3 px-4 py-3 text-left transition-colors border-l-2",
                    selectedIndex === 0 ? "bg-bg-elevated border-accent text-text-primary" : "hover:bg-bg-hover border-transparent text-text-secondary"
                  )}
                  onMouseEnter={() => setSelectedIndex(0)}
                >
                  <div className="w-8 h-8 bg-accent/10 border border-accent/20 flex items-center justify-center font-black text-accent text-xs">
                    {query.toUpperCase()}
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-tight">Open Ticker Analysis</p>
                    <p className="text-[10px] text-text-muted">Real-time technical & fundamental data</p>
                  </div>
                </button>
              )}

              {results.length > 0 && (
                <div className="mt-2 px-2 border-t border-border/50 pt-2">
                  <p className="text-[9px] font-black text-text-muted uppercase tracking-widest px-2 mb-1">Intelligence Matches</p>
                  {results.map((article, i) => (
                    <button
                      key={article.id}
                      onClick={() => { window.open(article.url, '_blank'); setOpen(false) }}
                      className={cn(
                        "w-full flex flex-col gap-0.5 px-3 py-2 rounded text-left transition-all",
                        selectedIndex === (i + 1) ? "bg-bg-elevated shadow-lg" : "hover:bg-bg-hover"
                      )}
                      onMouseEnter={() => setSelectedIndex(i + 1)}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-accent uppercase tracking-tighter">{article.sourceName}</span>
                        <span className="text-[9px] text-text-disabled font-mono">{new Date(article.publishedAt).toLocaleDateString()}</span>
                      </div>
                      <p className="text-xs font-bold text-text-primary line-clamp-1">{article.title}</p>
                    </button>
                  ))}
                  
                  <button
                    onClick={() => { router.push(`/search?q=${encodeURIComponent(query)}`); setOpen(false) }}
                    className={cn(
                      "w-full flex items-center gap-3 px-3 py-3 mt-2 rounded border border-dashed transition-all",
                      selectedIndex === (results.length + 1) ? "bg-accent/5 border-accent/40 shadow-inner" : "border-border hover:border-text-muted"
                    )}
                    onMouseEnter={() => setSelectedIndex(results.length + 1)}
                  >
                    <SearchIcon className="w-4 h-4 text-accent" />
                    <div>
                      <p className="text-xs font-black text-text-primary uppercase tracking-tight">Search Full Intelligence DB</p>
                      <p className="text-[9px] text-text-muted font-mono">HYBRID EXECUTION: "{query}"</p>
                    </div>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
