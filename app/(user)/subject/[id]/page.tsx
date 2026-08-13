import { redirect } from 'next/navigation'

export default async function SubjectRootPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  redirect(`/subject/${id}/papers`)
}
