import { NextResponse } from "next/server"
import { getPooledRouteClient } from "@/lib/supabase"
import { documentRateLimit } from "@/lib/rate-limiter"
import { withErrorBoundary, createAppError } from "@/lib/api-error"

/**
 * WebSocket endpoint for real-time document collaboration.
 *
 * The actual WebSocket server is attached to the raw HTTP server in server.js
 * (see collab websocket setup). This route handler exists to document the
 * `/api/collab/[docId]` endpoint and to authenticate/authorize document access
 * for clients before they open a WebSocket connection.
 *
 * Clients should open a WebSocket to `wss://<host>/api/collab/[docId]`.
 */
export const GET = withErrorBoundary(async (request: Request) => {
  const rateLimitError = await documentRateLimit(request)
  if (rateLimitError) return rateLimitError

  const supabase = await getPooledRouteClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  const url = new URL(request.url)
  const docId = url.pathname.split("/").pop()

  if (!docId) {
    throw createAppError("Document ID is required", 400, "MISSING_DOCUMENT_ID")
  }

  // Verify document access before allowing a WebSocket connection
  const { data: doc, error } = await supabase
    .from("documents")
    .select("id")
    .eq("id", docId)
    .single()

  if (error || !doc) {
    throw createAppError("Document not found", 404, "NOT_FOUND")
  }

  return NextResponse.json({ ok: true, documentId: docId })
})
