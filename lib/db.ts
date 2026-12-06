// lib/db.ts
import { neon } from "@neondatabase/serverless"

const databaseUrl = process.env.DATABASE_URL || "postgresql://placeholder:placeholder@ep-placeholder.neon.tech/placeholder?sslmode=require"

// Base SQL client without tenant context (reliable singleton)
const baseSql = neon(databaseUrl)

// Fast in-memory cache for internal tenant IDs (avoids Redis serialization quirks)
const tenantIdCache = new Map<string, string>();

/**
 * Get the internal tenant ID from a tenant key (Clerk orgId or orgSlug)
 */
export async function getInternalTenantId(tenantKey: string, orgId?: string): Promise<string> {
  const cacheKey = String(tenantKey || "").trim();
  if (!cacheKey) return "1";
  if (tenantIdCache.has(cacheKey)) {
    return tenantIdCache.get(cacheKey)!;
  }

  try {
    // 0. If tenantKey is already a numeric ID, verify existence and return it
    if (/^\d+$/.test(cacheKey)) {
      const byIdResult = await baseSql`
        SELECT id FROM tenants WHERE id = ${Number(cacheKey)} LIMIT 1
      `.catch(() => [])
      if (byIdResult.length > 0) {
        const idStr = String(byIdResult[0].id);
        tenantIdCache.set(cacheKey, idStr);
        return idStr;
      }
    }

    // 1. First try to find by slug (case-insensitive)
    const bySlugResult = await baseSql`
      SELECT id, tenant_key, slug FROM tenants 
      WHERE (LOWER(slug) = LOWER(${tenantKey}) OR slug = ${tenantKey})
      LIMIT 1
    `.catch(() => [])
    
    if (bySlugResult.length > 0) {
      const idStr = String(bySlugResult[0].id);
      tenantIdCache.set(cacheKey, idStr);
      if (orgId && bySlugResult[0].tenant_key !== orgId) {
        baseSql`UPDATE tenants SET tenant_key = ${orgId} WHERE id = ${bySlugResult[0].id}`.catch(() => {});
      }
      return idStr;
    }

    // 1b. Check by mini_website_settings custom_url_slug
    const byMiniWebsiteSlug = await baseSql`
      SELECT tenant_id as id FROM mini_website_settings 
      WHERE (LOWER(custom_url_slug) = LOWER(${tenantKey}) OR custom_url_slug = ${tenantKey})
      LIMIT 1
    `.catch(() => [])
    if (byMiniWebsiteSlug.length > 0) {
      const idStr = String(byMiniWebsiteSlug[0].id);
      tenantIdCache.set(cacheKey, idStr);
      return idStr;
    }
    
    // 2. If not found by slug, try by tenant_key
    const byKeyResult = await baseSql`
      SELECT id, tenant_key, slug FROM tenants 
      WHERE tenant_key = ${tenantKey}
      LIMIT 1
    `.catch(() => [])
    
    if (byKeyResult.length > 0) {
      const idStr = String(byKeyResult[0].id);
      tenantIdCache.set(cacheKey, idStr);
      return idStr;
    }

    // 3. If orgId is provided and different from tenantKey, check by orgId
    if (orgId && orgId !== tenantKey) {
      const byOrgResult = await baseSql`
        SELECT id, tenant_key, slug FROM tenants 
        WHERE (tenant_key = ${orgId} OR LOWER(slug) = LOWER(${orgId})) 
        LIMIT 1
      `.catch(() => [])
      if (byOrgResult.length > 0) {
        const idStr = String(byOrgResult[0].id);
        tenantIdCache.set(cacheKey, idStr);
        return idStr;
      }
    }

    // 4. Try matching by tenant name
    const byNameResult = await baseSql`
      SELECT id FROM tenants WHERE LOWER(name) = LOWER(${tenantKey}) LIMIT 1
    `.catch(() => [])
    if (byNameResult.length > 0) {
      const idStr = String(byNameResult[0].id);
      tenantIdCache.set(cacheKey, idStr);
      return idStr;
    }

    // 5. Fallback: first active tenant in DB
    const fallbackActive = await baseSql`
      SELECT id FROM tenants WHERE LOWER(status) = 'active' ORDER BY id ASC LIMIT 1
    `.catch(() => [])
    if (fallbackActive.length > 0) {
      const idStr = String(fallbackActive[0].id);
      tenantIdCache.set(cacheKey, idStr);
      return idStr;
    }

    // 7. Fallback: ANY tenant in DB
    const fallbackAny = await baseSql`
      SELECT id FROM tenants ORDER BY id ASC LIMIT 1
    `.catch(() => [])
    if (fallbackAny.length > 0) {
      const idStr = String(fallbackAny[0].id);
      tenantIdCache.set(cacheKey, idStr);
      return idStr;
    }

    // 8. Ultimate fallback: create default tenant row if table is completely empty
    const createdTenant = await baseSql`
      INSERT INTO tenants (name, slug, tenant_key, status)
      VALUES ('Default Business', ${tenantKey}, ${tenantKey}, 'active')
      RETURNING id
    `.catch(() => [])
    if (createdTenant.length > 0) {
      const idStr = String(createdTenant[0].id);
      tenantIdCache.set(cacheKey, idStr);
      return idStr;
    }

    return "1";
  } catch (error) {
    console.error("[DB] Error fetching internal tenant ID:", error)
    return "1";
  }
}

/**
 * Return the reliable SQL client
 * All queries across the app explicitly filter by `WHERE tenant_id = ${tenantId}`.
 * Using the standard Neon client prevents PgBouncer connection option corruption.
 */
export function getTenantSql(tenantId: string) {
  return baseSql;
}

/**
 * Get an authenticated SQL client with tenant context
 */
/**
 * Strict tenant lookup: returns the tenant ID only when the key really matches
 * a tenant (numeric id, slug, mini-website slug, tenant_key or name).
 * Unlike getInternalTenantId it never falls back to another tenant and never
 * creates one. Returns null when nothing matches.
 */
const strictTenantIdCache = new Map<string, string>();
export async function findTenantIdStrict(tenantKey: string): Promise<string | null> {
  const key = String(tenantKey || "").trim();
  if (!key) return null;
  if (strictTenantIdCache.has(key)) return strictTenantIdCache.get(key)!;
  try {
    const rows: any[] = /^\d+$/.test(key)
      ? await baseSql`SELECT id FROM tenants WHERE id = ${Number(key)} LIMIT 1`
      : await baseSql`
          SELECT id FROM tenants
          WHERE LOWER(slug) = LOWER(${key}) OR tenant_key = ${key} OR LOWER(name) = LOWER(${key})
          ORDER BY (LOWER(slug) = LOWER(${key})) DESC, id ASC
          LIMIT 1
        `;
    let id: string | null = rows.length > 0 ? String(rows[0].id) : null;
    if (!id) {
      const mini: any[] = await baseSql`
        SELECT tenant_id AS id FROM mini_website_settings
        WHERE LOWER(custom_url_slug) = LOWER(${key})
        LIMIT 1
      `.catch(() => []);
      id = mini.length > 0 ? String(mini[0].id) : null;
    }
    if (id) strictTenantIdCache.set(key, id);
    return id;
  } catch (error) {
    console.error("[DB] Strict tenant lookup failed:", error);
    return null;
  }
}

export async function getAuthenticatedSql(tenantKey: string, orgId?: string) {
  const tenantId = await getInternalTenantId(tenantKey, orgId)
  
  return { 
    sql: baseSql, 
    tenantId, 
    tenantKey 
  };
}

// Export the base SQL client for non-tenant-specific operations
export { baseSql as sql }
