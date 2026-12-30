import { createHash } from 'node:crypto'
import { Suspense } from 'react'
import { connection } from 'next/server'
import { notFound, redirect } from 'next/navigation'
import { auth } from '@/auth'
import { isAiEnabled } from '@/lib/feature-flags'
import { ChatClient } from './chat-client'

async function ChatGate({ params }: { params: Promise<{ id: string }> }) {
  await connection()
  if (!isAiEnabled()) {
    notFound()
  }
  const { id } = await params
  const email = (await auth())?.user?.email
  if (!email) {
    redirect(`/signin?callbackUrl=${encodeURIComponent(`/subject/${id}/chat`)}`)
  }
  // Hashed so the email itself never appears in localStorage key names.
  const userKey = createHash('sha256')
    .update(email.toLowerCase())
    .digest('hex')
    .slice(0, 16)
  return <ChatClient key={userKey} subjectId={id} userKey={userKey} />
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
