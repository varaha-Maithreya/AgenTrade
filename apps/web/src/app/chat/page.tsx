'use client'

import { useState, useRef, useEffect } from 'react'
import { postChat, getChatStatus, getChatSessions, getChatHistory, deleteChatSession, getChatActivity, ChatMessage, ChatStatus, ChatSession } from '@/lib/api'
import { Send, Bot, User, Loader2, Info, X, Zap, Cpu, Settings, History, Plus, MessageSquare, Trash2 } from 'lucide-react'

export default function ChatPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [activity, setActivity] = useState<string>('Analyzing market data...')
  const [status, setStatus] = useState<ChatStatus | null>(null)
  const [showStats, setShowStats] = useState(false)
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [currentSessionId, setCurrentSessionId] = useState<string | undefined>(undefined)
  const [showHistory, setShowHistory] = useState(true)
  const bottomRef = useRef<HTMLDivElement>(null)
  const activityIntervalRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, activity])

  useEffect(() => {
    fetchStatus()
    fetchSessions()
    const interval = setInterval(fetchStatus, 30000)
    return () => clearInterval(interval)
  }, [])

  // Poll for activity while loading
  useEffect(() => {
    if (loading && currentSessionId) {
      setActivity('Thinking...')
      activityIntervalRef.current = setInterval(async () => {
        try {
          const res = await getChatActivity(currentSessionId)
          if (res.activity) setActivity(res.activity)
        } catch (err) {
          // Silent fail for activity polling
        }
      }, 1500)
    } else {
      if (activityIntervalRef.current) clearInterval(activityIntervalRef.current)
    }
    return () => {
      if (activityIntervalRef.current) clearInterval(activityIntervalRef.current)
    }
  }, [loading, currentSessionId])

  async function fetchStatus() {
    try {
      const s = await getChatStatus()
      setStatus(s)
    } catch (err) {
      console.error('Failed to fetch AI status', err)
    }
  }

  async function fetchSessions() {
    try {
      const res = await getChatSessions()
      setSessions(res.sessions.sort((a, b) => b.lastMessageAt - a.lastMessageAt))
    } catch (err) {
      console.error('Failed to fetch sessions', err)
    }
  }

  async function loadSession(sessionId: string) {
    setLoading(true)
    try {
      const res = await getChatHistory(sessionId)
      setMessages(res.history)
      setCurrentSessionId(sessionId)
    } catch (err) {
      console.error('Failed to load session', err)
    } finally {
      setLoading(false)
    }
  }

  async function startNewChat() {
    setMessages([])
    setCurrentSessionId(undefined)
  }

  async function handleDeleteSession(e: React.MouseEvent, sessionId: string) {
    e.stopPropagation()
    if (!confirm('Are you sure you want to delete this chat?')) return
    try {
      await deleteChatSession(sessionId)
      setSessions(prev => prev.filter(s => s.id !== sessionId))
      if (currentSessionId === sessionId) {
        startNewChat()
      }
    } catch (err) {
      console.error('Failed to delete session', err)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!input.trim() || loading) return

    const userMessage: ChatMessage = { role: 'user', content: input.trim() }
    const newHistory = [...messages, userMessage]
    setMessages(newHistory)
    setInput('')
    setLoading(true)

    try {
      const res = await postChat(userMessage.content, newHistory.slice(-20), undefined, currentSessionId)
      setMessages(prev => [...prev, { 
        role: 'assistant', 
        content: res.response || res.reply || 'No response',
        model: res.model,
        toolsUsed: res.toolsUsed
      }])
      
      if (!currentSessionId || currentSessionId !== res.sessionId) {
        setCurrentSessionId(res.sessionId)
        fetchSessions()
      }
      
      // Refresh status to get updated token counts
      fetchStatus()
    } catch (err: any) {
      const errorMsg = err?.message || 'Unknown error'
      const msg = errorMsg.includes('429')
        ? 'AI rate limited — please wait a moment and try again.'
        : `Failed to reach AI: ${errorMsg}. Ensure backend is healthy.`
      setMessages(prev => [...prev, { role: 'assistant', content: msg }])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex h-full bg-bg-primary overflow-hidden">
      {/* Sidebar - History */}
      {showHistory && (
        <aside className="w-64 flex-shrink-0 border-r border-border bg-bg-secondary flex flex-col">
          <div className="p-4 border-b border-border">
            <button
              onClick={startNewChat}
              className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-accent text-white rounded-lg hover:bg-accent/80 transition-colors text-sm font-medium"
            >
              <Plus className="w-4 h-4" /> New Chat
            </button>
          </div>
          
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            <div className="px-2 py-2 text-[10px] uppercase tracking-wider text-text-muted font-bold">
              Recent Conversations
            </div>
            {sessions.length === 0 ? (
              <div className="p-4 text-center text-xs text-text-muted italic">
                No recent chats
              </div>
            ) : (
              sessions.map(session => (
                <div
                  key={session.id}
                  onClick={() => loadSession(session.id)}
                  className={`group relative flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors ${
                    currentSessionId === session.id 
                      ? 'bg-accent/10 border border-accent/20 text-accent' 
                      : 'hover:bg-bg-hover text-text-primary'
                  }`}
                >
                  <MessageSquare className={`w-4 h-4 flex-shrink-0 ${currentSessionId === session.id ? 'text-accent' : 'text-text-muted'}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium truncate">
                      {session.summary || 'Stock Research'}
                    </div>
                    <div className="text-[10px] text-text-muted">
                      {new Date(session.lastMessageAt).toLocaleDateString()}
                    </div>
                  </div>
                  <button
                    onClick={(e) => handleDeleteSession(e, session.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-500/20 text-text-muted hover:text-red-500 transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>
      )}

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col relative min-w-0">
        <header className="flex-shrink-0 border-b border-border px-6 py-3 flex justify-between items-center bg-bg-primary">
          <div className="flex items-center gap-3">
            <button 
              onClick={() => setShowHistory(!showHistory)}
              className="p-2 rounded-md hover:bg-bg-hover text-text-muted transition-colors"
              title={showHistory ? "Hide History" : "Show History"}
            >
              <History className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-lg font-semibold text-text-primary">AgenTrade AI Copilot</h1>
              <p className="text-xs text-text-muted mt-0.5">
                {currentSessionId ? 'Continuing Session' : 'Ready for analysis'} • Powered by {status?.model || 'AI'}
              </p>
            </div>
          </div>
          <button 
            onClick={() => setShowStats(!showStats)}
            className="p-2 rounded-full hover:bg-bg-hover text-text-muted hover:text-accent transition-colors"
            title="AI Engine Status"
          >
            <Info className="w-5 h-5" />
          </button>
        </header>

        {/* Stats Overlay */}
        {showStats && status && (
          <div className="absolute top-16 right-6 z-50 w-80 bg-bg-secondary border border-border shadow-2xl rounded-xl p-5 animate-in fade-in slide-in-from-top-2">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Cpu className="w-4 h-4 text-accent" /> AI Engine Status
              </h3>
              <button onClick={() => setShowStats(false)} className="text-text-muted hover:text-text-primary">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="p-3 bg-bg-primary rounded-lg border border-border">
                <div className="text-[10px] uppercase tracking-wider text-text-muted mb-1">Active Model</div>
                <div className="text-sm font-mono flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full ${status.available ? 'bg-green-500' : 'bg-red-500'}`} />
                  {status.model}
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex justify-between items-end">
                  <div className="text-[10px] uppercase tracking-wider text-text-muted">Groq Quota (Llama 3.3)</div>
                  <div className="text-[10px] font-mono text-accent">{status.stats.groq.currentRPM} / {status.stats.groq.rpmLimit} RPM</div>
                </div>
                <div className="w-full bg-bg-primary h-1.5 rounded-full overflow-hidden">
                  <div 
                    className="bg-accent h-full transition-all duration-500" 
                    style={{ width: `${(status.stats.groq.currentRPM / status.stats.groq.rpmLimit) * 100}%` }}
                  />
                </div>

                <div className="flex justify-between items-end mt-2">
                  <div className="text-[10px] uppercase tracking-wider text-text-muted">Daily Tokens</div>
                  <div className="text-[10px] font-mono text-accent">
                    {(status.stats.groq.dailyTokens / 1000).toFixed(1)}k / {(status.stats.groq.tpdLimit / 1000).toFixed(0)}k
                  </div>
                </div>
                <div className="w-full bg-bg-primary h-1.5 rounded-full overflow-hidden">
                  <div 
                    className="bg-accent h-full transition-all duration-500" 
                    style={{ width: `${(status.stats.groq.dailyTokens / status.stats.groq.tpdLimit) * 100}%` }}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-border">
                <div className="text-[10px] uppercase tracking-wider text-text-muted mb-2">Capabilities</div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-center gap-2 text-[11px]">
                    <Zap className="w-3 h-3 text-yellow-500" /> Tool Calling
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <Zap className="w-3 h-3 text-yellow-500" /> RAG Memory
                  </div>
                </div>
              </div>
              
              <p className="text-[10px] text-text-muted italic">
                Fallback to Groq occurs automatically if Gemini rate limits are hit.
              </p>
            </div>
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-6">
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
            <div key={i} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
              <div className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-1 ${
                  msg.role === 'assistant' ? 'bg-accent/20 border border-accent/30' : 'bg-text-muted/20 border border-border'
                }`}>
                  {msg.role === 'assistant' ? <Bot className="w-4 h-4 text-accent" /> : <User className="w-4 h-4 text-text-muted" />}
                </div>
                
                <div className="flex flex-col max-w-[85%] space-y-1">
                  <div
                    className={`rounded-2xl px-5 py-3 text-sm leading-relaxed shadow-sm ${
                      msg.role === 'user'
                        ? 'bg-accent text-white rounded-tr-none'
                        : 'bg-bg-secondary text-text-primary border border-border rounded-tl-none'
                    }`}
                  >
                    <pre className="whitespace-pre-wrap font-sans">{msg.content}</pre>
                  </div>
                  
                  {msg.role === 'assistant' && (
                    <div className="flex items-center gap-3 px-1">
                      {msg.model && (
                        <span className="text-[10px] font-mono text-text-muted flex items-center gap-1">
                          <Cpu className="w-3 h-3" /> {msg.model}
                        </span>
                      )}
                      {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                        <div className="flex gap-1">
                          {msg.toolsUsed.map(t => (
                            <span key={t} className="text-[9px] px-1.5 py-0.5 rounded-full bg-bg-secondary border border-border text-accent font-medium">
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex gap-3 animate-pulse">
              <div className="w-8 h-8 rounded-full bg-accent/20 border border-accent/30 flex items-center justify-center flex-shrink-0 mt-1">
                <Bot className="w-4 h-4 text-accent" />
              </div>
              <div className="bg-bg-secondary border border-border rounded-2xl rounded-tl-none px-5 py-3 text-sm text-text-muted shadow-sm flex items-center gap-2">
                <Loader2 className="w-3 h-3 animate-spin" /> 
                <span className="font-mono text-[11px] animate-in fade-in duration-500">
                  {activity}
                </span>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <form onSubmit={handleSubmit} className="flex-shrink-0 border-t border-border bg-bg-primary p-6">
          <div className="flex gap-3 max-w-5xl mx-auto relative group">
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Ask about any ticker, signals, portfolio risk..."
              className="flex-1 bg-bg-secondary border border-border rounded-xl px-5 py-3.5 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent shadow-sm transition-all"
              disabled={loading}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="px-5 bg-accent text-white rounded-xl hover:bg-accent/80 transition-all disabled:opacity-40 shadow-lg flex items-center justify-center"
            >
              <Send className="w-5 h-5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
