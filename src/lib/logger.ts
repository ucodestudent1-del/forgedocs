import winston from "winston"

const logDir = process.env.LOG_DIR || "logs"

// True in full Node.js (server/pages/api routes). False in Next.js Edge Runtime (middleware).
const isNodeRuntime =
  typeof window === "undefined" &&
  typeof process !== "undefined" &&
  typeof process.nextTick === "function" &&
  process.env.NEXT_RUNTIME !== "edge"

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length ? JSON.stringify(meta) : ""
    return `${timestamp} [${level.toUpperCase()}]: ${message} ${metaStr}`
  })
)

const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : ""
    return `${timestamp} [${level}]: ${message} ${metaStr}`
  })
)

function buildTransports(): winston.transport[] {
  const transports: winston.transport[] = [
    new winston.transports.Console({
      format: consoleFormat,
      level: process.env.NODE_ENV === "production" ? "warn" : "debug",
    }),
  ]

  // Add file transports only if log directory is writable
  try {
    const fs = require("fs")
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true })
    }
    transports.push(
      new winston.transports.File({
        filename: `${logDir}/error.log`,
        level: "error",
        maxsize: 5 * 1024 * 1024,
        maxFiles: 5,
      }),
      new winston.transports.File({
        filename: `${logDir}/combined.log`,
        maxsize: 5 * 1024 * 1024,
        maxFiles: 5,
      })
    )
  } catch {
    // File logging unavailable — console only
  }

  // Optional remote log transport (e.g., Datadog, Logtail, CloudWatch via HTTP)
  if (process.env.LOG_ENDPOINT) {
    const url = new URL(process.env.LOG_ENDPOINT)
    transports.push(
      new (winston.transports.Http as any)({
        host: url.host,
        path: url.pathname,
        protocol: url.protocol,
        ssl: url.protocol === "https:",
        format: winston.format.json(),
        level: process.env.LOG_LEVEL || "info",
      })
    )
  }

  // Alert transport: POST critical errors to alert webhook (PagerDuty/Slack/Opsgenie)
  if (process.env.ALERT_WEBHOOK_URL) {
    const url = new URL(process.env.ALERT_WEBHOOK_URL)
    transports.push(
      new (winston.transports.Http as any)({
        host: url.host,
        path: url.pathname,
        protocol: url.protocol,
        ssl: url.protocol === "https:",
        format: winston.format.combine(
          winston.format.json(),
          winston.format.printf(({ level, ...rest }) => JSON.stringify({ level, ...rest }))
        ),
        level: "error",
      })
    )
  }

  return transports
}

let loggerInstance: winston.Logger | null = null

function getLogger(): winston.Logger {
  if (!loggerInstance) {
    if (isNodeRuntime) {
      loggerInstance = winston.createLogger({
        level: process.env.LOG_LEVEL || "info",
        format: logFormat,
        defaultMeta: { service: "forgedocs" },
        transports: buildTransports(),
      })
    } else {
      // Edge Runtime: minimal console-based logger (winston's process.nextTick is unsupported here)
      loggerInstance = edgeConsoleLogger() as unknown as winston.Logger
    }
  }
  return loggerInstance
}

interface EdgeLogger {
  error: (msg: string, meta?: Record<string, unknown>) => void
  warn: (msg: string, meta?: Record<string, unknown>) => void
  info: (msg: string, meta?: Record<string, unknown>) => void
  debug: (msg: string, meta?: Record<string, unknown>) => void
  child: (bindings: Record<string, unknown>) => EdgeLogger
  [key: string]: unknown
}

function edgeConsoleLogger(): EdgeLogger {
  const levelMap: Record<string, "error" | "warn" | "info" | "debug"> = {
    error: "error",
    warn: "warn",
    info: "info",
    debug: "debug",
  }

  function log(level: string, msg: string, meta?: Record<string, unknown>): void {
    const consoleLevel = levelMap[level] ?? "info"
    const metaStr = meta && Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : ""
    console[consoleLevel](`${new Date().toISOString()} [${level.toUpperCase()}]: ${msg}${metaStr}`)
  }

  return {
    error: (msg, meta) => log("error", msg, meta),
    warn: (msg, meta) => log("warn", msg, meta),
    info: (msg, meta) => log("info", msg, meta),
    debug: (msg, meta) => log("debug", msg, meta),
    child: (bindings) => {
      const base = JSON.stringify(bindings ?? {})
      return {
        error: (msg, meta) => log("error", msg, meta ? { ...JSON.parse(base), ...meta } : JSON.parse(base)),
        warn: (msg, meta) => log("warn", msg, meta ? { ...JSON.parse(base), ...meta } : JSON.parse(base)),
        info: (msg, meta) => log("info", msg, meta ? { ...JSON.parse(base), ...meta } : JSON.parse(base)),
        debug: (msg, meta) => log("debug", msg, meta ? { ...JSON.parse(base), ...meta } : JSON.parse(base)),
        child: () => edgeConsoleLogger(),
      }
    },
  }
}

// Create a child logger with request context
export function createRequestLogger(requestId: string, userId?: string) {
  return getLogger().child({ requestId, userId })
}

const SENSITIVE_FIELDS = new Set([
  "password", "token", "secret", "key", "api_key", "authorization",
  "cookie", "session", "email", "card", "ssn", "access_token",
  "refresh_token", "private_key", "encryption_key",
])

function sanitizeValue(key: string, value: unknown): unknown {
  const k = key.toLowerCase()
  if (SENSITIVE_FIELDS.has(k)) return "[REDACTED]"
  if (value && typeof value === "object") {
    return sanitizeObject(value as Record<string, unknown>)
  }
  return value
}

export function sanitizeObject(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(obj)) {
    result[key] = sanitizeValue(key, value)
  }
  return result
}

export function logError(logger: winston.Logger, error: Error, context?: Record<string, unknown>) {
  logger.error(error.message, {
    stack: error.stack,
    name: error.name,
    ...(context ? sanitizeObject(context) : {}),
  })
}

export function logRequest(
  logger: winston.Logger,
  method: string,
  url: string,
  statusCode: number,
  duration: number,
  userId?: string
) {
  logger.info("HTTP Request", {
    method,
    url,
    statusCode,
    duration: `${duration}ms`,
    userId,
  })
}

export function logAuditEvent(
  logger: winston.Logger,
  event: string,
  userId: string,
  details: Record<string, unknown>,
  severity: "low" | "medium" | "high" | "critical" = "low"
) {
  logger.warn(`AUDIT: ${event}`, {
    event,
    userId,
    severity,
    details,
    timestamp: new Date().toISOString(),
  })
}

const logger = new Proxy({} as winston.Logger, {
  get(_, prop) {
    return (getLogger() as any)[prop]
  },
})

export default logger
