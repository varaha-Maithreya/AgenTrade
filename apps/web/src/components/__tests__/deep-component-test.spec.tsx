import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

// Analysis Components
import { TechnicalPanel } from '../analysis/technical-panel'
import { TechnicalChart } from '../analysis/technical-chart'
import { FactorBreakdown } from '../analysis/factor-breakdown'
import { EntryExit } from '../analysis/entry-exit'

// Quant Components (we will mock the fetch calls for these if they are rendered)
// Instead of full integration, let's verify they don't crash with empty props where applicable.

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => ({ get: vi.fn() }),
  usePathname: () => '/',
}))

// Mock Recharts (recharts uses ResizeObserver which isn't in jsdom by default)
vi.mock('recharts', async () => {
  const OriginalModule = await vi.importActual<any>('recharts')
  return {
    ...OriginalModule,
    ResponsiveContainer: ({ children }: any) => (
      <div style={{ width: 800, height: 600 }}>{children}</div>
    ),
  }
})

describe('Deep Component Safety Tests', () => {
  describe('TechnicalPanel', () => {
    it('renders safely with completely null data', () => {
      render(<TechnicalPanel t={null} />)
      expect(screen.getByText(/Technical analysis requires 20\+ days/i)).toBeDefined()
    })

    it('renders safely with missing/undefined internal values', () => {
      const incompleteData: any = {
        technicalScore: 50,
        technicalLabel: 'neutral',
        // Missing rsi14, macdLine, etc.
      }
      render(<TechnicalPanel t={incompleteData} />)
      expect(screen.getByText('Technical Analysis')).toBeDefined()
      // Should fallback to N/A or 0.00 without crashing
    })
  })

  describe('TechnicalChart', () => {
    it('renders safely with missing internal values', () => {
      const incompleteData: any = {
        technicalScore: 50,
        technicalLabel: 'neutral',
      }
      render(<TechnicalChart technical={incompleteData} />)
      expect(screen.getByText(/Technical Analysis — Visual/i)).toBeDefined()
    })
  })

  describe('FactorBreakdown', () => {
    it('renders safely with null MultiFactorScore', () => {
      render(<FactorBreakdown mf={null} fundamental={null} />)
      expect(screen.getByText(/Multi-factor score not computed yet/i)).toBeDefined()
    })

    it('renders safely with partial fundamentals and score', () => {
      const incompleteScore: any = {
        finalScore: 50,
        label: 'NEUTRAL',
        newsScore: 50, technicalScore: 50, volumeScore: 50, candleScore: 50, valuationScore: 50,
        // missing confidence
      }
      const incompleteFund: any = {
        // missing peRatio, roe, etc
      }
      render(<FactorBreakdown mf={incompleteScore} fundamental={incompleteFund} />)
      expect(screen.getByText('Multi-Factor Score')).toBeDefined()
      expect(screen.getByText(/Fundamentals/i)).toBeDefined()
    })
  })

  describe('EntryExit', () => {
    it('renders safely with null data', () => {
      render(<EntryExit data={null} />)
      expect(screen.getByText(/Entry\/exit levels need technical data first/i)).toBeDefined()
    })

    it('renders safely with zeroed/missing internal values', () => {
      const incompleteData: any = {
        entryPoints: {},
        exitTargets: {},
        keyLevels: {},
        // missing stopLoss, trailingStop, riskReward, confidence
      }
      render(<EntryExit data={incompleteData} currentPrice={150} />)
      expect(screen.getByText('Entry / Exit Strategy')).toBeDefined()
    })
  })
})
