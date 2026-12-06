// lib/rate-limit.ts
// Small fixed-window rate limiter for public endpoints.
// Uses Upstash Redis when configured (shared across instances), otherwise an
// in-memory map (per instance). It never throws: if the store fails, the request is allowed.
import { Redis } from "@upstash/redis"

let redis: Redis | null = null
try {
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    redis = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    })
  }
} catch {
  redis = null
}

const memory = new Map<string, { count: number; resetAt: number }>()

export function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for") || ""
  return fwd.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown"
}

/** Returns true when the caller is still within `limit` requests per `windowSeconds`. */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const fullKey = `ratelimit:${key}`
  try {
    if (redis) {
      const count = await redis.incr(fullKey)
      if (count === 1) await redis.expire(fullKey, windowSeconds)
      return count <= limit
    }
  } catch (err) {
    console.warn("[rate-limit] Redis unavailable, using in-memory limiter:", err)
  }

  const now = Date.now()
  const entry = memory.get(fullKey)
  if (!entry || entry.resetAt <= now) {
    memory.set(fullKey, { count: 1, resetAt: now + windowSeconds * 1000 })
    if (memory.size > 5000) {
      for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k)
    }
    return true
  }
  entry.count += 1
  return entry.count <= limit
}
