import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ChatPanel } from '../ChatPanel'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}))

describe('ChatPanel', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ response: 'AI reply', toolsUsed: [] }),
      }),
    )
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
  })

  it('renders the toggle button on the right edge', () => {
    render(<ChatPanel />)
    expect(screen.getByRole('button', { name: /open ai chat/i })).toBeInTheDocument()
  })

  it('clicking the toggle button opens the panel', () => {
    render(<ChatPanel />)
    fireEvent.click(screen.getByRole('button', { name: /open ai chat/i }))
    expect(screen.getByText('AI Copilot')).toBeInTheDocument()
  })

  it('shows "AgenTrade AI" label on toggle button', () => {
    render(<ChatPanel />)
    expect(screen.getByText('AI Chat')).toBeInTheDocument()
  })

  it('shows message input when panel is open', () => {
    render(<ChatPanel />)
    fireEvent.click(screen.getByRole('button', { name: /open ai chat/i }))
    expect(
      screen.getByPlaceholderText(/ask about any ticker or signal/i),
    ).toBeInTheDocument()
  })

  it('shows "AI Copilot" header text when open', () => {
    render(<ChatPanel />)
    fireEvent.click(screen.getByRole('button', { name: /open ai chat/i }))
    expect(screen.getByText('AI Copilot')).toBeInTheDocument()
  })

  it('panel is not visible in open state by default', () => {
    render(<ChatPanel />)
    // Panel starts closed — the close button aria-label is not present
    expect(screen.queryByRole('button', { name: /close ai chat/i })).not.toBeInTheDocument()
  })

  it('close button appears after opening the panel', () => {
    render(<ChatPanel />)
    fireEvent.click(screen.getByRole('button', { name: /open ai chat/i }))
    expect(screen.getByRole('button', { name: /close ai chat/i })).toBeInTheDocument()
  })
})
