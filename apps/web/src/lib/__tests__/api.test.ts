import { describe, it, expect, vi, beforeEach } from 'vitest'
import { getOverview, getSignals, getNews, postChat } from '@/lib/api'

function mockFetch(data: unknown, ok = true) {
  return vi.fn().mockResolvedValue({
    ok,
    status: ok ? 200 : 500,
    statusText: ok ? 'OK' : 'Internal Server Error',
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
  })
}

describe('API functions', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  describe('getOverview', () => {
    it('returns overview data with expected shape', async () => {
      const data = {
        globalSentimentScore: 0.5,
        globalDirection: 'BULLISH',
        sectorHeatmap: [],
        recentAlerts: [],
      }
      vi.stubGlobal('fetch', mockFetch(data))
      const result = await getOverview()
      expect(result.globalSentimentScore).toBe(0.5)
      expect(result.globalDirection).toBe('BULLISH')
      expect(result.recentAlerts).toEqual([])
    })

    it('calls the /overview endpoint', async () => {
      vi.stubGlobal('fetch', mockFetch({ globalSentimentScore: 0, globalDirection: '', sectorHeatmap: [], recentAlerts: [] }))
      await getOverview()
      const fetchMock = fetch as ReturnType<typeof vi.fn>
      const url = fetchMock.mock.calls[0][0] as string
      expect(url).toContain('/overview')
    })

    it('throws on non-ok response', async () => {
      vi.stubGlobal('fetch', mockFetch({}, false))
      await expect(getOverview()).rejects.toThrow()
    })
  })

  describe('getSignals', () => {
    it('returns a signals array response directly', async () => {
      const signals = [{ id: '1', ticker: 'AAPL', score: 0.8, label: 'BULLISH' }]
      vi.stubGlobal('fetch', mockFetch(signals))
      const result = await getSignals()
      expect(result).toEqual(signals)
    })

    it('unwraps { signals: [...] } wrapper response', async () => {
      const signals = [{ id: '2', ticker: 'MSFT', score: 0.6, label: 'NEUTRAL' }]
      vi.stubGlobal('fetch', mockFetch({ signals }))
      const result = await getSignals()
      expect(result).toEqual(signals)
    })

    it('passes ticker query param when provided', async () => {
      vi.stubGlobal('fetch', mockFetch([]))
      await getSignals({ ticker: 'AAPL' })
      const fetchMock = fetch as ReturnType<typeof vi.fn>
      const url = fetchMock.mock.calls[0][0] as string
      expect(url).toContain('ticker=AAPL')
    })

    it('passes limit query param when provided', async () => {
      vi.stubGlobal('fetch', mockFetch([]))
      await getSignals({ limit: 10 })
      const fetchMock = fetch as ReturnType<typeof vi.fn>
      const url = fetchMock.mock.calls[0][0] as string
      expect(url).toContain('limit=10')
    })

    it('returns empty array when wrapper has no signals key', async () => {
      vi.stubGlobal('fetch', mockFetch({}))
      const result = await getSignals()
      expect(result).toEqual([])
    })
  })

  describe('getNews', () => {
    it('returns articles array directly', async () => {
      const articles = [{ id: '1', title: 'Test news', url: 'http://example.com' }]
      vi.stubGlobal('fetch', mockFetch(articles))
      const result = await getNews()
      expect(result).toEqual(articles)
    })

    it('unwraps { articles: [...] } wrapper response', async () => {
      const articles = [{ id: '2', title: 'Another news', url: 'http://example.com/2' }]
      vi.stubGlobal('fetch', mockFetch({ articles }))
      const result = await getNews()
      expect(result).toEqual(articles)
    })

    it('passes ticker query param when provided', async () => {
      vi.stubGlobal('fetch', mockFetch([]))
      await getNews({ ticker: 'TSLA' })
      const fetchMock = fetch as ReturnType<typeof vi.fn>
      const url = fetchMock.mock.calls[0][0] as string
      expect(url).toContain('ticker=TSLA')
    })

    it('throws on non-ok response', async () => {
      vi.stubGlobal('fetch', mockFetch({}, false))
      await expect(getNews()).rejects.toThrow()
    })
  })

  describe('postChat', () => {
    it('POSTs to /api/chat with the message', async () => {
      const chatResponse = { response: 'Hello!', toolsUsed: [] }
      vi.stubGlobal('fetch', mockFetch(chatResponse))
      await postChat('Hello')
      const fetchMock = fetch as ReturnType<typeof vi.fn>
      const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit]
      expect(url).toBe('/api/chat')
      expect(options.method).toBe('POST')
      expect(JSON.parse(options.body as string)).toEqual({ message: 'Hello', history: [] })
    })

    it('returns the chat response object', async () => {
      const chatResponse = { response: 'Market looks bullish.', toolsUsed: ['getSignals'] }
      vi.stubGlobal('fetch', mockFetch(chatResponse))
      const result = await postChat('What are signals?')
      expect(result.response).toBe('Market looks bullish.')
      expect(result.toolsUsed).toEqual(['getSignals'])
    })

    it('throws on error response', async () => {
      vi.stubGlobal('fetch', mockFetch({ message: 'Chat error' }, false))
      await expect(postChat('test')).rejects.toThrow('Chat error')
    })
  })
})
