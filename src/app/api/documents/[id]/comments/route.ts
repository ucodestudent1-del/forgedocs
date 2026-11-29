import { getPooledRouteClient } from "@/lib/supabase"
import { NextResponse } from "next/server"
import { validateCSRF } from "@/lib/csrf"
import { documentRateLimit } from "@/lib/rate-limiter"
import { z } from "zod"
import { withErrorBoundary, createAppError } from "@/lib/api-error"
import { parsePagination } from "@/lib/pagination"
import { logAuditEvent, getClientIp, getClientUserAgent } from "@/lib/audit"

const commentSchema = z.object({
  content: z.string().min(1).max(10000),
  position: z.record(z.string(), z.unknown()).optional().default({}),
  parent_id: z.string().uuid().optional(),
})

// GET /api/documents/[id]/comments - List comments for a document
export const GET = withErrorBoundary(async (request: Request, { params }: { params: { id: string } }) => {
  const rateLimitError = await documentRateLimit(request)
  if (rateLimitError) return rateLimitError

  const supabase = await getPooledRouteClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  const documentId = params.id

  // Verify document access
  const { data: doc, error: docError } = await supabase
    .from("documents")
    .select("id, user_id")
    .eq("id", documentId)
    .single()

  if (docError || !doc) {
    throw createAppError("Document not found", 404, "NOT_FOUND")
  }

  if (doc.user_id !== user.id) {
    throw createAppError("Forbidden", 403, "FORBIDDEN")
  }

  const url = new URL(request.url)
  const { page, limit, offset } = parsePagination(url.searchParams)

  const { data, error, count } = await supabase
    .from("document_comments")
    .select(`
      id, document_id, author_id, content, position, parent_id, resolved, created_at, updated_at,
      profiles (id, full_name, avatar_url, email)
    `, { count: "exact" })
    .eq("document_id", documentId)
    .order("created_at", { ascending: true })
    .range(offset, offset + limit - 1)

  if (error) {
    throw createAppError(error.message, 500, "DATABASE_ERROR")
  }

  return NextResponse.json({
    comments: data || [],
    count: count ?? 0,
    page,
    limit,
  })
})

// POST /api/documents/[id]/comments - Create a comment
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
    .select("id, user_id")
    .eq("id", documentId)
    .single()

  if (docError || !doc) {
    throw createAppError("Document not found", 404, "NOT_FOUND")
  }

  if (doc.user_id !== user.id) {
    throw createAppError("Forbidden", 403, "FORBIDDEN")
  }

  const body = await request.json()
  const { content, position, parent_id } = commentSchema.parse(body)

  // If replying, verify parent comment exists on this document
  if (parent_id) {
    const { data: parent, error: parentError } = await supabase
      .from("document_comments")
      .select("id")
      .eq("id", parent_id)
      .eq("document_id", documentId)
      .single()
    if (parentError || !parent) {
      throw createAppError("Parent comment not found", 404, "NOT_FOUND")
    }
  }

  const { data: comment, error } = await supabase
    .from("document_comments")
    .insert({
      document_id: documentId,
      author_id: user.id,
      content,
      position,
      parent_id: parent_id ?? null,
      resolved: false,
    })
    .select(`
      id, document_id, author_id, content, position, parent_id, resolved, created_at, updated_at,
      profiles (id, full_name, avatar_url, email)
    `)
    .single()

  if (error) {
    throw createAppError(error.message, 500, "DATABASE_ERROR")
  }

  // Audit log comment creation
  await logAuditEvent({
    userId: user.id,
    action: "document.comment.create",
    entityType: "document_comments",
    entityId: comment.id,
    newValues: { document_id: documentId, parent_id },
    severity: "low",
    ipAddress: getClientIp(request),
    userAgent: getClientUserAgent(request),
  })

  return NextResponse.json({ comment }, { status: 201 })
})
