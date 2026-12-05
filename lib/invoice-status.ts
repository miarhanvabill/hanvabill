const migratedTenants = new Set<string>()

/**
 * Ensures there are no legacy `'draft'` or `NULL` invoice statuses for the tenant.
 * Checkout historically omitted `status`, causing Postgres `DEFAULT 'draft'` on paid sales.
 * Runs at most once per tenant per server instance.
 */
export async function ensureNoDraftInvoices(sql: any, tenantId: number | string) {
  const key = String(tenantId)
  if (migratedTenants.has(key)) return
  migratedTenants.add(key)
  try {
    await sql`
      UPDATE invoices
      SET status = 'paid', updated_at = NOW()
      WHERE tenant_id = ${tenantId}
        AND (status IS NULL OR LOWER(status) = 'draft')
    `
  } catch (err) {
    migratedTenants.delete(key)
    console.error("Failed to update draft invoices to paid:", err)
  }
}
