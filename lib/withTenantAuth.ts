// lib/withTenantAuth.ts
import { auth, clerkClient } from "@clerk/nextjs/server"
import { getAuthenticatedSql, findTenantIdStrict, sql as baseSql } from "./db"

// Signed-in users who belong to no Clerk organization are resolved through the
// tenant_users table (by Clerk user id, then by email). They are never silently
// placed in another salon. Set ALLOW_DEFAULT_TENANT_FALLBACK=true to restore the
// old "first salon" behaviour in an emergency.
const userTenantCache = new Map<string, { tenantId: string | null; at: number }>()
const userOrgCache = new Map<string, { orgId?: string; orgSlug?: string; orgRole?: string; at: number }>()
const orgSlugCache = new Map<string, { slug?: string; at: number }>()
const USER_TENANT_TTL_MS = 5 * 60 * 1000

async function resolveTenantForUser(userId: string): Promise<string | null> {
  const cached = userTenantCache.get(userId)
  if (cached && Date.now() - cached.at < USER_TENANT_TTL_MS) return cached.tenantId

  let tenantId: string | null = null
  try {
    let rows: any[] = await baseSql`
      SELECT tenant_id FROM tenant_users
      WHERE clerk_user_id = ${userId} AND COALESCE(is_active, true) = true
      ORDER BY id ASC
      LIMIT 1
    `.catch(() => [])

    if (rows.length === 0) {
      const client = await clerkClient()
      const user = await client.users.getUser(userId).catch(() => null)
      const emails = (user?.emailAddresses || [])
        .map((e: any) => String(e?.emailAddress || "").toLowerCase())
        .filter(Boolean)
      if (emails.length > 0) {
        rows = await baseSql`
          SELECT tenant_id FROM tenant_users
          WHERE LOWER(email) = ANY(${emails}) AND COALESCE(is_active, true) = true
          ORDER BY id ASC
          LIMIT 1
        `.catch(() => [])
      }
    }

    if (rows.length > 0 && rows[0].tenant_id != null) {
      tenantId = await findTenantIdStrict(String(rows[0].tenant_id))
    }
  } catch (err: any) {
    console.warn("[withTenantAuth] user tenant lookup failed:", err?.message || err)
  }

  userTenantCache.set(userId, { tenantId, at: Date.now() })
  return tenantId
}

export async function withTenantAuth<T>(
  handler: (params: {
    sql: any
    tenantKey: string
    tenantId: string
    orgId?: string
    isClerkAdmin?: boolean
    clerkOrgRole?: string
    userId?: string
    request?: Request
  }) => Promise<T>,
  request?: Request
): Promise<T> {
  try {
    let authData: any = null
    try {
      authData = await auth()
    } catch (authErr: any) {
      console.warn("[withTenantAuth] auth() warning:", authErr?.message || authErr)
    }

    let userId = authData?.userId
    let orgId = authData?.orgId
    let orgSlug = authData?.orgSlug
    let orgRole = authData?.orgRole
    const sessionClaims = (authData?.sessionClaims || {}) as any
    let claimRole = sessionClaims.org_role || sessionClaims.role

    // 1. If user is authenticated but no active org is in session, auto-resolve their organization from Clerk (cached 5m)
    if (!orgId && userId) {
      const cachedOrg = userOrgCache.get(userId)
      if (cachedOrg && Date.now() - cachedOrg.at < USER_TENANT_TTL_MS) {
        orgId = cachedOrg.orgId || orgId
        orgSlug = cachedOrg.orgSlug || orgSlug
        if (!orgRole && cachedOrg.orgRole) orgRole = cachedOrg.orgRole
      } else {
        try {
          const client = await clerkClient()
          const userOrgs = await client.users.getOrganizationMembershipList({ userId })
          if (userOrgs?.data && userOrgs.data.length > 0) {
            const firstMembership = userOrgs.data[0]
            orgId = firstMembership.organization.id
            orgSlug = firstMembership.organization.slug || orgSlug
            if (!orgRole) {
              orgRole = firstMembership.role
            }
          }
          userOrgCache.set(userId, { orgId, orgSlug, orgRole, at: Date.now() })
        } catch (clerkErr) {
          console.warn("[withTenantAuth] Failed to auto-resolve user org:", clerkErr)
        }
      }
    }

    if (!userId) {
      // Check if headers have tenant info forwarded by middleware
      const fallbackKey = request?.headers?.get("x-tenant-key") || request?.headers?.get("x-tenant-id") || "default"
      const { sql, tenantId } = await getAuthenticatedSql(fallbackKey)
      return await handler({ 
        sql, 
        tenantKey: fallbackKey, 
        tenantId, 
        isClerkAdmin: false,
        request 
      })
    }

    // 2. If orgSlug is missing, try fetching it (cached 5m)
    if (orgId && !orgSlug) {
      const cachedSlug = orgSlugCache.get(orgId)
      if (cachedSlug && Date.now() - cachedSlug.at < USER_TENANT_TTL_MS) {
        if (cachedSlug.slug) orgSlug = cachedSlug.slug
      } else {
        try {
          const client = await clerkClient()
          const org = await client.organizations.getOrganization({ organizationId: orgId })
          if (org?.slug) {
            orgSlug = org.slug
          }
          orgSlugCache.set(orgId, { slug: orgSlug, at: Date.now() })
        } catch (orgErr) {
          console.warn("[withTenantAuth] Failed to fetch organization details:", orgErr)
        }
      }
    }

    // 3. Determine if user is Admin in Clerk
    const isClerkAdmin = 
      orgRole === "org:admin" || 
      orgRole === "admin" || 
      claimRole === "org:admin" || 
      claimRole === "admin"

    // A signed-in user with no organization: find their salon via tenant_users.
    if (!orgId && !orgSlug && process.env.ALLOW_DEFAULT_TENANT_FALLBACK !== "true") {
      const linkedTenantId = await resolveTenantForUser(userId)
      if (!linkedTenantId) {
        console.warn("[withTenantAuth] signed-in user is not linked to any salon:", userId)
        throw new Error("NO_TENANT_LINKED: This account is not linked to any salon yet. Ask your salon admin to add you.")
      }
      const { sql, tenantId } = await getAuthenticatedSql(linkedTenantId)
      return await handler({
        sql,
        tenantKey: linkedTenantId,
        tenantId,
        isClerkAdmin: false,
        clerkOrgRole: orgRole || claimRole || undefined,
        userId,
        request,
      })
    }

    const tenantKey = orgSlug || orgId || "default"
    const { sql, tenantId } = await getAuthenticatedSql(tenantKey, orgId || undefined)

    return await handler({ 
      sql, 
      tenantKey, 
      tenantId, 
      orgId: orgId || undefined, 
      isClerkAdmin,
      clerkOrgRole: orgRole || claimRole || undefined,
      userId,
      request 
    })
  } catch (err: any) {
    console.error("[WITH_TENANT_AUTH_FATAL]", err?.message || err)
    throw err
  }
}

// Make sure this is the only export from this file
// Remove any other exports if they exist
