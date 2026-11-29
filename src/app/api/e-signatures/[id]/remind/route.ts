import { getPooledRouteClient } from "@/lib/supabase"
import { NextResponse } from "next/server"
import { validateCSRF } from "@/lib/csrf"
import { documentRateLimit } from "@/lib/rate-limiter"
import { withErrorBoundary, createAppError } from "@/lib/api-error"
import { logAuditEvent, getClientIp, getClientUserAgent } from "@/lib/audit"

// POST /api/e-signatures/[id]/remind - Send a reminder to pending signers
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
    .select("id, user_id, status, document_name")
    .eq("id", signatureRequestId)
    .single()

  if (fetchError || !sigRequest) {
    throw createAppError("Signature request not found", 404, "NOT_FOUND")
  }

  if (sigRequest.user_id !== user.id) {
    throw createAppError("Forbidden", 403, "FORBIDDEN")
  }

  if (sigRequest.status !== "pending") {
    throw createAppError("Only pending signature requests can be reminded", 400, "BAD_REQUEST")
  }

  // Fetch pending signers to remind
  const { data: signers, error: signersError } = await supabase
    .from("signature_request_signers")
    .select("id, name, email, signing_token, status")
    .eq("signature_request_id", signatureRequestId)
    .eq("status", "pending")

  if (signersError) {
    throw createAppError(signersError.message, 500, "DATABASE_ERROR")
  }

  const resendApiKey = process.env.RESEND_API_KEY
  if (resendApiKey && signers?.length) {
    const Resend = (await import("resend")).Resend
    const resend = new Resend(resendApiKey)
    for (const signer of signers) {
      try {
        const signingLink = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/sign/${signer.signing_token}`
        await resend.emails.send({
          from: "ForgeDocs <signatures@forgedocs.com>",
          to: signer.email,
          subject: `Reminder: Signature Request - ${sigRequest.document_name}`,
          html: `
            <div style="font-family: system-ui, sans-serif; max-width: 600px; margin: 0 auto;">
              <h1 style="color: #1a1a1a;">Signature Reminder</h1>
              <p>Hi ${signer.name},</p>
              <p>This is a reminder to sign <strong>${sigRequest.document_name}</strong>.</p>
              <div style="text-align: center; margin: 32px 0;">
                <a href="${signingLink}" style="background: #3b82f6; color: white; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 600; display: inline-block;">
                  Review & Sign Document
                </a>
              </div>
            </div>
          `,
        })
      } catch {
        // Individual email failure is non-fatal
      }
    }
  }

  await logAuditEvent({
    userId: user.id,
    action: "signature.remind",
    entityType: "signature_requests",
    entityId: signatureRequestId,
    severity: "low",
    ipAddress: getClientIp(request),
    userAgent: getClientUserAgent(request),
  })

  return NextResponse.json({ success: true, reminded: signers?.length ?? 0 })
})
