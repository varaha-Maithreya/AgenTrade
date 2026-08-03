'use client'

export function MacroClient() {
  return (
    <div className="flex justify-end mt-4 mb-4">
      <button
        onClick={async () => {
          alert('NLP Model training triggered in background.')
          try {
            await fetch('/api/chat/train-nlp', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
            })
          } catch (err) {
            console.error(err)
          }
        }}
        className="bg-accent/10 text-accent hover:bg-accent/20 px-3 py-1.5 rounded text-sm transition-colors"
      >
        Retrain NLP Model
      </button>
    </div>
  )
}
