'use client'

import 'katex/dist/katex.min.css'

import { useState, useEffect } from 'react'
import { ChatInterface } from '@/components/chat/ChatInterface'

interface ChatClientProps {
  subjectId: string
  userKey: string
}

export function ChatClient({ subjectId, userKey }: ChatClientProps) {
  const [subjectName, setSubjectName] = useState('this subject')
  const [subjectCode, setSubjectCode] = useState<string | undefined>(undefined)

  useEffect(() => {
    fetch(`/api/subjects/${subjectId}`)
      .then((r) => r.json())
      .then((json) => {
        if (json.success && json.data) {
          setSubjectName(json.data.display_name || 'this subject')
          setSubjectCode(json.data.admin_name || undefined)
        }
      })
      .catch(() => {})
  }, [subjectId])

  return (
    <ChatInterface
      enabled
      userKey={userKey}
      subjectId={subjectId}
      initialSubject={subjectName}
      subjectCode={subjectCode}
    />
  )
}
