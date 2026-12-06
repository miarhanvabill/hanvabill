import { Redis } from "@upstash/redis"

// Singleton Redis client
let redis: Redis | null = null;

try {
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    redis = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    })
  } else {
    console.warn("[Cache] UPSTASH_REDIS_REST_URL or TOKEN is missing. Redis cache will be disabled.");
  }
} catch (error) {
  console.warn("[Cache] Failed to initialize Redis client:", error);
}

/**
 * Save a value in cache with optional TTL
 */
export async function cacheSet<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
  if (!redis) return;
  try {
    const payload = typeof value === "string" ? value : JSON.stringify(value)
    if (ttlSeconds) {
      await redis.set(key, payload, { ex: ttlSeconds })
    } else {
      await redis.set(key, payload)
    }
  } catch (error) {
    console.warn(`[Cache] Error setting ${key}:`, error);
  }
}

/**
 * Get a cached value
 */
export async function cacheGet<T>(key: string): Promise<T | null> {
  if (!redis) return null;
  try {
    const data = await redis.get(key)
    if (!data) return null

    // If it's already an object, return directly
    if (typeof data === "object") {
      return data as T
    }

    // If it's a string, try parsing JSON
    return JSON.parse(data as string) as T
  } catch (err) {
    console.warn(`[cacheGet] Failed to parse cache for key=${key}, returning raw value`, err)
    return null
  }
}

/**
 * Delete a cached value
 */
export async function cacheDel(key: string): Promise<void> {
  if (!redis) return;
  try {
    await redis.del(key)
  } catch (error) {
    console.warn(`[Cache] Error deleting ${key}:`, error);
  }
}

/**
 * Read a monotonic cache-busting version for a scoped namespace (e.g. "customers:123").
 * Returning 1 on error or missing key keeps cache keys consistent and O(1) to invalidate.
 */
export async function getCacheVersion(scope: string): Promise<number> {
  if (!redis) return 1;
  try {
    const val = await redis.get<number | string>(`cache:ver:${scope}`);
    const parsed = Number(val);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  } catch (error) {
    console.warn(`[Cache] Error reading version for ${scope}:`, error);
    return 1;
  }
}

/**
 * Atomically bump the cache-busting version for a scoped namespace.
 * Invalidates all parameterized keys (search, pagination, filters, stats) in a single O(1) Redis call.
 */
export async function bumpCacheVersion(scope: string): Promise<number> {
  if (!redis) return 1;
  try {
    const next = await redis.incr(`cache:ver:${scope}`);
    return Number(next) || 1;
  } catch (error) {
    console.warn(`[Cache] Error bumping version for ${scope}:`, error);
    return 1;
  }
}

/**
 * Simple cache wrapper: check cache first, otherwise fetch + store
 */
export async function cacheFetch<T>(
  key: string,
  fetchFn: () => Promise<T>,
  ttlSeconds = 60
): Promise<T> {
  if (!redis) {
    return fetchFn();
  }

  let cached: T | null = null;
  try {
    cached = await cacheGet<T>(key);
  } catch (error) {
    console.warn(`[Cache] cacheGet error for ${key}:`, error);
  }

  if (cached !== null && cached !== undefined) {
    return cached;
  }

  const fresh = await fetchFn();

  try {
    await cacheSet(key, fresh, ttlSeconds);
  } catch (error) {
    console.warn(`[Cache] cacheSet error for ${key}:`, error);
  }

  return fresh;
}

export default redis
