"use server"
import { withTenantAuth } from "@/lib/withTenantAuth"
import { getISTDateParts } from "@/lib/report-dates"
import { cacheFetch, getCacheVersion } from "@/lib/cache"
import { ensurePaidInvoicesLinkedToBookings, invalidateBookingCache, type Booking, type BookingStats } from "./bookings"

function mapBookingResult(booking: any): Booking {
  const serviceName = booking.service_names || booking.service_name || ""
  const staffName = booking.staff_names || booking.staff_name || ""
  return {
    ...booking,
    id: Number(booking.id),
    customer_id: Number(booking.customer_id),
    staff_id: Number(booking.staff_id),
    service_name: serviceName,
    service_names: serviceName,
    staff_name: staffName,
    staff_names: staffName,
    customer_phone: booking.customer_phone || "",
    total_amount: Number(booking.total_amount),
    rating: booking.rating ? Number(booking.rating) : null,
    invoice_status: booking.invoice_status || null,
    invoice_number: booking.invoice_number || null,
    payment_method: booking.payment_method || null,
  }
}

export interface BookingsPageData {
  bookings: Booking[]
  total: number
  stats: BookingStats
}

export async function getBookingsPageData(params?: {
  startDate?: string
  endDate?: string
  status?: string
  search?: string
  offset?: number
  limit?: number
}): Promise<BookingsPageData> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      const linkedAny = await ensurePaidInvoicesLinkedToBookings(sql, tenantId)
      if (linkedAny) {
        await invalidateBookingCache(tenantId)
      }

      const startStr = typeof params?.startDate === "string" ? params.startDate : ""
      const endStr = typeof params?.endDate === "string" ? params.endDate : ""
      const searchStr = typeof params?.search === "string" ? params.search.trim() : ""
      const statusStr = typeof params?.status === "string" ? params.status.trim().toLowerCase() : ""
      const offset = Number(params?.offset) || 0
      const limit = Number(params?.limit) || 50

      const ver = await getCacheVersion(`bookings:${tenantId}`)
      const cacheKey = `tenant:${tenantId}:bookings:page_data:v${ver}:${startStr || "all"}:${endStr || "all"}:${statusStr || "all"}:${searchStr || "none"}:${offset}:${limit}`

      return await cacheFetch(
        cacheKey,
        async () => {
          const dateFilterStart = startStr ? startStr : "2000-01-01"
          const dateFilterEnd = endStr ? endStr : "2100-01-01"
          const statusFilter = statusStr && statusStr !== "all" ? statusStr : null
          const searchPattern = searchStr ? `%${searchStr}%` : null
          const today = getISTDateParts().iso

          // 1. Fast single query for dashboard stats with FILTER aggregates
          const statsPromise = sql`
            SELECT
              COUNT(*)::int as total,
              COUNT(*) FILTER (WHERE DATE(booking_date) = ${today}::date)::int as today,
              COUNT(*) FILTER (WHERE status = 'pending')::int as pending,
              COUNT(*) FILTER (WHERE status = 'confirmed')::int as confirmed,
              COUNT(*) FILTER (WHERE status = 'completed')::int as completed,
              COUNT(*) FILTER (WHERE status = 'cancelled')::int as cancelled,
              COALESCE(SUM(total_amount) FILTER (WHERE status IN ('completed', 'confirmed')), 0)::float as revenue
            FROM bookings
            WHERE tenant_id = ${tenantId}
          `

          let countPromise
          let bookingsPromise

          if (!searchPattern) {
            // FAST PATH: Zero extra service joins for count
            countPromise = sql`
              SELECT COUNT(*)::int as total
              FROM bookings b
              WHERE b.tenant_id = ${tenantId}
                AND b.booking_date::date >= ${dateFilterStart}::date
                AND b.booking_date::date <= ${dateFilterEnd}::date
                AND (
                  ${statusFilter}::text IS NULL
                  OR (
                    ${statusFilter}::text = 'paid'
                    AND (
                      b.status = 'completed'
                      OR EXISTS (
                        SELECT 1 FROM invoices i2
                        WHERE i2.booking_id = b.id AND i2.tenant_id = ${tenantId}
                          AND LOWER(COALESCE(i2.status, '')) IN ('paid', 'completed')
                      )
                    )
                  )
                  OR (${statusFilter}::text <> 'paid' AND b.status = ${statusFilter})
                )
            `

            // Index scan for 50 IDs first, then only join customers/staff/services/invoices for those 50 rows
            bookingsPromise = sql`
              WITH paged_bookings AS (
                SELECT
                  b.id,
                  b.booking_number,
                  b.customer_id,
                  b.staff_id,
                  b.booking_date,
                  b.booking_time,
                  b.total_amount,
                  b.status,
                  b.payment_method,
                  b.notes,
                  b.created_at
                FROM bookings b
                WHERE b.tenant_id = ${tenantId}
                  AND b.booking_date::date >= ${dateFilterStart}::date
                  AND b.booking_date::date <= ${dateFilterEnd}::date
                  AND (
                    ${statusFilter}::text IS NULL
                    OR (
                      ${statusFilter}::text = 'paid'
                      AND (
                        b.status = 'completed'
                        OR EXISTS (
                          SELECT 1 FROM invoices i2
                          WHERE i2.booking_id = b.id AND i2.tenant_id = ${tenantId}
                            AND LOWER(COALESCE(i2.status, '')) IN ('paid', 'completed')
                        )
                      )
                    )
                    OR (${statusFilter}::text <> 'paid' AND b.status = ${statusFilter})
                  )
                ORDER BY b.booking_date DESC, b.booking_time DESC, b.id DESC
                LIMIT ${limit} OFFSET ${offset}
              )
              SELECT
                pb.id,
                pb.booking_number,
                pb.customer_id,
                pb.staff_id,
                TO_CHAR(pb.booking_date::date, 'YYYY-MM-DD') AS booking_date,
                pb.booking_time,
                pb.total_amount,
                pb.status,
                inv.status AS invoice_status,
                inv.invoice_number AS invoice_number,
                COALESCE(inv.payment_method, pb.payment_method) AS payment_method,
                pb.notes,
                pb.created_at,
                c.full_name AS customer_name,
                c.phone_number AS customer_phone,
                COALESCE(
                  st.name,
                  NULLIF((
                    SELECT STRING_AGG(DISTINCT st2.name, ', ')
                    FROM staff_commission_splits scs2
                    JOIN staff st2 ON scs2.staff_id = st2.id
                    WHERE scs2.invoice_id = inv.id AND scs2.tenant_id = ${tenantId}
                  ), '')
                ) AS staff_name,
                COALESCE(
                  NULLIF((
                    SELECT STRING_AGG(DISTINCT s.name, ', ')
                    FROM booking_services bs
                    JOIN services s ON bs.service_id = s.id AND s.tenant_id = ${tenantId}
                    WHERE bs.booking_id = pb.id AND bs.tenant_id = ${tenantId}
                  ), ''),
                  NULLIF(ARRAY_TO_STRING(ARRAY(
                    SELECT elem->>'name'
                    FROM jsonb_array_elements(
                      (CASE WHEN jsonb_typeof(inv.service_details) = 'array' THEN inv.service_details ELSE '[]'::jsonb END)
                      || (CASE WHEN jsonb_typeof(inv.product_details) = 'array' THEN inv.product_details ELSE '[]'::jsonb END)
                    ) elem
                  ), ', '), ''),
                  NULLIF((
                    SELECT STRING_AGG(DISTINCT scs_s.service_item_name, ', ')
                    FROM staff_commission_splits scs_s
                    WHERE scs_s.invoice_id = inv.id AND scs_s.tenant_id = ${tenantId}
                  ), ''),
                  ''
                ) AS service_names
              FROM paged_bookings pb
              LEFT JOIN customers c ON pb.customer_id = c.id AND c.tenant_id = ${tenantId}
              LEFT JOIN staff st ON pb.staff_id = st.id AND st.tenant_id = ${tenantId}
              LEFT JOIN LATERAL (
                SELECT i.id, i.invoice_number, i.status, i.payment_method, i.service_details, i.product_details
                FROM invoices i
                WHERE i.booking_id = pb.id AND i.tenant_id = ${tenantId}
                ORDER BY i.id DESC
                LIMIT 1
              ) inv ON TRUE
              ORDER BY pb.booking_date DESC, pb.booking_time DESC, pb.id DESC
            `
          } else {
            // SEARCH PATH: Filter by customer name, phone, booking number, invoice number, or service
            countPromise = sql`
              SELECT COUNT(DISTINCT b.id)::int as total
              FROM bookings b
              LEFT JOIN customers c ON b.customer_id = c.id AND c.tenant_id = ${tenantId}
              LEFT JOIN booking_services bs ON b.id = bs.booking_id AND bs.tenant_id = ${tenantId}
              LEFT JOIN services s ON bs.service_id = s.id AND s.tenant_id = ${tenantId}
              LEFT JOIN LATERAL (
                SELECT i.invoice_number, i.status
                FROM invoices i
                WHERE i.booking_id = b.id AND i.tenant_id = ${tenantId}
                ORDER BY i.id DESC
                LIMIT 1
              ) inv ON TRUE
              WHERE b.tenant_id = ${tenantId}
                AND b.booking_date::date >= ${dateFilterStart}::date
                AND b.booking_date::date <= ${dateFilterEnd}::date
                AND (
                  ${statusFilter}::text IS NULL
                  OR (
                    ${statusFilter}::text = 'paid'
                    AND (LOWER(COALESCE(inv.status, '')) IN ('paid', 'completed') OR b.status = 'completed')
                  )
                  OR (${statusFilter}::text <> 'paid' AND b.status = ${statusFilter})
                )
                AND (
                  c.full_name ILIKE ${searchPattern}
                  OR c.phone_number ILIKE ${searchPattern}
                  OR b.booking_number ILIKE ${searchPattern}
                  OR inv.invoice_number ILIKE ${searchPattern}
                  OR s.name ILIKE ${searchPattern}
                )
            `

            bookingsPromise = sql`
              WITH filtered_bookings AS (
                SELECT DISTINCT b.id
                FROM bookings b
                LEFT JOIN customers c ON b.customer_id = c.id AND c.tenant_id = ${tenantId}
                LEFT JOIN booking_services bs ON b.id = bs.booking_id AND bs.tenant_id = ${tenantId}
                LEFT JOIN services s ON bs.service_id = s.id AND s.tenant_id = ${tenantId}
                LEFT JOIN LATERAL (
                  SELECT i.invoice_number, i.status
                  FROM invoices i
                  WHERE i.booking_id = b.id AND i.tenant_id = ${tenantId}
                  ORDER BY i.id DESC
                  LIMIT 1
                ) inv ON TRUE
                WHERE b.tenant_id = ${tenantId}
                  AND b.booking_date::date >= ${dateFilterStart}::date
                  AND b.booking_date::date <= ${dateFilterEnd}::date
                  AND (
                    ${statusFilter}::text IS NULL
                    OR (
                      ${statusFilter}::text = 'paid'
                      AND (LOWER(COALESCE(inv.status, '')) IN ('paid', 'completed') OR b.status = 'completed')
                    )
                    OR (${statusFilter}::text <> 'paid' AND b.status = ${statusFilter})
                  )
                  AND (
                    c.full_name ILIKE ${searchPattern}
                    OR c.phone_number ILIKE ${searchPattern}
                    OR b.booking_number ILIKE ${searchPattern}
                    OR inv.invoice_number ILIKE ${searchPattern}
                    OR s.name ILIKE ${searchPattern}
                  )
              ),
              paged_bookings AS (
                SELECT b.id, b.booking_number, b.customer_id, b.staff_id, b.booking_date, b.booking_time, b.total_amount, b.status, b.payment_method, b.notes, b.created_at
                FROM bookings b
                JOIN filtered_bookings fb ON b.id = fb.id
                ORDER BY b.booking_date DESC, b.booking_time DESC, b.id DESC
                LIMIT ${limit} OFFSET ${offset}
              )
              SELECT
                pb.id,
                pb.booking_number,
                pb.customer_id,
                pb.staff_id,
                TO_CHAR(pb.booking_date::date, 'YYYY-MM-DD') AS booking_date,
                pb.booking_time,
                pb.total_amount,
                pb.status,
                inv.status AS invoice_status,
                inv.invoice_number AS invoice_number,
                COALESCE(inv.payment_method, pb.payment_method) AS payment_method,
                pb.notes,
                pb.created_at,
                c.full_name AS customer_name,
                c.phone_number AS customer_phone,
                COALESCE(
                  st.name,
                  NULLIF((
                    SELECT STRING_AGG(DISTINCT st2.name, ', ')
                    FROM staff_commission_splits scs2
                    JOIN staff st2 ON scs2.staff_id = st2.id
                    WHERE scs2.invoice_id = inv.id AND scs2.tenant_id = ${tenantId}
                  ), '')
                ) AS staff_name,
                COALESCE(
                  NULLIF((
                    SELECT STRING_AGG(DISTINCT s.name, ', ')
                    FROM booking_services bs
                    JOIN services s ON bs.service_id = s.id AND s.tenant_id = ${tenantId}
                    WHERE bs.booking_id = pb.id AND bs.tenant_id = ${tenantId}
                  ), ''),
                  NULLIF(ARRAY_TO_STRING(ARRAY(
                    SELECT elem->>'name'
                    FROM jsonb_array_elements(
                      (CASE WHEN jsonb_typeof(inv.service_details) = 'array' THEN inv.service_details ELSE '[]'::jsonb END)
                      || (CASE WHEN jsonb_typeof(inv.product_details) = 'array' THEN inv.product_details ELSE '[]'::jsonb END)
                    ) elem
                  ), ', '), ''),
                  NULLIF((
                    SELECT STRING_AGG(DISTINCT scs_s.service_item_name, ', ')
                    FROM staff_commission_splits scs_s
                    WHERE scs_s.invoice_id = inv.id AND scs_s.tenant_id = ${tenantId}
                  ), ''),
                  ''
                ) AS service_names
              FROM paged_bookings pb
              LEFT JOIN customers c ON pb.customer_id = c.id AND c.tenant_id = ${tenantId}
              LEFT JOIN staff st ON pb.staff_id = st.id AND st.tenant_id = ${tenantId}
              LEFT JOIN LATERAL (
                SELECT i.id, i.invoice_number, i.status, i.payment_method, i.service_details, i.product_details
                FROM invoices i
                WHERE i.booking_id = pb.id AND i.tenant_id = ${tenantId}
                ORDER BY i.id DESC
                LIMIT 1
              ) inv ON TRUE
              ORDER BY pb.booking_date DESC, pb.booking_time DESC, pb.id DESC
            `
          }

          const [statsResult, countResult, bookingsRows] = await Promise.all([
            statsPromise,
            countPromise,
            bookingsPromise,
          ])

          const statsRow = statsResult[0] || {}
          const stats: BookingStats = {
            total: Number(statsRow.total) || 0,
            today: Number(statsRow.today) || 0,
            pending: Number(statsRow.pending) || 0,
            confirmed: Number(statsRow.confirmed) || 0,
            completed: Number(statsRow.completed) || 0,
            cancelled: Number(statsRow.cancelled) || 0,
            revenue: Number(statsRow.revenue) || 0,
          }

          const total = Number(countResult[0]?.total || 0)
          const bookings = bookingsRows.map(mapBookingResult)

          return { bookings, total, stats }
        },
        120
      )
    } catch (error) {
      console.error("Error fetching bookings page data:", error)
      return {
        bookings: [],
        total: 0,
        stats: { total: 0, today: 0, pending: 0, confirmed: 0, completed: 0, cancelled: 0, revenue: 0 },
      }
    }
  })
}

export async function getBookingsPaginated(
  startDate?: string,
  endDate?: string,
  status?: string,
  search?: string,
  offset: number = 0,
  limit: number = 50
): Promise<{ data: Booking[]; total: number }> {
  const result = await getBookingsPageData({
    startDate,
    endDate,
    status,
    search,
    offset,
    limit,
  })
  return { data: result.bookings, total: result.total }
}
