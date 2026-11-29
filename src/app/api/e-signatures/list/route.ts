import { NextResponse, NextRequest } from "next/server"
import { getPooledRouteClient } from "@/lib/supabase"
import { documentRateLimit } from "@/lib/rate-limiter"
import { validateCSRF } from "@/lib/csrf"
import { withErrorBoundary, createAppError } from "@/lib/api-error"
import { parsePagination } from "@/lib/pagination"

export const dynamic = "force-dynamic"

export const GET = withErrorBoundary(async (request: Request) => {
  const rateLimitError = await documentRateLimit(request)
  if (rateLimitError) return rateLimitError

  await validateCSRF(request)

  const supabase = await getPooledRouteClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  const url = new URL(request.url)
  const { page, limit, offset } = parsePagination(url.searchParams)
  const status = url.searchParams.get("status") || undefined
  const search = url.searchParams.get("search") || ""

  let query = supabase
    .from("signature_requests")
    .select(`
      *,
      signature_request_signers (
        id, name, email, status, signing_token, order
      )
    `, { count: "exact" })
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })

  if (status) {
    query = query.eq("status", status)
  }

  if (search) {
    query = query.ilike("document_name", `%${search}%`)
  }

  const { data, error, count } = await query.range(offset, offset + limit - 1)

  if (error) {
    throw createAppError(error.message, 500, "DATABASE_ERROR")
  }

  return NextResponse.json({
    signature_requests: data || [],
    count: count ?? 0,
    page,
    limit,
  })
})
