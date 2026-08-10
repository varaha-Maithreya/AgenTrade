'use client'

import { motion } from 'framer-motion'
import { useState } from 'react'

export function MacroClient() {
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  return (
    <div className="flex justify-end mt-4 mb-4">
      <motion.button
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        onClick={async () => {
          setLoading(true)
          setSuccess(false)
          try {
            await fetch('/api/chat/train-nlp', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
            })
            setSuccess(true)
            setTimeout(() => setSuccess(false), 3000)
          } catch (err) {
            console.error(err)
          } finally {
            setLoading(false)
          }
        }}
        className={`px-4 py-2 rounded-md font-medium text-sm transition-colors ${success ? 'bg-green-500/20 text-green-400' : 'bg-accent/10 text-accent hover:bg-accent/20'}`}
        disabled={loading}
      >
        {loading ? (
          <span className="flex items-center gap-2">
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
              className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full"
            />
            Training Initiated...
          </span>
        ) : success ? (
          "Training Triggered!"
        ) : (
          "Retrain NLP Model"
        )}
      </motion.button>
    </div>
  )
}
