'use client'

import { useState, useRef, useEffect } from 'react'
import { postChat, ChatMessage } from '@/lib/api'
import { Send, Bot, User, Loader2 } from 'lucide-react'

export default function ChatPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [toolsUsed, setToolsUsed] = useState<string[]>([])
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!input.trim() || loading) return

    const userMessage: ChatMessage = { role: 'user', content: input.trim() }
    const newHistory = [...messages, userMessage]
    setMessages(newHistory)
    setInput('')
    setLoading(true)

    try {
      const res = await postChat(userMessage.content, newHistory.slice(-20))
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
    <div className="flex flex-col h-full">
      <header className="flex-shrink-0 border-b border-border px-6 py-3">
        <h1 className="text-lg font-semibold text-text-primary">AI Chat — GeoThread Copilot</h1>
        <p className="text-xs text-text-muted mt-0.5">
          Ask about any ticker, portfolio, signals, macro events, or market analysis. Powered by Gemini Flash with live tool calls.
        </p>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-text-muted space-y-3">
            <Bot className="w-12 h-12 opacity-30" />
            <p className="text-sm">Ask me anything about the markets.</p>
            <div className="grid grid-cols-2 gap-2 max-w-md">
              {[
                'What are the top signals today?',
                'Analyze AAPL technicals and fundamentals',
                'How is my portfolio doing?',
                'What macro risks should I watch?',
              ].map(q => (
                <button
                  key={q}
                  onClick={() => setInput(q)}
                  className="text-xs text-left px-3 py-2 rounded-md border border-border hover:bg-bg-hover transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {msg.role === 'assistant' && (
              <div className="w-7 h-7 rounded-full bg-accent/20 flex items-center justify-center flex-shrink-0 mt-1">
                <Bot className="w-4 h-4 text-accent" />
              </div>
            )}
            <div
              className={`max-w-[75%] rounded-lg px-4 py-2.5 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-accent/20 text-text-primary'
                  : 'bg-bg-secondary text-text-primary border border-border'
              }`}
            >
              <pre className="whitespace-pre-wrap font-sans">{msg.content}</pre>
            </div>
            {msg.role === 'user' && (
              <div className="w-7 h-7 rounded-full bg-text-muted/20 flex items-center justify-center flex-shrink-0 mt-1">
                <User className="w-4 h-4 text-text-muted" />
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex gap-3">
            <div className="w-7 h-7 rounded-full bg-accent/20 flex items-center justify-center flex-shrink-0">
              <Loader2 className="w-4 h-4 text-accent animate-spin" />
            </div>
            <div className="bg-bg-secondary border border-border rounded-lg px-4 py-2.5 text-sm text-text-muted">
              Thinking...
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Tools Used */}
      {toolsUsed.length > 0 && (
        <div className="px-6 py-1.5 border-t border-border flex gap-2 flex-wrap">
          <span className="text-xs text-text-muted">Tools used:</span>
          {toolsUsed.map(t => (
            <span key={t} className="text-xs px-2 py-0.5 rounded bg-accent/10 text-accent">{t}</span>
          ))}
        </div>
      )}

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex-shrink-0 border-t border-border p-4">
        <div className="flex gap-3 max-w-4xl mx-auto">
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="Ask about any ticker, signals, portfolio risk..."
            className="flex-1 bg-bg-secondary border border-border rounded-lg px-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent"
            disabled={loading}
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="px-4 py-2.5 bg-accent text-white rounded-lg hover:bg-accent/80 transition-colors disabled:opacity-40"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  )
}
