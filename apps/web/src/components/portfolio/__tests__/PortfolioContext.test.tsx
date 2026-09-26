import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, Mock } from 'vitest'
import React, { act } from 'react'
import { PortfolioProvider, usePortfolio } from '../PortfolioContext'
import { getPortfolio, addPortfolioHolding, removePortfolioHolding } from '@/lib/api'
import { useAuth } from '@/components/auth/AuthProvider'

vi.mock('@/lib/api', () => ({
  getPortfolio: vi.fn(),
  addPortfolioHolding: vi.fn(),
  removePortfolioHolding: vi.fn(),
}))

vi.mock('@/components/auth/AuthProvider', () => ({
  useAuth: vi.fn(),
}))

const mockGetPortfolio = getPortfolio as Mock
const mockAddPortfolioHolding = addPortfolioHolding as Mock
const mockRemovePortfolioHolding = removePortfolioHolding as Mock
const mockUseAuth = useAuth as Mock

function TestComponent() {
  const { holdings, loading, error, refresh, addTicker, removeTicker } = usePortfolio()
  return (
    <div>
      <div data-testid="loading">{loading.toString()}</div>
      <div data-testid="error">{error || 'no-error'}</div>
      <div data-testid="holdings-count">{holdings.length}</div>
      {holdings.map(h => (
        <div key={h.ticker} data-testid={`holding-${h.ticker}`}>
          {h.ticker}
        </div>
      ))}
      <button onClick={() => addTicker('AAPL', 50).catch(e => { document.getElementById('error-box')!.textContent = e.message })}>Add AAPL</button>
      <button onClick={() => removeTicker('AAPL').catch(e => { document.getElementById('error-box')!.textContent = e.message })}>Remove AAPL</button>
      <button onClick={refresh}>Refresh</button>
      <div id="error-box" data-testid="error-box"></div>
    </div>
  )
}

function renderWithProvider(ui: React.ReactNode) {
  return render(<PortfolioProvider>{ui}</PortfolioProvider>)
}

describe('PortfolioContext', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetPortfolio.mockReset()
    mockAddPortfolioHolding.mockReset()
    mockRemovePortfolioHolding.mockReset()
  })

  it('throws an error if usePortfolio is used outside of PortfolioProvider', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<TestComponent />)).toThrow('usePortfolio must be used within a PortfolioProvider')
    consoleError.mockRestore()
  })

  it('shows empty holdings and is not loading when user is not authenticated', async () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false })

    renderWithProvider(<TestComponent />)

    expect(screen.getByTestId('loading')).toHaveTextContent('false')
    expect(screen.getByTestId('error')).toHaveTextContent('no-error')
    expect(screen.getByTestId('holdings-count')).toHaveTextContent('0')
    expect(mockGetPortfolio).not.toHaveBeenCalled()
  })

  it('waits for auth loading to finish before fetching portfolio', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 1 }, loading: true })

    renderWithProvider(<TestComponent />)

    expect(screen.getByTestId('loading')).toHaveTextContent('true')
    expect(mockGetPortfolio).not.toHaveBeenCalled()
  })

  it('fetches portfolio when user is authenticated', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 1 }, loading: false })
    mockGetPortfolio.mockResolvedValue([{ id: 1, ticker: 'NVDA', weight: 100 }])

    renderWithProvider(<TestComponent />)

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false')
    })

    expect(screen.getByTestId('holdings-count')).toHaveTextContent('1')
    expect(screen.getByTestId('holding-NVDA')).toBeInTheDocument()
    expect(mockGetPortfolio).toHaveBeenCalledTimes(1)
  })

  it('handles error when fetching portfolio fails', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 1 }, loading: false })
    mockGetPortfolio.mockRejectedValue(new Error('Failed to fetch portfolio'))

    renderWithProvider(<TestComponent />)

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false')
    })

    expect(screen.getByTestId('error')).toHaveTextContent('Failed to fetch portfolio')
    expect(screen.getByTestId('holdings-count')).toHaveTextContent('0')
  })

  it('throws error when adding ticker without auth', async () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false })

    renderWithProvider(<TestComponent />)

    fireEvent.click(screen.getByText('Add AAPL'))

    await waitFor(() => {
      expect(screen.getByTestId('error-box')).toHaveTextContent('Login required')
    })
    expect(mockAddPortfolioHolding).not.toHaveBeenCalled()
  })

  it('adds ticker and refreshes portfolio when authenticated', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 1 }, loading: false })
    mockGetPortfolio.mockResolvedValue([])
    mockAddPortfolioHolding.mockResolvedValue({ id: 2, ticker: 'AAPL', weight: 50 })

    renderWithProvider(<TestComponent />)

    // Initial fetch completes
    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false')
    })

    mockGetPortfolio.mockResolvedValue([{ id: 2, ticker: 'AAPL', weight: 50 }])

    fireEvent.click(screen.getByText('Add AAPL'))

    await waitFor(() => {
      expect(mockAddPortfolioHolding).toHaveBeenCalledWith({ ticker: 'AAPL', weight: 50 })
    })

    await waitFor(() => {
      expect(screen.getByTestId('holding-AAPL')).toBeInTheDocument()
      expect(mockGetPortfolio).toHaveBeenCalledTimes(2) // Initial + after add
    })
  })

  it('throws error when removing ticker without auth', async () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false })

    renderWithProvider(<TestComponent />)

    fireEvent.click(screen.getByText('Remove AAPL'))

    await waitFor(() => {
      expect(screen.getByTestId('error-box')).toHaveTextContent('Login required')
    })
    expect(mockRemovePortfolioHolding).not.toHaveBeenCalled()
  })

  it('removes ticker and refreshes portfolio when authenticated', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 1 }, loading: false })
    mockGetPortfolio.mockResolvedValue([{ id: 2, ticker: 'AAPL', weight: 50 }])
    mockRemovePortfolioHolding.mockResolvedValue({})

    renderWithProvider(<TestComponent />)

    // Initial fetch completes
    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false')
      expect(screen.getByTestId('holding-AAPL')).toBeInTheDocument()
    })

    mockGetPortfolio.mockResolvedValue([])

    fireEvent.click(screen.getByText('Remove AAPL'))

    await waitFor(() => {
      expect(mockRemovePortfolioHolding).toHaveBeenCalledWith('AAPL')
    })

    await waitFor(() => {
      expect(screen.queryByTestId('holding-AAPL')).not.toBeInTheDocument()
      expect(mockGetPortfolio).toHaveBeenCalledTimes(2) // Initial + after remove
    })
  })
})
