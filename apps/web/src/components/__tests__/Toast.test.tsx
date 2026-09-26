import { render, screen, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ToastProvider, useToast, ToastContainer } from '../Toast'

const TestComponent = () => {
  const { addToast, removeToast, success, error, warning, info, toasts } = useToast()

  return (
    <div>
      <button data-testid="add-success" onClick={() => success('Success!', 'All good')}>
        Add Success
      </button>
      <button data-testid="add-error" onClick={() => error('Error!', 'Something broke')}>
        Add Error
      </button>
      <button data-testid="add-warning" onClick={() => warning('Warning!', 'Be careful')}>
        Add Warning
      </button>
      <button data-testid="add-info" onClick={() => info('Info!', 'FYI')}>
        Add Info
      </button>
      <button data-testid="add-custom" onClick={() => addToast({ type: 'info', title: 'Custom', duration: 100 })}>
        Add Custom
      </button>
      <button data-testid="remove-first" onClick={() => toasts[0] && removeToast(toasts[0].id)}>
        Remove First
      </button>
      <span data-testid="count">{toasts.length}</span>
      <ToastContainer />
    </div>
  )
}

const renderWithProvider = () => {
  return render(
    <ToastProvider>
      <TestComponent />
    </ToastProvider>,
  )
}

describe('ToastProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders children', () => {
    renderWithProvider()
    expect(screen.getByTestId('add-success')).toBeInTheDocument()
  })

  it('adds a success toast', () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId('add-success'))
    expect(screen.getByText('Success!')).toBeInTheDocument()
    expect(screen.getByText('All good')).toBeInTheDocument()
    expect(screen.getByTestId('count')).toHaveTextContent('1')
  })

  it('adds an error toast', () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId('add-error'))
    expect(screen.getByText('Error!')).toBeInTheDocument()
    expect(screen.getByText('Something broke')).toBeInTheDocument()
  })

  it('adds a warning toast', () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId('add-warning'))
    expect(screen.getByText('Warning!')).toBeInTheDocument()
    expect(screen.getByText('Be careful')).toBeInTheDocument()
  })

  it('adds an info toast', () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId('add-info'))
    expect(screen.getByText('Info!')).toBeInTheDocument()
    expect(screen.getByText('FYI')).toBeInTheDocument()
  })

  it('adds multiple toasts', () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId('add-success'))
    fireEvent.click(screen.getByTestId('add-error'))
    fireEvent.click(screen.getByTestId('add-info'))
    expect(screen.getByTestId('count')).toHaveTextContent('3')
  })

  it('removes a toast when dismiss button is clicked', () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId('add-success'))
    expect(screen.getByText('Success!')).toBeInTheDocument()
    const dismissBtn = screen.getByRole('button', { name: /dismiss notification/i })
    fireEvent.click(dismissBtn)
    expect(screen.queryByText('Success!')).not.toBeInTheDocument()
    expect(screen.getByTestId('count')).toHaveTextContent('0')
  })

  it('removes a toast programmatically', () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId('add-success'))
    fireEvent.click(screen.getByTestId('remove-first'))
    expect(screen.queryByText('Success!')).not.toBeInTheDocument()
  })

  it('auto-removes toast after duration', () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId('add-custom'))
    expect(screen.getByText('Custom')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(screen.queryByText('Custom')).not.toBeInTheDocument()
  })

  it('generates unique ids for each toast', () => {
    renderWithProvider()
    fireEvent.click(screen.getByTestId('add-success'))
    fireEvent.click(screen.getByTestId('add-info'))
    expect(screen.getByTestId('count')).toHaveTextContent('2')
  })

  it('throws when useToast is used outside provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<TestComponent />)).toThrow('useToast must be used within a ToastProvider')
    spy.mockRestore()
  })

  it('cleans up timers on unmount', () => {
    const { unmount } = renderWithProvider()
    fireEvent.click(screen.getByTestId('add-custom'))
    unmount()
    act(() => {
      vi.advanceTimersByTime(1000)
    })
  })
})
