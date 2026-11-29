import { NextResponse, NextRequest } from "next/server"
import { validateEnv } from "@/lib/env"
import {
  parseApiVersion,
  apiVersionHeaders,
} from "@/lib/api-version"
import { CONFIG } from "@/lib/constants"
import logger from "@/lib/logger"

let envValidated = false
let envValidationError: Error | null = null

async function ensureEnvValidated(): Promise<void> {
  if (envValidated || envValidationError) return
  try {
    await validateEnv()
    envValidated = true
  } catch (err) {
    envValidationError = err instanceof Error ? err : new Error(String(err))
    logger.error("Environment validation failed", {
      error: envValidationError.message,
    })
  }
}

function generateCspNonce(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return btoa(String.fromCharCode(...bytes))
}

function buildCspHeader(nonce: string): string {
  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    ...(process.env.NODE_ENV === "development" ? ["'unsafe-eval'"] : []),
  ].join(" ")
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: https:",
    "font-src 'self'",
    "connect-src 'self' https: wss:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ")
}

function buildCspReportOnlyHeader(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' https:`,
    `style-src 'self' 'nonce-${nonce}' https:`,
    "img-src 'self' data: https:",
    "font-src 'self' https:",
    "connect-src 'self' https: wss:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "report-uri /api/csp-report",
  ].join("; ")
}

function generateRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID()
  }
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15)
}

// Type for middleware functions
type MiddlewareFn = (request: NextRequest, response: NextResponse) => Promise<NextResponse | void>

// ============================================================================
// Individual Middleware Functions
// ============================================================================

async function withCspNonce(request: NextRequest, response: NextResponse): Promise<NextResponse> {
  const cspNonce = generateCspNonce()
  response.headers.set("x-csp-nonce", cspNonce)
  response.headers.set("Content-Security-Policy", buildCspHeader(cspNonce))
  response.headers.set("Content-Security-Policy-Report-Only", buildCspReportOnlyHeader(cspNonce))

  // Also set nonce on request so downstream (layout) can read it via headers()
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set("x-csp-nonce", cspNonce)
  const newRequest = new NextRequest(request.url, {
    headers: requestHeaders,
    method: request.method,
    body: request.body,
    redirect: request.redirect,
    credentials: request.credentials,
    cache: request.cache,
    integrity: request.integrity,
    keepalive: request.keepalive,
    mode: request.mode,
    referrer: request.referrer,
    referrerPolicy: request.referrerPolicy,
  })
  return NextResponse.next({ request: newRequest })
}

async function withRedirectLoopProtection(request: NextRequest, response: NextResponse): Promise<NextResponse | void> {
  const redirectCount = parseInt(request.headers.get("x-redirect-count") || "0", 10)
  if (redirectCount > 10) {
    logger.warn("Redirect loop detected", { url: request.url, redirectCount })
    return NextResponse.redirect(new URL("/error?code=redirect_loop", request.url))
  }
  if (redirectCount > 0) {
    response.headers.set("x-redirect-count", String(redirectCount + 1))
  }
}

async function withBodySizeLimit(request: NextRequest, response: NextResponse): Promise<NextResponse | void> {
  const contentLength = request.headers.get("content-length")
  if (contentLength) {
    const size = parseInt(contentLength, 10)
    if (size > CONFIG.bodySize.maxApiRequest) {
      return NextResponse.json(
        { error: "Request body too large" },
        { status: 413 }
      )
    }
  }
}

async function withPageAuthRedirects(request: NextRequest, response: NextResponse): Promise<NextResponse | void> {
  const pathname = request.nextUrl.pathname
  const isProtectedPage = CONFIG.auth.protectedRoutes.some((route) => pathname.startsWith(route))
  const isApiRoute = pathname.startsWith("/api/")

  // Only create auth client for protected routes — public pages don't need it
  if (!isProtectedPage && !isApiRoute) return

  let createRouteAuthClient
  try {
    const mod = await import("@/lib/supabase")
    createRouteAuthClient = mod.createRouteAuthClient
  } catch {
    createRouteAuthClient = undefined
  }

  let user = null
  if (createRouteAuthClient) {
    try {
      const client = await createRouteAuthClient()
      const { data } = client ? await client.auth.getUser() : { data: { user: null } }
      user = data?.user ?? null
    } catch {
      // Supabase unavailable; proceed without user context
    }
  }

  // Set user ID header for rate limiting (session-based auth) on API routes
  if (isApiRoute && user) {
    response.headers.set("x-api-user-id", user.id)
  }

  if (isProtectedPage) {
    if (!user) {
      const loginUrl = new URL("/login", request.url)
      loginUrl.searchParams.set("redirect", pathname)
      return NextResponse.redirect(loginUrl)
    }

    response.headers.set("x-api-user-id", user.id)
  }
}

async function withApiVersioning(request: NextRequest, response: NextResponse): Promise<NextResponse> {
  const { version, deprecated } = parseApiVersion(request.headers)
  Object.entries(apiVersionHeaders(version)).forEach(([key, value]) => {
    response.headers.set(key, value)
  })
  if (deprecated) {
    response.headers.set("Sunset", "Sat, 01 Jan 2026 00:00:00 GMT")
    response.headers.set("Deprecation", "true")
  }
  return response
}

async function withApiKeyAuth(request: NextRequest, response: NextResponse): Promise<NextResponse | void> {
  const apiKey = request.headers.get("x-api-key")
  if (!apiKey) return

  let validateApiKey
  try {
    const mod = await import("@/lib/api-key")
    validateApiKey = mod.validateApiKey
  } catch {
    return
  }
  const validation = validateApiKey ? await validateApiKey(apiKey) : null
  if (!validation) {
    return NextResponse.json(
      { error: "Invalid API key" },
      { status: 401 }
    )
  }

  response.headers.set("x-api-user-id", validation.userId)
  response.headers.set("x-api-key-id", validation.key.id)
}

async function withPermissionEnforcement(request: NextRequest, response: NextResponse): Promise<NextResponse | void> {
  const pathname = request.nextUrl.pathname

  let requiresApiKeyPermission
  try {
    const mod = await import("@/lib/api-key")
    requiresApiKeyPermission = mod.requiresApiKeyPermission
  } catch {
    return
  }
  const requiredPermission = requiresApiKeyPermission ? requiresApiKeyPermission(pathname) : undefined

  if (!requiredPermission) return

  let checkApiKeyPermissions
  try {
    const mod = await import("@/lib/api-key")
    checkApiKeyPermissions = mod.checkApiKeyPermissions
  } catch {
    return
  }

  const apiKey = request.headers.get("x-api-key")
  const apiUserId = request.headers.get("x-api-user-id")

  // API key auth: validate key and permissions
  if (apiKey) {
    let validateApiKey
    try {
      const mod = await import("@/lib/api-key")
      validateApiKey = mod.validateApiKey
    } catch {
      return NextResponse.json(
        { error: "Invalid API key" },
        { status: 401 }
      )
    }
    const validation = validateApiKey ? await validateApiKey(apiKey) : null
    if (!validation) {
      return NextResponse.json(
        { error: "Invalid API key" },
        { status: 401 }
      )
    }
    const hasPermission = checkApiKeyPermissions ? await checkApiKeyPermissions(validation.key.permissions, requiredPermission) : { allowed: false }
    if (!hasPermission.allowed) {
      return NextResponse.json(
        { error: `Insufficient permissions: ${requiredPermission.join(", ")} required` },
        { status: 403 }
      )
    }
    return
  }

  // Session-based auth: user must be authenticated (x-api-user-id set by withPageAuthRedirects)
  // Session users are assumed to have full access to their own resources
  if (!apiUserId) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    )
  }
}

async function withRateLimiting(request: NextRequest, response: NextResponse): Promise<NextResponse | void> {
  const pathname = request.nextUrl.pathname
  const isApiKey = request.headers.has("x-api-key")

  let getAPIKeyRateLimitConfig, getRateLimitConfig, checkRateLimit, getClientIdentifier
  try {
    const rateMod = await import("@/lib/rate-limiter")
    getAPIKeyRateLimitConfig = rateMod.getAPIKeyRateLimitConfig
    getRateLimitConfig = rateMod.getRateLimitConfig
    checkRateLimit = rateMod.checkRateLimit
  } catch {
    return
  }
  try {
    const idMod = await import("@/lib/client-identifier")
    getClientIdentifier = idMod.getClientIdentifier
  } catch {
    return
  }

  if (!getAPIKeyRateLimitConfig || !getRateLimitConfig || !checkRateLimit || !getClientIdentifier) return

  const config = isApiKey
    ? getAPIKeyRateLimitConfig(pathname)
    : getRateLimitConfig(pathname)

  if (!config) return

  const identifier = getClientIdentifier(request)

  let rateLimitInfo
  try {
    rateLimitInfo = await checkRateLimit(identifier, config, pathname)
  } catch {
    // Rate limiter unavailable — allow request through
    return
  }

  response.headers.set("X-RateLimit-Limit", String(rateLimitInfo.total))
  response.headers.set("X-RateLimit-Remaining", String(rateLimitInfo.remaining))
  response.headers.set("X-RateLimit-Reset", String(Math.ceil(rateLimitInfo.resetTime / 1000)))

  if (rateLimitInfo.limited) {
    return NextResponse.json(
      { error: "Rate limit exceeded", retryAfter: Math.ceil((rateLimitInfo.resetTime - Date.now()) / 1000) },
      { status: 429 }
    )
  }
}

async function withSecurityHeaders(request: NextRequest, response: NextResponse): Promise<NextResponse> {
  Object.entries(CONFIG.security.headers).forEach(([key, value]) => {
    response.headers.set(key, value)
  })
  return response
}

async function withErrorHandling(request: NextRequest, response: NextResponse): Promise<NextResponse> {
  response.headers.set("x-request-id", request.headers.get("x-request-id") || generateRequestId())
  response.headers.set("Cache-Control", "private, no-store")
  return response
}

// ============================================================================
// Middleware Pipeline
// ============================================================================

const middlewarePipeline: MiddlewareFn[] = [
  withCspNonce,
  withRedirectLoopProtection,
  withBodySizeLimit,
  withPageAuthRedirects,
  withApiVersioning,
  withApiKeyAuth,
  withPermissionEnforcement,
  withRateLimiting,
  withSecurityHeaders,
  withErrorHandling,
]

function stripLocale(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean)
  if (segments.length > 0 && segments[0].length === 2 && /^[a-z]{2}$/.test(segments[0])) {
    return "/" + segments.slice(1).join("/")
  }
  return pathname
}

function isPublicPath(pathname: string): boolean {
  const path = stripLocale(pathname)
  const publicPaths = ["/", "/login", "/signup", "/forgot-password", "/reset-password", "/verify-email", "/auth", "/about", "/contact", "/blog", "/help", "/pricing", "/features", "/solutions", "/faq", "/terms", "/privacy", "/cancellation-policy", "/refund-policy", "/reader", "/document-generator", "/offline", "/api/auth/callback", "/api/auth/forgot-password", "/api/auth/reset-password", "/api/auth/signup", "/api/auth/login"]
  if (publicPaths.includes(path)) return true
  if (path.startsWith("/auth/")) return true
  if (path.startsWith("/api/") && !path.startsWith("/api/documents") && !path.startsWith("/api/billing")) return true
  return false
}

export async function middleware(request: NextRequest) {
  const requestId = request.headers.get("x-request-id") ?? generateRequestId()

  const pathname = request.nextUrl.pathname

  try {
    if (!isPublicPath(pathname)) {
      await ensureEnvValidated()
    }
  } catch {
    // Env validation failure is non-fatal; continue with degraded functionality
  }

  let response = NextResponse.next()
  response.headers.set("x-request-id", requestId)

  for (const mw of middlewarePipeline) {
    try {
      const result = await mw(request, response)
      if (result instanceof NextResponse) {
        return result
      }
      if (result !== undefined) {
        response = result
      }
    } catch (err) {
      logger.error("Middleware pipeline error", {
        middleware: mw.name || "unknown",
        error: err instanceof Error ? err.message : String(err),
        url: request.url,
      })
      // Continue to next middleware rather than failing the entire request
    }
  }

  return response
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico
     * - public folder
     */
    "/((?!_next/static|_next/image|favicon.ico|public/).*)",
  ],
}
