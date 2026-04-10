import '@testing-library/jest-dom'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

afterEach(() => {
  cleanup()
})

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

const mockStorage: Record<string, string> = {}
Object.defineProperty(window, 'localStorage', {
  value: {
    getItem: vi.fn((key: string) => mockStorage[key] ?? null),
    setItem: vi.fn((key: string, value: string) => {
      mockStorage[key] = value
    }),
    removeItem: vi.fn((key: string) => {
      delete mockStorage[key]
    }),
    clear: vi.fn(() => {
      Object.keys(mockStorage).forEach(key => delete mockStorage[key])
    }),
    length: Object.keys(mockStorage).length,
    key: vi.fn((index: number) => Object.keys(mockStorage)[index] ?? null),
  },
})

vi.mock('next/navigation', () => ({
  useRouter() {
    return {
      push: vi.fn(),
      replace: vi.fn(),
      prefetch: vi.fn(),
      back: vi.fn(),
      forward: vi.fn(),
      refresh: vi.fn(),
      pathname: '/',
    }
  },
  usePathname() {
    return '/'
  },
  useSearchParams() {
    return new URLSearchParams()
  },
}))

vi.mock('swr', () => ({
  default: vi.fn((key, fetcher, config) => {
    return {
      data: undefined,
      error: undefined,
      isLoading: false,
      mutate: vi.fn(),
    }
  }),
  useSWR: vi.fn((key, fetcher, config) => {
    return {
      data: undefined,
      error: undefined,
      isLoading: false,
      mutate: vi.fn(),
    }
  }),
  useSWRConfig: vi.fn(() => ({
    mutate: vi.fn(),
    fetcher: undefined,
  })),
}))
