import { Suspense } from "react"
import { getBookingsPageData } from "@/app/actions/bookings-paginated"
import { getISTDateParts } from "@/lib/report-dates"
import BookingsClient from "./bookings-client"

export const dynamic = "force-dynamic"

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | undefined }> | { [key: string]: string | undefined }
}) {
  const resolvedParams =
    searchParams && typeof (searchParams as any).then === "function"
      ? await searchParams
      : ((searchParams as any) || {})

  const istNow = getISTDateParts()
  const pad2 = (n: number) => String(n).padStart(2, "0")
  const lastDayOfMonth = new Date(Date.UTC(istNow.year, istNow.month, 0)).getUTCDate()
  const currentMonthStart = `${istNow.year}-${pad2(istNow.month)}-01`
  const currentMonthEnd = `${istNow.year}-${pad2(istNow.month)}-${pad2(lastDayOfMonth)}`

  const startDate = resolvedParams.startDate || currentMonthStart
  const endDate = resolvedParams.endDate || currentMonthEnd

  const initialData = await getBookingsPageData({
    startDate,
    endDate,
    status: resolvedParams.status,
    search: resolvedParams.search,
    offset: 0,
    limit: 50,
  })

  return (
    <Suspense>
      <BookingsClient initialData={initialData} searchParams={resolvedParams} />
    </Suspense>
  )
}
