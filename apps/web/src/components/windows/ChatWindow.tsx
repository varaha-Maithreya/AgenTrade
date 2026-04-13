'use client'

import React from 'react'
import { ChatPanel } from '@/components/chat/ChatPanel'

interface Props {
  ticker?: string
}

export function ChatWindow({ ticker }: Props) {
  return (
    <div className="h-full flex flex-col bg-bg-base overflow-hidden">
      <ChatPanel />
    </div>
  )
}
