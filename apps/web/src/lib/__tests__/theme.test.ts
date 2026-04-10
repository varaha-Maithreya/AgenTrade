import { renderHook, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ThemeProvider, useTheme } from '../theme'

const renderWithProvider = () => {
  return renderHook(() => useTheme(), {
    wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
  })
}

describe('ThemeProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    document.documentElement.classList.remove('light', 'dark')
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('provides theme context', () => {
    const { result } = renderWithProvider()
    expect(result.current.theme).toBeDefined()
    expect(result.current.toggleTheme).toBeDefined()
    expect(result.current.setTheme).toBeDefined()
  })

  it('defaults to dark theme', () => {
    const { result } = renderWithProvider()
    expect(result.current.theme).toBe('dark')
  })

  it('uses stored theme from localStorage', () => {
    localStorage.setItem('geothread-theme', 'light')
    const { result } = renderWithProvider()
    act(() => {
      vi.advanceTimersByTime(0)
    })
    expect(result.current.theme).toBe('light')
  })

  it('toggles theme from dark to light', () => {
    const { result } = renderWithProvider()
    expect(result.current.theme).toBe('dark')
    act(() => {
      result.current.toggleTheme()
    })
    expect(result.current.theme).toBe('light')
  })

  it('toggles theme from light to dark', () => {
    localStorage.setItem('geothread-theme', 'light')
    const { result } = renderWithProvider()
    act(() => {
      result.current.toggleTheme()
    })
    expect(result.current.theme).toBe('dark')
  })

  it('sets theme explicitly', () => {
    const { result } = renderWithProvider()
    act(() => {
      result.current.setTheme('light')
    })
    expect(result.current.theme).toBe('light')
  })

  it('updates document class on theme change', () => {
    const { result } = renderWithProvider()
    act(() => {
      result.current.toggleTheme()
    })
    expect(document.documentElement.classList.contains('light')).toBe(true)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('updates colorScheme style on theme change', () => {
    const { result } = renderWithProvider()
    act(() => {
      result.current.toggleTheme()
    })
    expect(document.documentElement.style.colorScheme).toBe('light')
  })

  it('persists theme to localStorage', () => {
    const { result } = renderWithProvider()
    act(() => {
      result.current.setTheme('light')
    })
    expect(localStorage.getItem('geothread-theme')).toBe('light')
  })

  it('throws when useTheme is used outside provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => renderHook(() => useTheme())).toThrow('useTheme must be used within ThemeProvider')
    spy.mockRestore()
  })
})
