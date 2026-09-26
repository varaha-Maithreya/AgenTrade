'use client'

import { useState, useRef, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { Bot, X, Send, Loader2, MessageSquare } from 'lucide-react'
import { postChat, ChatMessage, getChatActivity } from '@/lib/api'

const SUGGESTIONS = [
  "Top signals today?",
  "Analyze AAPL",
  "Portfolio risk summary",
  "Macro risks to watch",
]

export function ChatPanel() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [activity, setActivity] = useState('analysing...')
  const [sessionId, setSessionId] = useState('')
  const [toolsUsed, setToolsUsed] = useState<string[]>([])
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, open])

  // Poll for activity when loading
  useEffect(() => {
    if (!loading || !sessionId) {
      setActivity('analysing...')
      return
    }

    const interval = setInterval(async () => {
      try {
        const data = await getChatActivity(sessionId)
        if (data.activity) setActivity(data.activity.toLowerCase())
      } catch (err) {
        // Silently fail polling
      }
    }, 1500)

    return () => clearInterval(interval)
  }, [loading, sessionId])

  // Don't render on the dedicated chat page (redundant)
  if (pathname === '/chat') return null

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!input.trim() || loading) return

    // Generate session ID locally if it doesn't exist to enable immediate activity polling
    const currentSessionId = sessionId || `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
    if (!sessionId) setSessionId(currentSessionId)

    const userMsg: ChatMessage = { role: 'user', content: input.trim() }
    const history = [...messages, userMsg]
    setMessages(history)
    setInput('')
    setLoading(true)

    try {
      // Send the current message AND previous history
      const res = await postChat(userMsg.content, messages.slice(-10), undefined, currentSessionId)
      setMessages(prev => [...prev, { role: 'assistant', content: res.response || res.reply || 'No response' }])
      setToolsUsed(Array.isArray(res.toolsUsed) ? res.toolsUsed : [])
    } catch (err: unknown) {
      const msg = err instanceof Error && err.message.includes('429')
        ? 'AI rate limited — please wait a moment and try again.'
        : 'Failed to reach AI. The service may be starting up.'
      setMessages(prev => [...prev, { role: 'assistant', content: msg }])
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {/* ... toggle button ... */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-4 right-4 z-50 w-auto px-4 h-10 rounded-sm bg-ai border border-ai/40 flex items-center gap-2 justify-center text-white shadow-lg hover:bg-ai/80 transition-colors"
          title="Open AI Copilot"
          aria-label="Open AI Chat"
        >
          <MessageSquare className="w-4 h-4" />
          <span className="text-xs font-semibold">AI Chat</span>
          {messages.length > 0 && (
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-bearish text-white text-[9px] font-bold flex items-center justify-center">
              {messages.length > 9 ? '9+' : messages.length}
            </span>
          )}
        </button>
      )}

      {/* Embedded right panel */}
      {open && (
        <div className="w-72 flex-shrink-0 border-l border-border bg-bg-secondary flex flex-col h-full">
          {/* ... header ... */}
          <div className="h-9 flex-shrink-0 flex items-center justify-between px-3 border-b border-border bg-bg-base">
            <div className="flex items-center gap-2">
              <Bot className="w-3.5 h-3.5 text-ai" />
              <span className="panel-label text-ai">AI Copilot</span>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => { setMessages([]); setToolsUsed([]); setSessionId('') }}
                  className="text-[10px] text-text-muted hover:text-text-secondary px-1.5 py-0.5 rounded-sm hover:bg-bg-elevated transition-colors"
                >
                  clear
                </button>
              )}
              <button
                type="button"
                aria-label="Close AI Chat"
                onClick={() => setOpen(false)}
                className="w-6 h-6 flex items-center justify-center rounded-sm text-text-muted hover:text-text-primary hover:bg-bg-elevated transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* ... tools ... */}
          {toolsUsed.length > 0 && (
            <div className="px-3 py-1 bg-ai-bg border-b border-border flex gap-1 flex-wrap">
              <span className="text-[10px] text-ai">Tools:</span>
              {toolsUsed.map(t => (
                <span key={t} className="text-[10px] text-ai">{t}</span>
              ))}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {/* ... suggestions ... */}
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full gap-3 pb-4">
                <Bot className="w-8 h-8 opacity-20 text-ai" />
                <p className="text-[11px] text-text-muted text-center leading-relaxed">
                  Ask about any ticker, portfolio, signals, or market conditions.
                </p>
                <div className="w-full grid grid-cols-1 gap-1">
                  {SUGGESTIONS.map(s => (
                    <button
                      key={s}
                      onClick={() => setInput(s)}
                      className="text-[10px] text-left px-2 py-1.5 border border-ai/30 text-ai hover:bg-ai-bg rounded-sm transition-colors"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg, i) => (
              <div
                key={i}
                className={`flex gap-2 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <Bot className="w-3 h-3 text-ai flex-shrink-0 mt-1" />
                )}
                <div
                  className={`max-w-[88%] px-2.5 py-2 text-[11px] leading-relaxed rounded-sm ${
                    msg.role === 'user'
                      ? 'bg-bg-elevated border border-border text-text-primary rounded-tr-none'
                      : 'bg-ai-bg border border-l-2 border-ai/20 border-l-ai text-text-primary rounded-tl-none'
                  }`}
                >
                  <pre className="whitespace-pre-wrap font-sans">{msg.content}</pre>
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex gap-2 items-center text-[10px] text-text-muted italic">
                <Loader2 className="w-3 h-3 text-ai animate-spin flex-shrink-0" />
                {activity}
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          <form onSubmit={handleSubmit} className="flex-shrink-0 border-t border-border">
            <div className="flex gap-0">
              <input
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="Ask about any ticker or signal…"
                aria-label="Message the AI copilot"
                className="flex-1 bg-bg-base border-0 border-r border-border-focus px-3 py-2 text-[11px] text-text-primary placeholder:text-text-muted focus:outline-none h-9"
                style={{ borderRight: '1px solid var(--color-border-focus)' }}
                disabled={loading}
              />
              <button
                type="submit"
                aria-label="Send message"
                disabled={loading || !input.trim()}
                className="w-9 h-9 flex items-center justify-center bg-ai text-white hover:bg-ai/80 transition-colors disabled:opacity-40 flex-shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  )
}
