import { getPooledRouteClient } from "@/lib/supabase"
import { NextResponse } from "next/server"
import { documentRateLimit } from "@/lib/rate-limiter"
import { withErrorBoundary, createAppError } from "@/lib/api-error"

// GET /api/shared/[token] - Public read access to a shared document via token
export const GET = withErrorBoundary(async (request: Request, { params }: { params: { token: string } }) => {
  const rateLimitError = await documentRateLimit(request)
  if (rateLimitError) return rateLimitError

  const supabase = await getPooledRouteClient()
  const token = params.token

  const { data: share, error } = await supabase
    .from("document_shares")
    .select(`
      id, document_id, token, permission, expires_at, access_count, max_access,
      documents (id, title, content, format, file_size, user_id)
    `)
    .eq("token", token)
    .single()

  if (error || !share) {
    throw createAppError("Invalid or expired share link", 404, "NOT_FOUND")
  }

  // Check expiration
  if (share.expires_at && new Date(share.expires_at) < new Date()) {
    throw createAppError("Share link has expired", 410, "EXPIRED")
  }

  // Check max access count
  if (share.max_access !== null && share.max_access !== undefined && (share.access_count ?? 0) >= share.max_access) {
    throw createAppError("Share link access limit reached", 403, "FORBIDDEN")
  }

  // Increment access count (non-blocking best effort)
  void supabase
    .from("document_shares")
    .update({ access_count: (share.access_count ?? 0) + 1 })
    .eq("id", share.id)

  const doc = share.documents

  return NextResponse.json({
    document: {
      id: doc.id,
      title: doc.title,
      content: doc.content,
      format: doc.format,
      file_size: doc.file_size,
      owner_id: doc.user_id,
    },
    permission: share.permission,
    shareId: share.id,
  })
})
