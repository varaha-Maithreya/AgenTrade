import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PortfolioTable } from '../holdings-table'
import type { PortfolioHolding } from '@/lib/api'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/',
}))

vi.mock('../DeepResearchModal', () => ({
  DeepResearchModal: ({ onClose }: { onClose: () => void }) => (
    <div data-testid="deep-research-modal">
      <button onClick={onClose}>Close Research</button>
    </div>
  ),
}))

vi.mock('../AddTickerModal', () => ({
  AddTickerModal: ({ onClose }: { onClose: () => void }) => (
    <div data-testid="add-ticker-modal">
      <button onClick={onClose}>Close Add</button>
    </div>
  ),
}))

vi.mock('@/lib/utils', () => ({
  formatPrice: (n: number) => `$${n.toFixed(2)}`,
  changeColor: (n: number) => (n >= 0 ? 'text-bullish' : 'text-bearish'),
}))

const mockHolding: PortfolioHolding = {
  ticker: 'AAPL',
  companyName: 'Apple Inc.',
  weight: 0.1,
  quantity: 10,
  avgCost: 150,
  company: { name: 'Apple Inc.' },
  companyName: 'Apple Inc.',
  currentPrice: 175,
  pnl: 250,
}

describe('PortfolioTable', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('empty state', () => {
    it('renders without crashing when holdings array is empty', () => {
      render(<PortfolioTable holdings={[]} />)
      expect(screen.getByText('No holdings yet.')).toBeInTheDocument()
    })

    it('shows "Add your first holding" prompt when empty', () => {
      render(<PortfolioTable holdings={[]} />)
      expect(screen.getByText('+ Add your first holding')).toBeInTheDocument()
    })

    it('clicking "Add your first holding" opens AddTickerModal', () => {
      render(<PortfolioTable holdings={[]} />)
      fireEvent.click(screen.getByText('+ Add your first holding'))
      expect(screen.getByTestId('add-ticker-modal')).toBeInTheDocument()
    })
  })

  describe('with holdings', () => {
    it('renders without crashing when holdings are provided', () => {
      render(<PortfolioTable holdings={[mockHolding]} />)
      expect(screen.getByText('AAPL')).toBeInTheDocument()
    })

    it('displays the holding ticker', () => {
      render(<PortfolioTable holdings={[mockHolding]} />)
      expect(screen.getByText('AAPL')).toBeInTheDocument()
    })

    it('displays the company name', () => {
      render(<PortfolioTable holdings={[mockHolding]} />)
      expect(screen.getByText('Apple Inc.')).toBeInTheDocument()
    })
  })

  describe('Add button', () => {
    it('shows the "+ Add" button in the header', () => {
      render(<PortfolioTable holdings={[]} />)
      expect(screen.getAllByRole('button', { name: /add/i })[0]).toBeInTheDocument()
    })

    it('clicking the header "+ Add" button opens AddTickerModal', () => {
      render(<PortfolioTable holdings={[mockHolding]} />)
      fireEvent.click(screen.getByRole('button', { name: /^add$/i }))
      expect(screen.getByTestId('add-ticker-modal')).toBeInTheDocument()
    })

    it('closing AddTickerModal hides it', () => {
      render(<PortfolioTable holdings={[mockHolding]} />)
      fireEvent.click(screen.getByRole('button', { name: /^add$/i }))
      expect(screen.getByTestId('add-ticker-modal')).toBeInTheDocument()
      fireEvent.click(screen.getByText('Close Add'))
      expect(screen.queryByTestId('add-ticker-modal')).not.toBeInTheDocument()
    })
  })
})
