import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { Skeleton, SkeletonCard, SkeletonTable, SkeletonText, SkeletonCircle, SkeletonChart, SkeletonButton } from '../Skeleton'

describe('Skeleton', () => {
  describe('Skeleton (base)', () => {
    it('renders a div with pulse animation', () => {
      render(<Skeleton />)
      const el = screen.getByRole('presentation', { hidden: true }) || document.querySelector('.animate-pulse')
      expect(el).toBeInTheDocument()
    })

    it('applies additional className', () => {
      render(<Skeleton className="custom-class" />)
      const el = document.querySelector('.custom-class')
      expect(el).toBeInTheDocument()
      expect(el).toHaveClass('animate-pulse')
      expect(el).toHaveClass('bg-bg-tertiary')
    })
  })

  describe('SkeletonCard', () => {
    it('renders a card with multiple skeleton lines', () => {
      render(<SkeletonCard />)
      const skeletons = document.querySelectorAll('.animate-pulse')
      expect(skeletons.length).toBe(4)
    })

    it('applies additional className', () => {
      render(<SkeletonCard className="test-card" />)
      const el = document.querySelector('.test-card')
      expect(el).toBeInTheDocument()
    })
  })

  describe('SkeletonTable', () => {
    it('renders header row and default 5 data rows', () => {
      render(<SkeletonTable />)
      const skeletons = document.querySelectorAll('.animate-pulse')
      // 4 columns x (1 header row + 5 data rows)
      expect(skeletons.length).toBe(24)
    })

    it('renders custom number of rows', () => {
      render(<SkeletonTable rows={3} />)
      const skeletons = document.querySelectorAll('.animate-pulse')
      // 4 columns x (1 header row + 3 data rows)
      expect(skeletons.length).toBe(16)
    })
  })

  describe('SkeletonText', () => {
    it('renders default 3 lines', () => {
      render(<SkeletonText />)
      const skeletons = document.querySelectorAll('.animate-pulse')
      expect(skeletons.length).toBe(3)
    })

    it('renders custom number of lines', () => {
      render(<SkeletonText lines={5} />)
      const skeletons = document.querySelectorAll('.animate-pulse')
      expect(skeletons.length).toBe(5)
    })
  })

  describe('SkeletonCircle', () => {
    it('renders medium circle by default', () => {
      render(<SkeletonCircle />)
      const el = document.querySelector('.rounded-full')
      expect(el).toHaveClass('h-10', 'w-10')
    })

    it('renders small circle', () => {
      render(<SkeletonCircle size="sm" />)
      const el = document.querySelector('.rounded-full')
      expect(el).toHaveClass('h-6', 'w-6')
    })

    it('renders large circle', () => {
      render(<SkeletonCircle size="lg" />)
      const el = document.querySelector('.rounded-full')
      expect(el).toHaveClass('h-14', 'w-14')
    })
  })

  describe('SkeletonChart', () => {
    it('renders chart skeleton with title and area', () => {
      render(<SkeletonChart />)
      const skeletons = document.querySelectorAll('.animate-pulse')
      expect(skeletons.length).toBe(2)
    })
  })

  describe('SkeletonButton', () => {
    it('renders button-sized skeleton', () => {
      render(<SkeletonButton />)
      const el = document.querySelector('.animate-pulse')
      expect(el).toHaveClass('h-10', 'w-28', 'rounded-lg')
    })
  })
})
