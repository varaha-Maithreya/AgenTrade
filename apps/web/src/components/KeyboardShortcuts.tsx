'use client'

import { useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useKeyboardShortcuts, SHORTCUT_LIST } from '@/lib/shortcuts'
import { useTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { X, Keyboard } from 'lucide-react'

interface KeyboardShortcutsProps {
  searchRef?: React.RefObject<HTMLInputElement | null>
}

export function KeyboardShortcuts({ searchRef }: KeyboardShortcutsProps) {
  const router = useRouter()
  const { toggleTheme } = useTheme()

  const handlers = useMemo(() => ({
    'g d': () => router.push('/'),
    'g s': () => router.push('/signals'),
    'g n': () => router.push('/news'),
    'g p': () => router.push('/portfolio'),
    'g m': () => router.push('/macro'),
    'g c': () => router.push('/chat'),
    '/': () => searchRef?.current?.focus(),
    't': () => toggleTheme(),
    'Escape': () => {},
  }), [router, searchRef, toggleTheme])

  const { showModal, setShowModal } = useKeyboardShortcuts(handlers, searchRef)

  const onClose = useCallback(() => setShowModal(false), [setShowModal])

  return (
    <>
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={onClose}
        >
          <div
            className="relative w-full max-w-md rounded-xl border border-border bg-bg-card p-6 shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Keyboard className="w-5 h-5 text-accent" />
                <h2 className="text-lg font-semibold text-text-primary">Keyboard Shortcuts</h2>
              </div>
              <button
                onClick={onClose}
                className="p-1 rounded-md text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
                aria-label="Close shortcuts"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {SHORTCUT_LIST.map(shortcut => (
                <div
                  key={shortcut.keys}
                  className="flex items-center justify-between py-1.5"
                >
                  <span className="text-sm text-text-secondary">{shortcut.description}</span>
                  <kbd
                    className={cn(
                      'inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono',
                      'bg-bg-tertiary border border-border text-text-primary',
                    )}
                  >
                    {shortcut.keys.split(' ').map((key, i) => (
                      <span key={i} className="flex items-center gap-1">
                        {i > 0 && <span className="text-text-muted mx-0.5">then</span>}
                        {key}
                      </span>
                    ))}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
