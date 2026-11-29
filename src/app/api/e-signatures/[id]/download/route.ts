import { getPooledRouteClient } from "@/lib/supabase"
import { NextResponse } from "next/server"
import { documentRateLimit } from "@/lib/rate-limiter"
import { withErrorBoundary, createAppError } from "@/lib/api-error"

// GET /api/e-signatures/[id]/download - Download the signed document
export const GET = withErrorBoundary(async (request: Request, { params }: { params: { id: string } }) => {
  const rateLimitError = await documentRateLimit(request)
  if (rateLimitError) return rateLimitError

  const supabase = await getPooledRouteClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  const signatureRequestId = params.id

  // Verify ownership
  const { data: sigRequest, error: fetchError } = await supabase
    .from("signature_requests")
    .select("id, user_id, document_path, document_name, status")
    .eq("id", signatureRequestId)
    .single()

  if (fetchError || !sigRequest) {
    throw createAppError("Signature request not found", 404, "NOT_FOUND")
  }

  if (sigRequest.user_id !== user.id) {
    throw createAppError("Forbidden", 403, "FORBIDDEN")
  }

  if (!sigRequest.document_path) {
    throw createAppError("No document available for download", 404, "NOT_FOUND")
  }

  // Generate a signed URL for the document
  const { data: urlData, error } = await supabase.storage
    .from("documents")
    .createSignedUrl(sigRequest.document_path, 3600)

  if (error || !urlData?.signedUrl) {
    throw createAppError("Failed to generate download URL", 500, "STORAGE_ERROR")
  }

  return NextResponse.json({
    downloadUrl: urlData.signedUrl,
    documentName: sigRequest.document_name,
    status: sigRequest.status,
  })
})
