import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export default async function NestedPublicInvoiceRedirectPage({
  params,
}: {
  params: Promise<{ token: string; rest: string[] }>
}) {
  const { token, rest } = await params
  const segments = [token, ...(Array.isArray(rest) ? rest : [])].filter(Boolean)
  const lastSegment = segments[segments.length - 1]
  if (!lastSegment) {
    redirect("/inv")
  }
  redirect(`/inv/${encodeURIComponent(lastSegment)}`)
}
