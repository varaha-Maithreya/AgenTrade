import { useEffect, useState, useCallback } from 'react'

type ShortcutHandler = () => void

interface ShortcutDef {
  key: string
  handler: ShortcutHandler
  description: string
}

const SHORTCUT_TIMEOUT = 1500

export function useKeyboardShortcuts(handlers: Record<string, ShortcutHandler>, searchRef?: React.RefObject<HTMLInputElement | null>) {
  const [showModal, setShowModal] = useState(false)
  const [pendingPrefix, setPendingPrefix] = useState<string | null>(null)

  const clearPrefix = useCallback(() => setPendingPrefix(null), [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName.toLowerCase()
      const isInput = tag === 'input' || tag === 'textarea' || (e.target as HTMLElement).isContentEditable

      if (e.key === '?' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        setShowModal(prev => !prev)
        return
      }

      if (e.key === 'Escape') {
        setShowModal(false)
        setPendingPrefix(null)
        handlers['Escape']?.()
        return
      }

      if (isInput && e.key !== '/') return

      if (e.key === '/' && !isInput) {
        e.preventDefault()
        handlers['/']?.()
        return
      }

      if (isInput) return

      if (e.ctrlKey || e.metaKey || e.altKey) return

      if (pendingPrefix === 'g') {
        clearPrefix()
        const combo = `g ${e.key}`
        handlers[combo]?.()
        return
      }

      if (e.key === 'g') {
        e.preventDefault()
        setPendingPrefix('g')
        setTimeout(clearPrefix, SHORTCUT_TIMEOUT)
        return
      }

      if (e.key === 't') {
        handlers['t']?.()
        return
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handlers, pendingPrefix, clearPrefix])

  return { showModal, setShowModal }
}

export const SHORTCUT_LIST = [
  { keys: '?', description: 'Show shortcuts' },
  { keys: 'g d', description: 'Go to Dashboard' },
  { keys: 'g s', description: 'Go to Signals' },
  { keys: 'g n', description: 'Go to News' },
  { keys: 'g p', description: 'Go to Portfolio' },
  { keys: 'g m', description: 'Go to Macro Intel' },
  { keys: 'g c', description: 'Go to Chat' },
  { keys: '/', description: 'Focus search' },
  { keys: 't', description: 'Toggle theme' },
  { keys: 'Esc', description: 'Close modals' },
]
