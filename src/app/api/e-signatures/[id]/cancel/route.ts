import { getPooledRouteClient } from "@/lib/supabase"
import { NextResponse } from "next/server"
import { validateCSRF } from "@/lib/csrf"
import { documentRateLimit } from "@/lib/rate-limiter"
import { withErrorBoundary, createAppError } from "@/lib/api-error"
import { logAuditEvent, getClientIp, getClientUserAgent } from "@/lib/audit"

// POST /api/e-signatures/[id]/cancel - Cancel a pending signature request
export const POST = withErrorBoundary(async (request: Request, { params }: { params: { id: string } }) => {
  const rateLimitError = await documentRateLimit(request)
  if (rateLimitError) return rateLimitError

  await validateCSRF(request)

  const supabase = await getPooledRouteClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  const signatureRequestId = params.id

  // Verify ownership
  const { data: sigRequest, error: fetchError } = await supabase
    .from("signature_requests")
    .select("id, user_id, status")
    .eq("id", signatureRequestId)
    .single()

  if (fetchError || !sigRequest) {
    throw createAppError("Signature request not found", 404, "NOT_FOUND")
  }

  if (sigRequest.user_id !== user.id) {
    throw createAppError("Forbidden", 403, "FORBIDDEN")
  }

  if (sigRequest.status !== "pending") {
    throw createAppError("Only pending signature requests can be cancelled", 400, "BAD_REQUEST")
  }

  const { error } = await supabase
    .from("signature_requests")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", signatureRequestId)

  if (error) {
    throw createAppError(error.message, 500, "DATABASE_ERROR")
  }

  await logAuditEvent({
    userId: user.id,
    action: "signature.cancel",
    entityType: "signature_requests",
    entityId: signatureRequestId,
    severity: "medium",
    ipAddress: getClientIp(request),
    userAgent: getClientUserAgent(request),
  })

  return NextResponse.json({ success: true, status: "cancelled" })
})
