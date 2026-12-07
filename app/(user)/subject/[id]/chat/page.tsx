import { Suspense } from 'react'
import { connection } from 'next/server'
import { notFound } from 'next/navigation'
import { isAiEnabled } from '@/lib/feature-flags'
import { ChatClient } from './chat-client'

async function ChatGate({ params }: { params: Promise<{ id: string }> }) {
  await connection()
  if (!isAiEnabled()) {
    notFound()
  }
  const { id } = await params
  return <ChatClient subjectId={id} />
}

export default function ChatPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  return (
    <Suspense fallback={null}>
      <ChatGate params={params} />
    </Suspense>
  )
}
