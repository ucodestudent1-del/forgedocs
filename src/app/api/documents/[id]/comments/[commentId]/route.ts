import { getPooledRouteClient } from "@/lib/supabase"
import { NextResponse } from "next/server"
import { validateCSRF } from "@/lib/csrf"
import { documentRateLimit } from "@/lib/rate-limiter"
import { z } from "zod"
import { withErrorBoundary, createAppError } from "@/lib/api-error"
import { logAuditEvent, getClientIp, getClientUserAgent } from "@/lib/audit"

const patchCommentSchema = z.object({
  content: z.string().min(1).max(10000).optional(),
  resolved: z.boolean().optional(),
})

// PATCH /api/documents/[id]/comments/[commentId] - Update or resolve a comment
export const PATCH = withErrorBoundary(async (request: Request, { params }: { params: { id: string; commentId: string } }) => {
  const rateLimitError = await documentRateLimit(request)
  if (rateLimitError) return rateLimitError

  await validateCSRF(request)

  const supabase = await getPooledRouteClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  const { id: documentId, commentId } = params

  const body = await request.json()
  const { content, resolved } = patchCommentSchema.parse(body)

  // Verify comment ownership
  const { data: comment, error: fetchError } = await supabase
    .from("document_comments")
    .select("id, author_id, document_id")
    .eq("id", commentId)
    .eq("document_id", documentId)
    .single()

  if (fetchError || !comment) {
    throw createAppError("Comment not found", 404, "NOT_FOUND")
  }

  if (comment.author_id !== user.id) {
    throw createAppError("Forbidden", 403, "FORBIDDEN")
  }

  const updateData: Record<string, unknown> = {}
  if (content !== undefined) updateData.content = content
  if (resolved !== undefined) updateData.resolved = resolved
  updateData.updated_at = new Date().toISOString()

  const { data: updated, error } = await supabase
    .from("document_comments")
    .update(updateData)
    .eq("id", commentId)
    .select(`
      id, document_id, author_id, content, position, parent_id, resolved, created_at, updated_at,
      profiles (id, full_name, avatar_url, email)
    `)
    .single()

  if (error) {
    throw createAppError(error.message, 500, "DATABASE_ERROR")
  }

  await logAuditEvent({
    userId: user.id,
    action: "document.comment.update",
    entityType: "document_comments",
    entityId: commentId,
    newValues: updateData,
    severity: "low",
    ipAddress: getClientIp(request),
    userAgent: getClientUserAgent(request),
  })

  return NextResponse.json({ comment: updated })
})

// DELETE /api/documents/[id]/comments/[commentId] - Delete a comment
export const DELETE = withErrorBoundary(async (_request: Request, { params }: { params: { id: string; commentId: string } }) => {
  const supabase = await getPooledRouteClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  const { id: documentId, commentId } = params

  const { data: comment, error: fetchError } = await supabase
    .from("document_comments")
    .select("id, author_id, document_id")
    .eq("id", commentId)
    .eq("document_id", documentId)
    .single()

  if (fetchError || !comment) {
    throw createAppError("Comment not found", 404, "NOT_FOUND")
  }

  if (comment.author_id !== user.id) {
    throw createAppError("Forbidden", 403, "FORBIDDEN")
  }

  const { error } = await supabase.from("document_comments").delete().eq("id", commentId)

  if (error) {
    throw createAppError(error.message, 500, "DATABASE_ERROR")
  }

  await logAuditEvent({
    userId: user.id,
    action: "document.comment.delete",
    entityType: "document_comments",
    entityId: commentId,
    severity: "low",
    ipAddress: getClientIp(_request),
    userAgent: getClientUserAgent(_request),
  })

  return NextResponse.json({ success: true })
})
