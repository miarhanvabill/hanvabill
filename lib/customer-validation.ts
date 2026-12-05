const UNKNOWN_CUSTOMER_NAMES = new Set([
  "unknown",
  "unknown customer",
  "guest",
  "guest customer",
  "anonymous",
  "na",
  "n/a",
  "none",
  "null",
  "undefined",
  "-",
])

export const CUSTOMER_REQUIRED_MESSAGE =
  "Customer is unknown or not selected. Please select or create a customer."

export function isUnknownCustomerName(name?: string | null): boolean {
  const normalized = String(name ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
  if (!normalized) return true
  return UNKNOWN_CUSTOMER_NAMES.has(normalized)
}

export function isValidCheckoutCustomer(
  customer?: {
    id?: number | null
    name?: string | null
    full_name?: string | null
    phone?: string | null
    phone_number?: string | null
  } | null,
  options?: { allowOfflineNegativeId?: boolean }
): boolean {
  if (!customer) return false
  const id = Number(customer.id)
  const displayName = customer.name ?? customer.full_name
  if (isUnknownCustomerName(displayName)) return false
  if (Number.isFinite(id) && id > 0) return true
  if (options?.allowOfflineNegativeId && Number.isFinite(id) && id < 0) {
    const phone = String(customer.phone ?? customer.phone_number ?? "").replace(/\D/g, "")
    return phone.length >= 10
  }
  return false
}
