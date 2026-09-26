import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { ErrorBoundary } from '../ErrorBoundary'

describe('ErrorBoundary', () => {
  const ChildThatThrows = () => {
    throw new Error('Test error')
  }

  it('renders children when there is no error', () => {
    render(
      <ErrorBoundary>
        <div>Child content</div>
      </ErrorBoundary>,
    )
    expect(screen.getByText('Child content')).toBeInTheDocument()
  })

  it('renders fallback when provided and error occurs', () => {
    render(
      <ErrorBoundary fallback={<div>Custom fallback</div>}>
        <ChildThatThrows />
      </ErrorBoundary>,
    )
    expect(screen.getByText('Custom fallback')).toBeInTheDocument()
  })

  it('renders default error UI when no fallback is provided', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <ErrorBoundary>
        <ChildThatThrows />
      </ErrorBoundary>,
    )
    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    expect(screen.getByText('Test error')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
    spy.mockRestore()
  })

  it('resets error state when reset button is clicked', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    // React 19 retries a failed render once, so gate the throw on an explicit flag
    let shouldThrow = true
    const ConditionalChild = () => {
      if (shouldThrow) throw new Error('First render error')
      return <div>Recovered</div>
    }

    const { rerender } = render(
      <ErrorBoundary>
        <ConditionalChild />
      </ErrorBoundary>,
    )

    expect(screen.getByText('Something went wrong')).toBeInTheDocument()

    shouldThrow = false
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))

    expect(screen.getByText('Recovered')).toBeInTheDocument()
    spy.mockRestore()
  })

  it('captures error details in state', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <ErrorBoundary>
        <ChildThatThrows />
      </ErrorBoundary>,
    )
    expect(screen.getByText('Test error')).toBeInTheDocument()
    spy.mockRestore()
  })
})
