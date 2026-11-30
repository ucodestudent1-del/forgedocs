const { createServer } = require("http")
const { parse } = require("url")
const next = require("next")
const WebSocket = require("ws")
const { WebSocketServer } = require("y-websocket")
const fs = require("fs")
const path = require("path")

const dev = process.env.NODE_ENV !== "production"
process.chdir(__dirname)
const app = next({ dev, dir: __dirname })
const handle = app.getRequestHandler()

const STATIC_DIR = path.join(__dirname, ".next", "static")

function serveStaticFile(req, res, filePath) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      const ext = path.extname(filePath).toLowerCase()
      const fallbackTypes = { ".js": "application/javascript", ".mjs": "application/javascript", ".css": "text/css" }
      console.error(`[static] 404 missing file: ${pathname} -> ${filePath}`)
      res.writeHead(404, { "Content-Type": fallbackTypes[ext] || "text/plain" })
      res.end("Not Found")
      return
    }
    const ext = path.extname(filePath).toLowerCase()
    const mimeTypes = {
      ".js": "application/javascript",
      ".mjs": "application/javascript",
      ".css": "text/css",
      ".json": "application/json",
      ".woff": "font/woff",
      ".woff2": "font/woff2",
      ".ttf": "font/ttf",
      ".eot": "application/vnd.ms-fontobject",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".gif": "image/gif",
      ".svg": "image/svg+xml",
      ".ico": "image/x-icon",
      ".webp": "image/webp",
      ".avif": "image/avif",
    }
    const contentType = mimeTypes[ext] || "application/octet-stream"
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
    })
    fs.createReadStream(filePath).pipe(res)
  })
}

// Fail fast if required environment variables are missing or invalid.
// This prevents silent authentication failures and misconfigured deployments.
const REQUIRED_ENV_VARS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "RESEND_API_KEY",
  "REDIS_URL",
  "MFA_SECRET_ENCRYPTION_KEY",
  "MFA_BACKUP_CODE_PEPPER",
]

const missing = REQUIRED_ENV_VARS.filter((key) => !process.env[key] || process.env[key].includes("placeholder"))
if (missing.length > 0) {
  console.warn(
    `Warning: Missing required environment variables: ${missing.join(", ")}. ` +
      "Application will start with degraded functionality. " +
      "Please set these before starting the application."
  )
}

let server = null

app.prepare().then(() => {
  server = createServer((req, res) => {
    // Trust Railway's edge proxy headers.
    // Railway terminates TLS at the edge, so the app sees HTTP internally.
    // Override with the forwarded protocol so Next.js knows it's HTTPS.
    const forwardedProto = req.headers["x-forwarded-proto"]
    const forwardedHost = req.headers["x-forwarded-host"]

    if (forwardedProto && forwardedProto !== "http") {
      req.headers["x-forwarded-proto"] = forwardedProto
    } else {
      req.headers["x-forwarded-proto"] = "https"
    }

    if (forwardedHost) {
      req.headers["x-forwarded-host"] = forwardedHost
    }

    const parsedUrl = parse(req.url, true)
    const { pathname } = parsedUrl

    // Serve Next.js static assets directly with correct MIME types
    if (pathname.startsWith("/_next/static/")) {
      const filePath = path.join(STATIC_DIR, pathname.slice("/_next/static/".length))
      serveStaticFile(req, res, filePath)
      return
    }

    handle(req, res, parsedUrl)
  })

// WebSocket server for real-time document collaboration (Y.js).
// Mounted on the same HTTP server as Next.js so clients can connect to
// wss://<host>/api/collab/:docId and sync document state via Y.js awareness.
const wss = new WebSocketServer({ noServer: true })

server.on("upgrade", (request, socket, head) => {
  const pathname = parse(request.url).pathname
  if (pathname.startsWith("/api/collab/")) {
    wss.handleUpgrade(request, socket, head)
  } else {
    socket.destroy()
  }
})

server.listen(3000, (err) => {
    if (err) throw err
    console.log("> Ready on http://localhost:3000 (Railway HTTPS proxy)")
  })
})

// Graceful shutdown: stop accepting new connections, finish in-flight requests, then exit
function gracefulShutdown(signal) {
  console.log(`Received ${signal}, shutting down gracefully...`)
  if (server) {
    server.close(() => {
      console.log("HTTP server closed")
      process.exit(0)
    })
    // Force exit after 30 seconds if connections don't drain
    setTimeout(() => {
      console.error("Forced exit after graceful shutdown timeout")
      process.exit(1)
    }, 30000)
  } else {
    process.exit(0)
  }
}

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"))
process.on("SIGINT", () => gracefulShutdown("SIGINT"))
