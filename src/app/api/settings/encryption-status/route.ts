import { NextResponse } from "next/server"
import { getPooledRouteClient } from "@/lib/supabase"
import { documentRateLimit } from "@/lib/rate-limiter"
import { withErrorBoundary, createAppError } from "@/lib/api-error"

export const dynamic = "force-dynamic"

export const GET = withErrorBoundary(async (request: Request) => {
  const rateLimitError = await documentRateLimit(request)
  if (rateLimitError) return rateLimitError

  const supabase = await getPooledRouteClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  const encryptionConfigured = !!process.env.DOCUMENT_ENCRYPTION_KEY

  // Count encrypted vs plaintext documents for the current user
  const { data: docs, error } = await supabase
    .from("documents")
    .select("id, encryption_key_wrapped, encryption_algorithm")
    .eq("user_id", user.id)

  if (error) {
    throw createAppError(error.message, 500, "DATABASE_ERROR")
  }

  const total = docs?.length ?? 0
  const encryptedCount = docs?.filter((d: { encryption_key_wrapped: string | null; encryption_algorithm: string | null }) => d.encryption_key_wrapped || d.encryption_algorithm).length ?? 0

  return NextResponse.json({
    encryptionConfigured,
    encryptionAtRest: encryptionConfigured,
    totalDocuments: total,
    encryptedDocuments: encryptedCount,
    pendingEncryption: encryptionConfigured ? Math.max(0, total - encryptedCount) : 0,
  })
})
