import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AddTickerModal } from '../AddTickerModal'

vi.mock('@/lib/utils', () => ({
  formatPrice: (n: number) => `$${n.toFixed(2)}`,
}))

describe('AddTickerModal', () => {
  const onClose = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({}),
      }),
    )
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { reload: vi.fn() },
    })
  })

  it('renders the "Add Holding" title', () => {
    render(<AddTickerModal onClose={onClose} />)
    expect(screen.getByRole('heading', { name: 'Add Holding' })).toBeInTheDocument()
  })

  it('shows the ticker input with NVDA placeholder', () => {
    render(<AddTickerModal onClose={onClose} />)
    expect(screen.getByPlaceholderText('NVDA')).toBeInTheDocument()
  })

  it('shows the submit button labelled "Add Holding"', () => {
    render(<AddTickerModal onClose={onClose} />)
    expect(screen.getByRole('button', { name: /^add holding$/i })).toBeInTheDocument()
  })

  it('calls onClose when the Cancel button is clicked', () => {
    render(<AddTickerModal onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('calls onClose when the backdrop overlay is clicked', () => {
    const { container } = render(<AddTickerModal onClose={onClose} />)
    const backdrop = container.querySelector('.absolute.inset-0') as HTMLElement
    expect(backdrop).not.toBeNull()
    fireEvent.click(backdrop)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows a validation error when submitted without a ticker', async () => {
    render(<AddTickerModal onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: /^add holding$/i }))
    expect(await screen.findByText('Ticker is required')).toBeInTheDocument()
  })

  it('accepts typed input in the ticker field', () => {
    render(<AddTickerModal onClose={onClose} />)
    const tickerInput = screen.getByPlaceholderText('NVDA')
    fireEvent.change(tickerInput, { target: { value: 'aapl' } })
    // Component uppercases the value
    expect((tickerInput as HTMLInputElement).value).toBe('AAPL')
  })
})
