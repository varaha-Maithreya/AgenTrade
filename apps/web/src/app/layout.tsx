import type { Metadata } from 'next'
import './globals.css'
import { Sidebar } from '@/components/nav/sidebar'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { ToastProvider, ToastContainer } from '@/components/Toast'
import { ThemeProvider } from '@/lib/theme'
import { KeyboardShortcuts } from '@/components/KeyboardShortcuts'
import { warmCache } from '@/lib/cache'
import { MarketStrip } from '@/components/nav/market-strip'
import { ChatPanel } from '@/components/chat/ChatPanel'
import { GlobalSearch } from '@/components/nav/GlobalSearch'

export const metadata: Metadata = {
  title: 'GeoThread — Market Intelligence',
  description: 'Institutional-grade AI-powered market intelligence platform',
}

warmCache()

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-bg-primary text-text-primary antialiased">
        <ThemeProvider>
          <ToastProvider>
            <ErrorBoundary>
              <div className="flex h-screen overflow-hidden">
                {/* Global search overlay (triggered by / or Cmd+K) */}
                <GlobalSearch />

                {/* Icon rail sidebar */}
                <Sidebar />

                {/* Main area: market strip + content */}
                <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                  {/* 32px persistent market index strip */}
                  <MarketStrip />

                  {/* Page content */}
                  <div className="flex-1 flex overflow-hidden">
                    <main className="flex-1 overflow-y-auto">
                      {children}
                    </main>
                    {/* AI chat panel — embedded, not overlay */}
                    <ChatPanel />
                  </div>
                </div>
              </div>
              <KeyboardShortcuts />
            </ErrorBoundary>
            <ToastContainer />
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
