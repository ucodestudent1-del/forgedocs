import { createRouteAuthClient } from "@/lib/supabase"
import { NextResponse } from "next/server"
import { validateCSRF } from "@/lib/csrf"
import { documentRateLimit } from "@/lib/rate-limiter"
import { parsePagination } from "@/lib/pagination"
import { ConversionService } from "@/lib/services/conversion-service"
import { conversionJobSchema, type ConversionType } from "@/lib/conversion"
import { withErrorBoundary, createAppError } from "@/lib/api-error"
import { extractIdempotencyKey, checkIdempotencyKey, storeIdempotencyResult } from "@/lib/idempotency"
import { Queue } from "bullmq"

export const maxDuration = 300

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379"

const conversionQueue = new Queue("document-conversion", {
  connection: {
    url: REDIS_URL,
  },
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 2000 },
    removeOnComplete: { count: 1000, age: 24 * 60 * 60 * 1000 },
    removeOnFail: { count: 500, age: 7 * 24 * 60 * 60 * 1000 },
  },
})

export const GET = withErrorBoundary(async (req: Request): Promise<NextResponse> => {
  const rateLimitError = await documentRateLimit(req)
  if (rateLimitError) return rateLimitError

  const supabase = await createRouteAuthClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  const service = new ConversionService(supabase)
  const url = new URL(req.url)
  const { searchParams } = url
  const formats = searchParams.get("formats")
  const type = searchParams.get("type") as ConversionType | null
  const category = searchParams.get("category")

  if (formats === "true") {
    const pairs = service.getAllConversionPairs()
    if (type) {
      return NextResponse.json({
        formats: service.getAllFormats(),
        pairs: pairs.filter((p) => {
          const sf = service.getFormat(p.source)
          const tf = service.getFormat(p.target)
          return sf?.category === type && tf?.category === type
        }),
      })
    }
    return NextResponse.json({ formats: service.getAllFormats(), pairs })
  }

  if (category) {
    const pairs = service.getUnitPairs(category)
    return NextResponse.json({ category, pairs })
  }

  if (searchParams.get("unit-categories") === "true") {
    return NextResponse.json({ categories: service.getUnitCategories() })
  }

  const { page, limit, offset } = parsePagination(searchParams)

  const { data: jobs, error, count } = await supabase
    .from("conversion_jobs")
    .select("*, source_document:documents(title)", { count: "exact" })
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1)

  if (error) {
    throw createAppError(error.message, 500, "DATABASE_ERROR")
  }

  return NextResponse.json({
    jobs: jobs || [],
    count: count ?? 0,
    page,
    limit,
  })
})

export const POST = withErrorBoundary(async (req: Request): Promise<NextResponse> => {
  const rateLimitError = await documentRateLimit(req)
  if (rateLimitError) return rateLimitError

  await validateCSRF(req)

  const supabase = await createRouteAuthClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw createAppError("Unauthorized", 401, "UNAUTHORIZED")
  }

  // Idempotency key support
  const idempotencyKey = extractIdempotencyKey(req)
  if (idempotencyKey) {
    const existing = await checkIdempotencyKey(idempotencyKey, user.id)
    if (existing?.response) {
      return existing.response
    }
  }

  const service = new ConversionService(supabase)
  const body = await req.json()
  const parsed = conversionJobSchema.safeParse(body)

  if (!parsed.success) {
    throw createAppError(JSON.stringify(parsed.error.flatten().fieldErrors), 400, "VALIDATION_ERROR")
  }

  const { type, source_format, target_format, source_url, value, options } = parsed.data

  // Handle unit conversion (synchronous, no job needed)
  if (type === "unit") {
    if (!value) {
      throw createAppError("Value is required for unit conversion", 400, "MISSING_VALUE")
    }
    const numValue = parseFloat(value)
    if (isNaN(numValue) || !isFinite(numValue)) {
      throw createAppError("Invalid numeric value", 400, "INVALID_NUMBER")
    }
    // Determine category from format IDs
    const sourceFmtObj = service.getFormat(source_format)
    const category = sourceFmtObj?.category
    if (!category || category !== "unit") {
      throw createAppError("Source format must be a unit type", 400, "INVALID_FORMAT")
    }
    try {
      const result = await service.convertUnit(numValue, category, source_format, target_format)
      const response = NextResponse.json(result)
      if (idempotencyKey) {
        await storeIdempotencyResult(idempotencyKey, user.id, response)
      }
      return response
    } catch (err) {
      throw createAppError(err instanceof Error ? err.message : "Unit conversion failed", 400, "CONVERSION_FAILED")
    }
  }

  // Handle metadata transformation (synchronous)
  if (type === "metadata") {
    if (!value) {
      throw createAppError("Value (metadata JSON) is required for metadata conversion", 400, "MISSING_VALUE")
    }
    let data: Record<string, unknown>
    try {
      data = JSON.parse(value)
    } catch {
      throw createAppError("Invalid JSON metadata", 400, "INVALID_JSON")
    }
    try {
      const validMetaFormats: string[] = ["json", "xml", "yaml", "csv_meta"]
      if (!validMetaFormats.includes(source_format) || !validMetaFormats.includes(target_format)) {
        throw createAppError("Invalid metadata format", 400, "INVALID_FORMAT")
      }
      const result = await service.convertMetadata(
        source_format as "json" | "xml" | "yaml" | "csv_meta",
        target_format as "json" | "xml" | "yaml" | "csv_meta",
        data,
        options
      )
      const response = NextResponse.json(result)
      if (idempotencyKey) {
        await storeIdempotencyResult(idempotencyKey, user.id, response)
      }
      return response
    } catch (err) {
      throw createAppError(err instanceof Error ? err.message : "Metadata transformation failed", 400, "CONVERSION_FAILED")
    }
  }

  // Document conversion - validate source_url and ownership before enqueueing
  if (type === "document") {
    if (!source_url) {
      throw createAppError("source_url is required for document conversion", 400, "MISSING_SOURCE_URL")
    }

    // Prevent path traversal: reject any path containing ".." or absolute paths
    if (source_url.includes("..") || source_url.startsWith("/") || source_url.includes("://")) {
      throw createAppError("Invalid source_url path", 400, "INVALID_SOURCE_URL")
    }

    // Verify the source_url belongs to the current user's document namespace
    const expectedPrefix = `documents/${user.id}/`
    if (!source_url.startsWith(expectedPrefix)) {
      throw createAppError("Unauthorized source document", 403, "UNAUTHORIZED_SOURCE")
    }

    // Verify the document actually exists and is owned by the user
    const { data: sourceDoc, error: docError } = await supabase
      .from("documents")
      .select("id, user_id")
      .eq("storage_path", source_url)
      .single()

    if (docError || !sourceDoc || sourceDoc.user_id !== user.id) {
      throw createAppError("Source document not found or not owned by you", 404, "SOURCE_NOT_FOUND")
    }
  }

  // Document conversion - create a job
  const job = await service.createDocumentConversionJob({
    type,
    source_format,
    target_format,
    source_url,
    value,
    options,
    source_document_id: body.source_document_id,
  }, user.id)

  // Enqueue the job for the worker to process
  try {
    await conversionQueue.add("convert", {
      type,
      userId: user.id,
      sourceUrl: source_url,
      targetFormat: target_format,
      sourceFormat: source_format,
      jobId: job.id,
      options,
      value,
    })
  } catch (queueErr) {
    // If queueing fails, mark the job as failed so it's not stuck pending
    await (supabase
      .from("conversion_jobs") as any)
      .update({
        status: "failed",
        error_message: "Failed to enqueue conversion job",
        completed_at: new Date().toISOString(),
      })
      .eq("id", job.id)
    throw createAppError("Failed to queue conversion job", 503, "QUEUE_ERROR")
  }

  const response = NextResponse.json({ job }, { status: 201 })
  if (idempotencyKey) {
    await storeIdempotencyResult(idempotencyKey, user.id, response)
  }
  return response
})
