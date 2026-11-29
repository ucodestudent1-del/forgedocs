import { getPooledRouteClient } from "@/lib/supabase"
import { NextResponse } from "next/server"
import { validateCSRF } from "@/lib/csrf"
import { documentRateLimit } from "@/lib/rate-limiter"
import { z } from "zod"
import { withErrorBoundary, createAppError } from "@/lib/api-error"
import { parsePagination } from "@/lib/pagination"

// GET /api/accounts - List accounts (workspaces) the user belongs to
export const GET = withErrorBoundary(async (request: Request) => {
  const rateLimitError = await documentRateLimit(request)
  if (rateLimitError) return rateLimitError

  const supabase = await getPooledRouteClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  const { data, error } = await supabase
    .from("account_members")
    .select(`
      id, role, created_at,
      accounts (id, name, owner_id, created_at)
    `)
    .eq("user_id", user.id)

  if (error) {
    throw createAppError(error.message, 500, "DATABASE_ERROR")
  }

  const accounts = (data || []).map((m: any) => m.accounts).filter(Boolean)

  return NextResponse.json({ accounts })
})

// POST /api/accounts - Create a new workspace (account)
const createAccountSchema = z.object({
  name: z.string().min(1).max(100),
})

export const POST = withErrorBoundary(async (request: Request) => {
  const rateLimitError = await documentRateLimit(request)
  if (rateLimitError) return rateLimitError

  await validateCSRF(request)

  const supabase = await getPooledRouteClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  const { name } = createAccountSchema.parse(await request.json())

  const { data: account, error } = await supabase
    .from("accounts")
    .insert({
      name,
      owner_id: user.id,
    })
    .select()
    .single()

  if (error) {
    throw createAppError(error.message, 500, "DATABASE_ERROR")
  }

  // Add the creator as an owner member
  const { error: memberError } = await supabase
    .from("account_members")
    .insert({
      account_id: account.id,
      user_id: user.id,
      role: "owner",
    })

  if (memberError) {
    throw createAppError(memberError.message, 500, "DATABASE_ERROR")
  }

  return NextResponse.json({ account }, { status: 201 })
})
