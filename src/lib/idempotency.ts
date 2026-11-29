import { createServiceRoleClient } from "@/lib/supabase"
import { NextResponse } from "next/server"
import logger from "@/lib/logger"

const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60 // 24 hours
const IDEMPOTENCY_PREFIX = "idempotency:"

export interface IdempotencyResult<T> {
  success: boolean
  response?: NextResponse
  data?: T
  isDuplicate?: boolean
}

export async function checkIdempotencyKey(
  idempotencyKey: string,
  userId: string
): Promise<IdempotencyResult<unknown> | null> {
  try {
    const supabase = await createServiceRoleClient()
    const key = `${IDEMPOTENCY_PREFIX}${userId}:${idempotencyKey}`

    // Check if key exists
    const { data: existing } = await (supabase as any)
      .from("idempotency_keys")
      .select("response_body, status_code, created_at")
      .eq("key", key)
      .single()

    if (existing) {
      // Return cached response
      return {
        success: true,
        response: new NextResponse(existing.response_body, {
          status: existing.status_code,
          headers: { "X-Idempotency-Replay": "true" },
        }),
        isDuplicate: true,
      }
    }

    // Create placeholder entry to prevent race conditions
    const { error: insertError } = await (supabase as any)
      .from("idempotency_keys")
      .insert({
        key,
        user_id: userId,
        response_body: null,
        status_code: null,
        expires_at: new Date(Date.now() + IDEMPOTENCY_TTL_SECONDS * 1000).toISOString(),
      })

    if (insertError && insertError.code !== "23505") { // Ignore unique violation
      logger.warn("Failed to create idempotency key placeholder", { error: insertError.message })
    }

    return null // No duplicate, proceed with request
  } catch (error) {
    // On error, allow request to proceed (fail open for idempotency)
    logger.warn("Idempotency check failed, allowing request", { error: String(error) })
    return null
  }
}

export async function storeIdempotencyResult(
  idempotencyKey: string,
  userId: string,
  response: NextResponse
): Promise<void> {
  try {
    const supabase = await createServiceRoleClient()
    const key = `${IDEMPOTENCY_PREFIX}${userId}:${idempotencyKey}`

    // Clone response to read body
    const clonedResponse = response.clone()
    const body = await clonedResponse.text()

    await (supabase as any)
      .from("idempotency_keys")
      .update({
        response_body: body,
        status_code: response.status,
      })
      .eq("key", key)
  } catch (error) {
    logger.warn("Failed to store idempotency result", { error: String(error) })
  }
}

export function extractIdempotencyKey(request: Request): string | null {
  return request.headers.get("Idempotency-Key") || request.headers.get("idempotency-key")
}

export function withIdempotency(
  handler: (req: Request, userId: string) => Promise<NextResponse>
) {
  return async (req: Request, userId: string): Promise<NextResponse> => {
    const idempotencyKey = extractIdempotencyKey(req)
    
    if (!idempotencyKey) {
      // No idempotency key provided, proceed without idempotency
      return handler(req, userId)
    }

    // Validate key format (UUID or alphanumeric with hyphens/underscores, max 256 chars)
    if (!/^[a-zA-Z0-9_-]{1,256}$/.test(idempotencyKey)) {
      return NextResponse.json(
        { error: "Invalid Idempotency-Key format" },
        { status: 400 }
      )
    }

    // Check for existing result
    const existing = await checkIdempotencyKey(idempotencyKey, userId)
    if (existing?.response) {
      return existing.response
    }

    // Execute handler
    const response = await handler(req, userId)

    // Store result for future replay
    if (response.status < 500) { // Don't cache server errors
      await storeIdempotencyResult(idempotencyKey, userId, response)
    }

    return response
  }
}