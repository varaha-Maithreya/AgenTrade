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
import { WorkspaceProvider } from '@/lib/contexts/WorkspaceContext'
import { PortfolioProvider } from '@/components/portfolio/PortfolioContext'
import { TickerDrawerProvider } from '@/components/ticker/TickerDrawerContext'
import { Geist } from "next/font/google";
import { cn } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
  title: 'AgenTrade — Market Intelligence',
  description: 'Institutional-grade AI-powered market intelligence platform',
}

warmCache()

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={cn("dark", "font-sans", geist.variable)}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-bg-primary text-text-primary antialiased">
        <ThemeProvider>
          <WorkspaceProvider>
            <PortfolioProvider>
              <TickerDrawerProvider>
                <ToastProvider>
                  <ErrorBoundary>
                    <div className="flex h-screen overflow-hidden">
                      <GlobalSearch />
                      <Sidebar />
                      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                        <MarketStrip />
                        <div className="flex-1 flex overflow-hidden">
                          <main className="flex-1 overflow-hidden relative">
                            {children}
                          </main>
                          <ChatPanel />
                        </div>
                      </div>
                    </div>
                    <KeyboardShortcuts />
                  </ErrorBoundary>
                  <ToastContainer />
                </ToastProvider>
              </TickerDrawerProvider>
            </PortfolioProvider>
          </WorkspaceProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
