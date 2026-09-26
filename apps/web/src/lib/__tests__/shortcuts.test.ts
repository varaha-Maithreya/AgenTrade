import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useKeyboardShortcuts, SHORTCUT_LIST } from '../shortcuts'

describe('useKeyboardShortcuts', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const triggerKey = (key: string, options: KeyboardEventInit = {}, target?: EventTarget) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, ...options })
    Object.defineProperty(event, 'target', { value: target || document.body, enumerable: true })
    if (target) {
      target.dispatchEvent(event)
    } else {
      window.dispatchEvent(event)
    }
  }

  describe('modal toggle', () => {
    it('shows modal on ? key', () => {
      const { result } = renderHook(() => useKeyboardShortcuts({}))
      expect(result.current.showModal).toBe(false)
      act(() => triggerKey('?'))
      expect(result.current.showModal).toBe(true)
    })

    it('toggles modal on subsequent ? key', () => {
      const { result } = renderHook(() => useKeyboardShortcuts({}))
      act(() => triggerKey('?'))
      expect(result.current.showModal).toBe(true)
      act(() => triggerKey('?'))
      expect(result.current.showModal).toBe(false)
    })
  })

  describe('Escape key', () => {
    it('closes modal on Escape', () => {
      const { result } = renderHook(() => useKeyboardShortcuts({}))
      act(() => triggerKey('?'))
      expect(result.current.showModal).toBe(true)
      act(() => triggerKey('Escape'))
      expect(result.current.showModal).toBe(false)
    })

    it('clears pending prefix on Escape', () => {
      const handlers = vi.fn()
      renderHook(() => useKeyboardShortcuts({ Escape: handlers }))
      act(() => triggerKey('g'))
      act(() => triggerKey('Escape'))
      expect(handlers).toHaveBeenCalled()
    })
  })

  describe('search focus', () => {
    it('triggers / handler when not in input', () => {
      const handlers = { '/': vi.fn() }
      renderHook(() => useKeyboardShortcuts(handlers))
      act(() => triggerKey('/'))
      expect(handlers['/']).toHaveBeenCalled()
    })
  })

  describe('theme toggle', () => {
    it('triggers t handler', () => {
      const handlers = { t: vi.fn() }
      renderHook(() => useKeyboardShortcuts(handlers))
      act(() => triggerKey('t'))
      expect(handlers.t).toHaveBeenCalled()
    })
  })

  describe('g prefix navigation', () => {
    it('triggers g d handler', () => {
      const handlers = { 'g d': vi.fn() }
      renderHook(() => useKeyboardShortcuts(handlers))
      act(() => triggerKey('g'))
      act(() => triggerKey('d'))
      expect(handlers['g d']).toHaveBeenCalled()
    })

    it('triggers g s handler', () => {
      const handlers = { 'g s': vi.fn() }
      renderHook(() => useKeyboardShortcuts(handlers))
      act(() => triggerKey('g'))
      act(() => triggerKey('s'))
      expect(handlers['g s']).toHaveBeenCalled()
    })

    it('clears prefix after timeout', () => {
      const handlers = { 'g d': vi.fn() }
      renderHook(() => useKeyboardShortcuts(handlers))
      act(() => triggerKey('g'))
      act(() => {
        vi.advanceTimersByTime(1600)
      })
      act(() => triggerKey('d'))
      expect(handlers['g d']).not.toHaveBeenCalled()
    })
  })

  describe('input filtering', () => {
    it('ignores keys when focused on input', () => {
      const handlers = { t: vi.fn() }
      renderHook(() => useKeyboardShortcuts(handlers))
      const input = document.createElement('input')
      document.body.appendChild(input)
      input.focus()
      act(() => triggerKey('t', {}, input))
      expect(handlers.t).not.toHaveBeenCalled()
      document.body.removeChild(input)
    })

    it('ignores keys when focused on textarea', () => {
      const handlers = { t: vi.fn() }
      renderHook(() => useKeyboardShortcuts(handlers))
      const textarea = document.createElement('textarea')
      document.body.appendChild(textarea)
      textarea.focus()
      act(() => triggerKey('t', {}, textarea))
      expect(handlers.t).not.toHaveBeenCalled()
      document.body.removeChild(textarea)
    })

    it('ignores modifier keys', () => {
      const handlers = { d: vi.fn() }
      renderHook(() => useKeyboardShortcuts(handlers))
      act(() => triggerKey('d', { ctrlKey: true }))
      act(() => triggerKey('d', { metaKey: true }))
      act(() => triggerKey('d', { altKey: true }))
      expect(handlers.d).not.toHaveBeenCalled()
    })
  })

  describe('cleanup', () => {
    it('removes event listener on unmount', () => {
      const addSpy = vi.spyOn(window, 'addEventListener')
      const removeSpy = vi.spyOn(window, 'removeEventListener')
      const { unmount } = renderHook(() => useKeyboardShortcuts({}))
      expect(addSpy).toHaveBeenCalledWith('keydown', expect.any(Function))
      unmount()
      expect(removeSpy).toHaveBeenCalledWith('keydown', expect.any(Function))
    })
  })
})

describe('SHORTCUT_LIST', () => {
  it('contains expected shortcuts', () => {
    expect(SHORTCUT_LIST).toHaveLength(10)
    expect(SHORTCUT_LIST.map(s => s.keys)).toContain('?')
    expect(SHORTCUT_LIST.map(s => s.keys)).toContain('g d')
    expect(SHORTCUT_LIST.map(s => s.keys)).toContain('/')
    expect(SHORTCUT_LIST.map(s => s.keys)).toContain('t')
    expect(SHORTCUT_LIST.map(s => s.keys)).toContain('Esc')
  })

  it('each shortcut has keys and description', () => {
    SHORTCUT_LIST.forEach(shortcut => {
      expect(shortcut).toHaveProperty('keys')
      expect(shortcut).toHaveProperty('description')
      expect(typeof shortcut.keys).toBe('string')
      expect(typeof shortcut.description).toBe('string')
    })
  })
})
