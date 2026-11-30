import { NextResponse } from "next/server"
import logger from "@/lib/logger"
import { createHash } from "crypto"
import { sanitizeObject } from "@/lib/logger"

export interface ApiErrorResponse {
  error: {
    code: string
    message: string
    request_id: string
    timestamp: string
  }
}

/**
 * Standardized application error class.
 * All throwing errors should use this class for consistent error handling.
 */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly statusCode: number,
    message: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message)
    this.name = "AppError"
  }

  static unauthorized(message = "Unauthorized", details?: Record<string, unknown>) {
    return new AppError("UNAUTHORIZED", 401, message, details)
  }

  static forbidden(message = "Forbidden", details?: Record<string, unknown>) {
    return new AppError("FORBIDDEN", 403, message, details)
  }

  static notFound(resource = "Resource", details?: Record<string, unknown>) {
    return new AppError("NOT_FOUND", 404, `${resource} not found`, details)
  }

  static validation(message: string, details?: Record<string, unknown>) {
    return new AppError("VALIDATION_ERROR", 400, message, details)
  }

  static rateLimited(message = "Rate limited", details?: Record<string, unknown>) {
    return new AppError("RATE_LIMITED", 429, message, details)
  }

  static internal(message = "Internal error", details?: Record<string, unknown>) {
    return new AppError("INTERNAL_ERROR", 500, message, details)
  }

  static unavailable(service: string, details?: Record<string, unknown>) {
    return new AppError("SERVICE_UNAVAILABLE", 503, `${service} unavailable`, details)
  }

  static conflict(message: string, details?: Record<string, unknown>) {
    return new AppError("CONFLICT", 409, message, details)
  }

  static timeout(message = "Request timeout", details?: Record<string, unknown>) {
    return new AppError("TIMEOUT", 504, message, details)
  }
}

/**
 * Pre-defined common errors for backward compatibility.
 * @deprecated Use AppError static methods instead (e.g., AppError.unauthorized())
 */
export const ERRORS = {
  UNAUTHORIZED: createAppError("Unauthorized", 401, "UNAUTHORIZED"),
  FORBIDDEN: createAppError("Forbidden", 403, "FORBIDDEN"),
  NOT_FOUND: createAppError("Not found", 404, "NOT_FOUND"),
  RATE_LIMITED: createAppError("Too many requests", 429, "RATE_LIMITED"),
  INTERNAL_ERROR: createAppError("Internal server error", 500, "INTERNAL_ERROR"),
} as const

/**
 * Backward-compatible factory function for creating AppError instances.
 * @deprecated Use AppError static methods instead (e.g., AppError.unauthorized())
 */
export function createAppError(message: string, statusCode: number, code: string): AppError {
  return new AppError(code, statusCode, message)
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError
}

export function getErrorStatusCode(error: unknown): number {
  if (isAppError(error)) {
    return error.statusCode
  }
  if (error instanceof Error) {
    // Network errors (DNS, connection refused, TLS, unreachable host) → 503
    if ((error as any).isNetworkError) {
      return 503
    }
    const msg = error.message.toLowerCase()
    if (msg.includes("unauthorized") || msg.includes("401")) return 401
    if (msg.includes("forbidden") || msg.includes("403")) return 403
    if (msg.includes("not found") || msg.includes("404")) return 404
    if (msg.includes("conflict") || msg.includes("409")) return 409
    if (msg.includes("rate limit") || msg.includes("429")) return 429
    if (msg.includes("timeout") || msg.includes("timed out")) return 504
    if (msg.includes("fetch") || msg.includes("network")) return 503
  }
  return 500
}

export function getErrorCode(error: unknown): string {
  if (isAppError(error)) {
    return error.code
  }
  return "INTERNAL_ERROR"
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  if (error && typeof error === "object" && "message" in error) {
    return String((error as any).message)
  }
  return "An unexpected error occurred"
}

export function generateRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID()
  }
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15)
}

export function apiErrorResponse(error: unknown, requestId: string): NextResponse<ApiErrorResponse> {
  const statusCode = getErrorStatusCode(error)
  const response: ApiErrorResponse = {
    error: {
      code: getErrorCode(error),
      message: getErrorMessage(error),
      request_id: requestId,
      timestamp: new Date().toISOString(),
    },
  }

  // Log full error server-side (including stack trace) but never return it to client
  if (statusCode >= 500) {
    const errorMeta: Record<string, unknown> = {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    }
    // Include endpoint context for network errors (without credentials)
    if ((error as any)?.endpoint) {
      errorMeta.endpoint = (error as any).endpoint
    }
    if ((error as any)?.cause) {
      errorMeta.cause = (error as any).cause instanceof Error ? (error as any).cause.message : String((error as any).cause)
    }
    logger.error(`[${requestId}] Server error`, sanitizeObject(errorMeta))
  }

  return NextResponse.json(response, {
    status: statusCode,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
    },
  })
}

export type ApiHandler = (req: Request, ...extra: any[]) => Promise<NextResponse>

const MAX_BODY_SIZE = 10 * 1024 * 1024 // 10MB

function validateBodySize(req: Request): NextResponse | null {
  if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
    const contentLength = req.headers.get("content-length")
    if (contentLength) {
      const size = parseInt(contentLength, 10)
      if (size > MAX_BODY_SIZE) {
        return NextResponse.json(
          { error: "Request body too large" },
          { status: 413 }
        )
      }
    }
  }
  return null
}

/**
 * Wraps an API route handler with standardized error handling.
 * Catches all unhandled exceptions, returns a consistent JSON error envelope,
 * and never leaks stack traces to clients.
 *
 * Usage:
 *   export const GET = withErrorBoundary(async (req) => {
 *     // handler logic
 *     return NextResponse.json({ data })
 *   })
 */
export function withErrorBoundary(handler: ApiHandler): ApiHandler {
  return async (req: Request, ...args: any[]): Promise<NextResponse> => {
    const requestId = req.headers.get("x-request-id") || generateRequestId()

    const bodySizeError = validateBodySize(req)
    if (bodySizeError) {
      bodySizeError.headers.set("x-request-id", requestId)
      return bodySizeError
    }

    try {
      const response = await handler(req, ...args)

      // Ensure request ID header on all responses
      response.headers.set("x-request-id", requestId)
      // Prevent caching of API responses containing user data
      response.headers.set("Cache-Control", "private, no-store")

      // Add ETag support for GET requests
      if (req.method === "GET") {
        const etagHeader = response.headers.get("etag")
        if (!etagHeader) {
          const ifNoneMatch = req.headers.get("if-none-match")
          try {
            const cloned = response.clone()
            const body = await cloned.text()
            const etag = createHash("sha256").update(body).digest("hex").slice(0, 32)
            response.headers.set("etag", `"${etag}"`)

            if (ifNoneMatch && ifNoneMatch.replace(/"/g, "") === etag) {
              return new NextResponse(null, {
                status: 304,
                headers: {
                  "x-request-id": requestId,
                  "etag": `"${etag}"`,
                  "Cache-Control": "private, no-store",
                },
              })
            }
          } catch {
            // If we can't read the body, skip ETag
          }
        }
      }

      return response
    } catch (error) {
      // Check if response already started (streaming)
      const err = error as { body?: unknown } | Response
      if (err instanceof Response || err.body !== undefined) {
        // Can't send JSON error - log and terminate stream
        logger.error("Error during streaming response", { requestId, error })
        return NextResponse.json(null, {
          status: 500,
          headers: {
            "x-request-id": requestId,
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
          },
        })
      }
      return apiErrorResponse(error, requestId)
    }
  }
}

/**
 * Convenience wrapper for handlers that need access to the request ID.
 */
export function withErrorBoundaryAndId(
  handler: (req: Request, requestId: string) => Promise<NextResponse>
): ApiHandler {
  return async (req: Request): Promise<NextResponse> => {
    const requestId = req.headers.get("x-request-id") || generateRequestId()

    try {
      const response = await handler(req, requestId)
      response.headers.set("x-request-id", requestId)
      return response
    } catch (error) {
      return apiErrorResponse(error, requestId)
    }
  }
}
