'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { executePython, getPythonTemplates, type PythonTemplate } from '@/lib/api'

interface Props {
  ticker: string
  prices?: Array<{
    date: string
    open: number
    high: number
    low: number
    close: number
    volume: number
  }>
}

export function PythonTerminal({ ticker, prices }: Props) {
  const [code, setCode] = useState(
    `# Python Coder — ${ticker}\n# Available: prices (list[dict]), volumes (list[float]), ticker (str)\nimport numpy as np\n\ncloses = [p['close'] for p in prices]\nprint(f"Ticker: {ticker}")\nprint(f"Data points: {len(closes)}")\nprint(f"Last close: \${closes[-1]:.2f}")\n`
  )
  const [output, setOutput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [plots, setPlots] = useState<string[]>([])
  const [running, setRunning] = useState(false)
  const [templates, setTemplates] = useState<PythonTemplate[]>([])
  const [showTemplates, setShowTemplates] = useState(false)
  const [loadingTemplates, setLoadingTemplates] = useState(false)
  const outputRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const templateRef = useRef<HTMLDivElement>(null)

  const lineCount = code.split('\n').length

  // Close templates dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (templateRef.current && !templateRef.current.contains(e.target as Node)) {
        setShowTemplates(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Auto-scroll output
  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight
    }
  }, [output, error, plots])

  const handleRun = useCallback(async () => {
    setRunning(true)
    setOutput('')
    setError(null)
    setPlots([])
    try {
      const context = {
        ticker,
        prices: prices ?? [],
        volumes: (prices ?? []).map((p) => p.volume),
      }
      const res = await executePython(code, context)
      setOutput(res.output ?? '')
      setError(res.error ?? null)
      setPlots(res.plots ?? [])
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Execution failed')
    } finally {
      setRunning(false)
    }
  }, [code, ticker, prices])

  const handleLoadTemplates = useCallback(async () => {
    if (templates.length > 0) {
      setShowTemplates((v) => !v)
      return
    }
    setLoadingTemplates(true)
    try {
      const res = await getPythonTemplates()
      setTemplates(res)
      setShowTemplates(true)
    } catch {
      setTemplates([])
      setShowTemplates(true)
    } finally {
      setLoadingTemplates(false)
    }
  }, [templates.length])

  const applyTemplate = useCallback((t: PythonTemplate) => {
    setCode(t.code)
    setShowTemplates(false)
    textareaRef.current?.focus()
  }, [])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      // Ctrl/Cmd + Enter to run
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        handleRun()
        return
      }
      // Tab inserts 4 spaces
      if (e.key === 'Tab') {
        e.preventDefault()
        const ta = e.currentTarget
        const start = ta.selectionStart
        const end = ta.selectionEnd
        const val = ta.value
        const updated = val.substring(0, start) + '    ' + val.substring(end)
        setCode(updated)
        requestAnimationFrame(() => {
          ta.selectionStart = ta.selectionEnd = start + 4
        })
      }
    },
    [handleRun]
  )

  const priceCount = prices?.length ?? 0

  return (
    <div className="flex flex-col h-full bg-bg-card border border-border rounded-lg overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-bg-elevated shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-text-primary tracking-wide uppercase">
            Python Coder
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-accent/15 text-accent">
            {ticker}
          </span>
          <span className="text-[10px] text-text-muted tabular-nums">
            {priceCount} bars
          </span>
        </div>
        <div className="flex items-center gap-2">
          {/* Templates */}
          <div className="relative" ref={templateRef}>
            <button
              onClick={handleLoadTemplates}
              disabled={loadingTemplates}
              className="text-[10px] px-2 py-1 rounded border border-border text-text-muted hover:text-text-primary hover:border-accent/50 transition-colors"
            >
              {loadingTemplates ? 'Loading…' : 'Templates ▾'}
            </button>
            {showTemplates && (
              <div className="absolute right-0 top-full mt-1 w-72 bg-bg-elevated border border-border rounded-lg shadow-xl z-50 max-h-64 overflow-y-auto">
                {templates.length === 0 ? (
                  <div className="p-3 text-[10px] text-text-muted">
                    No templates available
                  </div>
                ) : (
                  templates.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => applyTemplate(t)}
                      className="w-full text-left px-3 py-2 hover:bg-bg-base transition-colors border-b border-border last:border-b-0"
                    >
                      <div className="text-xs font-medium text-text-primary">
                        {t.name}
                      </div>
                      <div className="text-[10px] text-text-muted mt-0.5 line-clamp-2">
                        {t.description}
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Run */}
          <button
            onClick={handleRun}
            disabled={running || !code.trim()}
            className="flex items-center gap-1 text-[10px] font-semibold px-3 py-1 rounded bg-accent text-white hover:bg-accent/80 disabled:opacity-40 transition-colors"
          >
            {running ? (
              <svg
                className="animate-spin h-3 w-3"
                viewBox="0 0 24 24"
                fill="none"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
            ) : (
              <svg className="h-3 w-3" viewBox="0 0 16 16" fill="currentColor">
                <path d="M4 2l10 6-10 6V2z" />
              </svg>
            )}
            {running ? 'Running…' : 'Run'}
          </button>
        </div>
      </div>

      {/* Code Editor */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div className="flex flex-col flex-1 min-h-0">
          {/* Editor area */}
          <div className="flex flex-1 min-h-0 bg-[#0d1117]">
            {/* Line numbers */}
            <div className="select-none text-right pr-2 pl-2 pt-3 pb-3 text-[11px] font-mono leading-[1.45] text-text-muted/40 bg-[#0d1117] border-r border-border/30 shrink-0 overflow-hidden">
              {Array.from({ length: lineCount }, (_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            {/* Textarea */}
            <textarea
              ref={textareaRef}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={handleKeyDown}
              spellCheck={false}
              className="flex-1 resize-none bg-transparent text-[#e6edf3] font-mono text-[12px] leading-[1.45] p-3 outline-none caret-accent placeholder:text-text-muted/40 min-h-0 overflow-auto"
              placeholder="# Write Python code here…"
            />
          </div>

          {/* Keyboard hint */}
          <div className="flex items-center justify-between px-3 py-1 bg-bg-elevated border-t border-border/50 shrink-0">
            <span className="text-[9px] text-text-muted">
              Ctrl+Enter to run &middot; Tab for indent
            </span>
            <span className="text-[9px] text-text-muted tabular-nums">
              {lineCount} lines
            </span>
          </div>

          {/* Output area */}
          <div
            ref={outputRef}
            className="border-t border-border bg-[#0a0e14] min-h-[100px] max-h-[260px] overflow-y-auto px-3 py-2 shrink-0"
          >
            <div className="text-[10px] font-semibold text-text-muted uppercase tracking-wider mb-1">
              Output
            </div>
            {!output && !error && plots.length === 0 && (
              <div className="text-[11px] font-mono text-text-muted/50 italic">
                Run code to see output…
              </div>
            )}
            {output && (
              <pre className="text-[11px] font-mono leading-relaxed text-bullish whitespace-pre-wrap break-words">
                {output}
              </pre>
            )}
            {error && (
              <pre className="text-[11px] font-mono leading-relaxed text-bearish whitespace-pre-wrap break-words mt-1">
                {error}
              </pre>
            )}
            {plots.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                {plots.map((b64, i) => (
                  <img
                    key={i}
                    src={`data:image/png;base64,${b64}`}
                    alt={`Plot ${i + 1}`}
                    className="rounded border border-border w-full"
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
