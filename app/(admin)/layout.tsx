import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { AdminLayoutShell } from "./_components/admin-layout-shell"

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await auth()
  const allowedRoles = ["admin", "superadmin", "moderator"]

  if (!session?.user || session.user.userType !== "admin" || !allowedRoles.includes(session.user.role)) {
    redirect("/signin?callbackUrl=/admin")
  }

  return <AdminLayoutShell>{children}</AdminLayoutShell>
}
