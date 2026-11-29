import { NextResponse } from "next/server"
import { getPooledRouteClient } from "@/lib/supabase"
import { documentRateLimit } from "@/lib/rate-limiter"
import { validateCSRF } from "@/lib/csrf"
import { withErrorBoundary, createAppError } from "@/lib/api-error"
import { parsePagination } from "@/lib/pagination"
import { z } from "zod"

export const dynamic = "force-dynamic"

// GET /api/documents/[id]/versions - List version history for a document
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
    .select("id, user_id, account_id")
    .eq("id", documentId)
    .single()

  if (docError || !doc) {
    throw createAppError("Document not found", 404, "NOT_FOUND")
  }

  if (doc.user_id !== user.id && doc.account_id) {
    const { data: member } = await supabase
      .from("account_members")
      .select("id")
      .eq("account_id", doc.account_id)
      .eq("user_id", user.id)
      .single()
    if (!member) {
      throw createAppError("Forbidden", 403, "FORBIDDEN")
    }
  }

  const url = new URL(request.url)
  const { page, limit, offset } = parsePagination(url.searchParams)

  const { data, error, count } = await supabase
    .from("document_versions")
    .select("id, version, title, format, file_size, changed_by, created_at")
    .eq("document_id", documentId)
    .order("version", { ascending: false })
    .range(offset, offset + limit - 1)

  if (error) {
    throw createAppError(error.message, 500, "DATABASE_ERROR")
  }

  return NextResponse.json({
    versions: data || [],
    count: count ?? 0,
    page,
    limit,
  })
})

// POST /api/documents/[id]/versions/[version]/restore - Restore a document to a previous version
const restoreSchema = z.object({
  expected_version: z.number().int().positive().optional(),
})

export const POST = withErrorBoundary(async (request: Request, { params }: { params: { id: string; version: string } }) => {
  const rateLimitError = await documentRateLimit(request)
  if (rateLimitError) return rateLimitError

  const supabase = await getPooledRouteClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  const documentId = params.id
  const targetVersion = parseInt(params.version, 10)

  if (!targetVersion || targetVersion < 1) {
    throw createAppError("Invalid version", 400, "INVALID_VERSION")
  }

  // Verify document access
  const { data: doc, error: docError } = await supabase
    .from("documents")
    .select("id, user_id, account_id, version")
    .eq("id", documentId)
    .single()

  if (docError || !doc) {
    throw createAppError("Document not found", 404, "NOT_FOUND")
  }

  if (doc.user_id !== user.id && doc.account_id) {
    const { data: member } = await supabase
      .from("account_members")
      .select("id")
      .eq("account_id", doc.account_id)
      .eq("user_id", user.id)
      .single()
    if (!member) {
      throw createAppError("Forbidden", 403, "FORBIDDEN")
    }
  }

  // Get the target version content
  const { data: version, error: verError } = await supabase
    .from("document_versions")
    .select("content, title, format, file_size, encryption_key_wrapped, encryption_iv, encryption_algorithm")
    .eq("document_id", documentId)
    .eq("version", targetVersion)
    .single()

  if (verError || !version) {
    throw createAppError("Version not found", 404, "NOT_FOUND")
  }

  const body = await request.json()
  const { expected_version } = restoreSchema.parse(body)

  // Restore using the versioning function
  const { data: result, error: rpcError } = await (supabase as any)
    .rpc("update_document_with_version", {
      p_document_id: documentId,
      p_user_id: user.id,
      p_content: version.content,
      p_expected_version: expected_version ?? doc.version,
      p_encrypted: !!version.encryption_key_wrapped,
      p_encryption_key_wrapped: version.encryption_key_wrapped,
      p_encryption_iv: version.encryption_iv,
      p_encryption_algorithm: version.encryption_algorithm || "AES-256-GCM",
    })

  if (rpcError) {
    throw createAppError(rpcError.message, 500, "DATABASE_ERROR")
  }

  if (!result || !Array.isArray(result) || result.length === 0) {
    throw createAppError("Document version mismatch — document was modified by another user", 409, "CONFLICT")
  }

  return NextResponse.json({
    document: result[0],
    restored_from_version: targetVersion,
  })
})
