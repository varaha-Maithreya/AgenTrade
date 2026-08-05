import { getMacroAnalyses, type MacroAnalysis } from '@/lib/api'
import { MacroCard } from '@/components/macro/macro-card'
import { MacroTrigger } from '@/components/macro/macro-trigger'
import { MacroClient } from '@/components/macro/macro-client'

export const dynamic = 'force-dynamic'

export default async function MacroPage() {
  let analyses: MacroAnalysis[] = []

  try {
    analyses = await getMacroAnalyses()
  } catch {
    analyses = []
  }

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Macro Intelligence</h1>
          <p className="text-xs text-text-muted">Causal chain analysis powered by Gemini Flash</p>
        </div>
        <MacroTrigger />
      </div>

      <MacroClient />

      {analyses.length === 0 && (
        <div className="bg-bg-card border border-border rounded-lg p-8 text-center space-y-3">
          <div className="w-10 h-10 rounded-full bg-accent/10 border border-accent/20 flex items-center justify-center mx-auto">
            <span className="text-lg">🌐</span>
          </div>
          <p className="text-sm font-medium text-text-primary">No macro analyses yet</p>
          <p className="text-xs text-text-muted max-w-sm mx-auto">
            Click <span className="text-accent font-medium">Auto-Detect</span> to scan recent high-severity news articles and generate causal chain analyses automatically.
          </p>
        </div>
      )}

      <div className="space-y-4">
        {analyses.map(analysis => (
          <MacroCard key={analysis.id} analysis={analysis} />
        ))}
      </div>
    </div>
  )
}
