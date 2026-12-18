import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, NextRequest } from "next/server";

// Force Next.js Webpack to inline these environment variables into the Edge bundle
const dummy1 = process.env.CLERK_SECRET_KEY;
const dummy2 = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

const isProtectedRoute = createRouteMatcher([
  "/(.*)",
]);

const isPublicRoute = createRouteMatcher([
  "/staff-portal/login",
  "/staff-portal(.*)",
  "/staff-manifest.json",
  "/api/staff-portal(.*)",
  "/book",
  "/book/(.*)",
  "/bookings/customer-schedule(.*)",
  "/terms-of-service",
  "/privacy-policy",
  "/unauthorized-sign-in",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/api/public(.*)",
  "/api/health",
  "/inv",
  "/inv/(.*)",
  "/login",
  "/api/webhooks(.*)",
  "/manifest(.*)",
  "/sw.js",
  "/favicon.ico",
]);

const clerkMw = clerkMiddleware(async (auth, req) => {
  const { pathname } = req.nextUrl;

  // IMPORTANT: Prevent infinite redirect loops with Clerk's internal routes (like /__clerk/v1/client/handshake)
  // If we don't skip them, auth.protect() will intercept them and redirect back to sign-in recursively!
  if (pathname.startsWith("/__clerk")) {
    return NextResponse.next();
  }

  // Redirect /login directly to /sign-in
  if (pathname === "/login") {
    const signInUrl = new URL("/sign-in", req.url);
    const redirectUrl = req.nextUrl.searchParams.get("redirect_url");
    if (redirectUrl) signInUrl.searchParams.set("redirect_url", redirectUrl);
    return NextResponse.redirect(signInUrl);
  }

  // Always allow public endpoints and webhooks
  if (
    pathname.startsWith("/api/public") ||
    pathname.startsWith("/api/webhooks")
  ) {
    return NextResponse.next();
  }

  // 1) Allow public routes
  if (isPublicRoute(req)) {
    return NextResponse.next();
  }

  // 2) Protect protected routes
  if (isProtectedRoute(req) && !isPublicRoute(req)) {
    const authObject = await auth();
    if (!authObject.userId) {
      // Force redirect to local /sign-in instead of accounts.hanva.in
      const signInUrl = new URL("/sign-in", req.url);
      signInUrl.searchParams.set("redirect_url", req.url);
      return NextResponse.redirect(signInUrl);
    }
  }

  // 3) Resolve tenant from Clerk session claims
  const authObject = await auth();
  const claims = (authObject.sessionClaims || {}) as Record<string, any>;
  const tenantId =
    (claims.org_id as string) ||
    (claims.tenantId as string) ||
    (claims.tenant_Id as string) ||
    authObject.orgId ||
    null;

  const tenantKey =
    (claims.org_slug as string) ||
    (claims.organization_slug as string) ||
    (claims.org_name as string) ||
    null;

  // 4) Prepare request headers to forward to route handlers
  const requestHeaders = new Headers(req.headers);
  if (tenantId) requestHeaders.set("x-tenant-id", tenantId);
  if (tenantKey) requestHeaders.set("x-tenant-key", tenantKey);

  // 5) Handle CORS for API routes
  if (pathname.startsWith("/api/")) {
    if (req.method === "OPTIONS") {
      return new NextResponse(null, {
        status: 200,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
          "Access-Control-Allow-Headers":
            "Content-Type, Authorization, Clerk-Auth, x-tenant-id, x-tenant-key",
        },
      });
    }

    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("Access-Control-Allow-Origin", "*");
    res.headers.set(
      "Access-Control-Allow-Methods",
      "GET, POST, PUT, DELETE, OPTIONS"
    );
    res.headers.set(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, Clerk-Auth, x-tenant-id, x-tenant-key"
    );
    return res;
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
});

export default async function middleware(req: NextRequest, event: any) {
  try {
    const host = req.headers.get("host") || req.nextUrl.host || "";
    const isStaffSubdomain = host.startsWith("staff.") || host.includes("staff.biz.hanva.in");
    const { pathname } = req.nextUrl;

    // Staff manifest and static assets
    if (pathname === "/staff-manifest.json") {
      return NextResponse.next();
    }

    // 1. Staff Subdomain Handling (e.g. staff.biz.hanva.in or staff.localhost:3000)
    if (isStaffSubdomain) {
      const requestHeaders = new Headers(req.headers);
      requestHeaders.set("x-is-staff-portal", "1");

      // Allow Next.js assets, static files, and all API endpoints directly
      if (
        pathname.startsWith("/_next") ||
        pathname.startsWith("/favicon.ico") ||
        pathname === "/sw.js" ||
        pathname.startsWith("/api/") ||
        pathname.match(/\.(png|jpg|jpeg|svg|webp|ico|css|js|json|mp3|woff|woff2)$/)
      ) {
        return NextResponse.next({ request: { headers: requestHeaders } });
      }

      // Login page on subdomain
      if (pathname === "/login" || pathname === "/staff-portal/login") {
        return NextResponse.rewrite(new URL("/staff-portal/login", req.url), {
          request: { headers: requestHeaders },
        });
      }

      // Check staff session
      const hasStaffSession = req.cookies.has("staff_session");
      if (!hasStaffSession) {
        return NextResponse.redirect(new URL("/login", req.url));
      }

      // Rewrite internally so staff stays on staff.domain.com in browser URL
      if (pathname.startsWith("/staff-portal")) {
        return NextResponse.next({ request: { headers: requestHeaders } });
      }
      const targetPath = pathname === "/" ? "/staff-portal" : `/staff-portal${pathname}`;
      return NextResponse.rewrite(new URL(targetPath, req.url), {
        request: { headers: requestHeaders },
      });
    }

    // 2. Direct Staff Portal Path Handling (e.g. localhost:3000/staff-portal or biz.hanva.in/staff-portal)
    if (pathname.startsWith("/staff-portal")) {
      const requestHeaders = new Headers(req.headers);
      requestHeaders.set("x-is-staff-portal", "1");

      if (pathname === "/staff-portal/login") {
        return NextResponse.next({ request: { headers: requestHeaders } });
      }
      const hasStaffSession = req.cookies.has("staff_session");
      if (!hasStaffSession) {
        return NextResponse.redirect(new URL("/staff-portal/login", req.url));
      }
      return NextResponse.next({ request: { headers: requestHeaders } });
    }

    // Redirect bare 32-char hex receipt share tokens at root to /inv/[token]
    if (/^\/[0-9a-f]{32}$/i.test(pathname)) {
      return NextResponse.redirect(new URL(`/inv${pathname}`, req.url));
    }

    return await clerkMw(req, event);
  } catch (error: any) {
    console.error("Middleware crash caught:", error);
    
    const edgeEnv = {
      hasSecret: !!process.env.CLERK_SECRET_KEY,
      secretLength: process.env.CLERK_SECRET_KEY?.length || 0,
      hasPublishable: !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
      allKeys: Object.keys(process.env).filter(k => k.includes("CLERK") || k.includes("NEXT"))
    };

    return new NextResponse(
      JSON.stringify({ 
        error: "Middleware Error", 
        message: error?.message || String(error),
        edgeEnv,
        hint: edgeEnv.hasSecret ? "Key exists but Clerk still says missing" : "Key is completely missing in Edge runtime"
      }), 
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|css|js)$).*)",
    "/api/:path*",
  ],
};
