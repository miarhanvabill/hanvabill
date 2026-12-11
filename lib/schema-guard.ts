// lib/schema-guard.ts
// Process-level memoization for idempotent runtime schema/migration checks.
// Prevents repeating CREATE TABLE / ALTER TABLE round-trips on every request.

const completedSchemas = new Set<string>()
const inFlightSchemas = new Map<string, Promise<void>>()

export async function ensureSchemaOnce(key: string, fn: () => Promise<any>): Promise<void> {
  if (completedSchemas.has(key)) return

  const existing = inFlightSchemas.get(key)
  if (existing) return existing

  const promise = (async () => {
    try {
      await fn()
      completedSchemas.add(key)
    } finally {
      inFlightSchemas.delete(key)
    }
  })()

  inFlightSchemas.set(key, promise)
  return promise
}
