import { getPooledRouteClient } from "@/lib/supabase"
import { NextResponse } from "next/server"
import { validateCSRF } from "@/lib/csrf"
import { documentRateLimit } from "@/lib/rate-limiter"
import { z } from "zod"
import { withErrorBoundary, createAppError } from "@/lib/api-error"
import { logAuditEvent, getClientIp, getClientUserAgent } from "@/lib/audit"

const shareSchema = z.object({
  expires_in_days: z.number().int().min(1).max(365).optional().default(7),
  max_access: z.number().int().min(1).optional(),
  permissions: z.array(z.enum(["view", "edit"])).optional().default(["view"]),
})

// POST /api/documents/[id]/share - Create a share link for a document
export const POST = withErrorBoundary(async (request: Request, { params }: { params: { id: string } }) => {
  const rateLimitError = await documentRateLimit(request)
  if (rateLimitError) return rateLimitError

  await validateCSRF(request)

  const supabase = await getPooledRouteClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  const documentId = params.id

  // Verify document access
  const { data: doc, error: docError } = await supabase
    .from("documents")
    .select("id, user_id, title")
    .eq("id", documentId)
    .single()

  if (docError || !doc) {
    throw createAppError("Document not found", 404, "NOT_FOUND")
  }

  if (doc.user_id !== user.id) {
    throw createAppError("Forbidden", 403, "FORBIDDEN")
  }

  const { expires_in_days, max_access, permissions } = shareSchema.parse(await request.json())

  const token = crypto.randomUUID()
  const expiresAt = new Date(Date.now() + expires_in_days * 24 * 60 * 60 * 1000).toISOString()

  const { data: share, error } = await supabase
    .from("document_shares")
    .insert({
      document_id: documentId,
      shared_with: user.id,
      token,
      permission: permissions[0],
      expires_at: expiresAt,
    })
    .select()
    .single()

  if (error) {
    throw createAppError(error.message, 500, "DATABASE_ERROR")
  }

  const shareUrl = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/shared/${token}`

  await logAuditEvent({
    userId: user.id,
    action: "document.share.create",
    entityType: "document_shares",
    entityId: share.id,
    newValues: { document_id: documentId, token, expires_at: expiresAt, permissions },
    severity: "medium",
    ipAddress: getClientIp(request),
    userAgent: getClientUserAgent(request),
  })

  return NextResponse.json({
    share,
    shareUrl,
    expiresAt,
    maxAccess: max_access ?? null,
    permissions,
  }, { status: 201 })
})
