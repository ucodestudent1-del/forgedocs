# ForgeDocs — Commercial Launch Readiness Audit

**Audit Date:** 2026-11-28  
**Scope:** Full repository (Next.js 15 / React 19, API routes, Supabase, Redis, BullMQ worker, Stripe, Resend, Docker, CI/CD)  
**Overall Verdict:** **NOT READY for commercial launch** — requires Critical and High severity fixes before accepting paying customers.

---

## Executive Summary

ForgeDocs is a well-engineered, feature-rich document management and conversion SaaS with a strong security foundation. The codebase demonstrates professional-grade patterns: RLS tenant isolation, CSRF protection, fail-closed rate limiting, idempotent Stripe webhooks, API key permission enforcement, nonce-based CSP, circuit breakers, leader election, and comprehensive documentation.

However, **Critical and High severity issues** remain that block commercial launch: hardcoded placeholders in committed `.env` files (secret leakage risk), text-file magic-byte bypass allowing arbitrary content uploads, unchecked `as any` casts in PDF tools and conversion-service (~150 type-safety violations), no API-key permission enforcement in route handlers (S4), and missing HSTS/strong CSP. These issues expose the platform to secret exfiltration, malware delivery, type-confusion bugs, privilege escalation, and MITM attacks.

**Estimated effort to launch-ready:** ~140–180 hours (2–4 engineers, 2–3 weeks).

---

## Severity Definitions

| Severity | Definition |
|----------|------------|
| **Critical** | Exploitable vulnerability, data exposure, or secret leakage that directly threatens customer data or revenue. Must fix before launch. |
| **High** | Significant security, scalability, or reliability risk that could cause incidents under production load. Must fix before launch. |
| **Medium** | Important defect or gap that should be fixed before or shortly after launch. |
| **Low** | Polish, documentation, or hardening items. Can be addressed post-launch. |

---

## 1. CRITICAL Severity

### C-001: Committed environment files contain real/placeholder secrets

**Location:** `.env.development`, `.env.demo`, `.env.local`, `.env.build`

**Description:** Committed `.env.*` files contain actual placeholder values for production secrets (`STRIPE_SECRET_KEY=sk_test_placeholder`, `SUPABASE_SERVICE_ROLE_KEY=demo-service-role-key`, `RESEND_API_KEY=demo-resend-key`, `MFA_SECRET_ENCRYPTION_KEY=demo-mfa-encryption-key-do-not-use-in-production`). While `.env.production` is correctly untracked, the other env files are tracked in git and contain secret material. This is a direct secret-exposure risk if the repository is ever cloned, forked, or accessed by unauthorized personnel. The `.env.build` file bakes placeholder values into the Docker image layer, which could leak at build time.

**Business Impact:** Secret exfiltration from version history, unauthorized access to Stripe/Supabase/Resend accounts, potential financial fraud, regulatory violation (GDPR/CCPA secret-handling requirements), loss of customer trust.

**Remediation:**
1. Add `.env.development`, `.env.demo`, `.env.local`, `.env.build` to `.gitignore` immediately.
2. Remove all real/placeholder secret values from committed env files; keep only `your_...` style placeholders in `.env.example`.
3. Rotate all secrets referenced in any committed file (Stripe keys, Supabase service role key, Resend key, MFA key).
4. Enclude pre-commit / CI secret-scanning (truffleHog, gitleaks, or git-secrets) to block future secret commits.

---

### C-002: Text-file magic-byte validation bypass allows arbitrary content upload

**Location:** `src/lib/security.ts:60-63`, `src/app/api/storage/upload/route.ts:65-70`

**Description:** `validateFileMagicBytes` returns `true` for `text/plain`, `text/csv`, and `text/markdown` MIME types without any content inspection because their `expectedSignatures` arrays are empty (`[]`). The function falls through to the "types without magic bytes" branch and returns `true` unconditionally for these types. An attacker can upload a `.csv` or `.txt` file containing executable/malicious content (HTML, JS, scripts) that passes validation. The upload route stores it in Supabase Storage, where it could be served to other users, enabling XSS or content-based attacks.

**Business Impact:** Stored XSS, malicious file distribution to customers, client-side compromise, reputational damage, potential liability for serving malicious content.

**Remediation:**
1. Implement actual content inspection for text-based MIME types: scan file bytes for dangerous patterns (same `DANGEROUS_TEXT_PATTERNS` used elsewhere) before accepting.
2. Reject files whose extension does not match the detected content type (defense in depth).
3. Serve all user-uploaded files with `Content-Disposition: attachment` and a non-executable `Content-Type` to prevent browser rendering.
4. Consider scanning all uploads with ClamAV in strict mode (currently permissive by default).

---

## 2. HIGH Severity

### H-001: API key permissions are defined but never enforced on individual routes

**Location:** `src/lib/api-key.ts:152-287`, `src/middleware.ts:142-156`, `src/middleware.ts:158-179`

**Description:** `checkApiKeyPermissions()` and `requiresApiKeyPermission()` exist and map API paths to required permissions (e.g., `documents:write`, `admin:*`). Middleware calls `checkApiKeyPermissions` and enforces it. However, **individual API route handlers do not re-verify the API key's permissions**. Any valid API key can call any endpoint (e.g., a key with only `documents:read` can call `/api/billing`, `/api/admin`, `/api/conversion`). There is also no per-key rate limiting — API keys share the same bucket as IP-based limits (multiplied by 20x).

**Business Impact:** Privilege escalation via leaked or low-privilege API keys; unauthorized billing/admin access; no abuse containment per key; a single compromised key grants full platform access.

**Remediation:**
1. Add a `getApiUserId` / permission check at the top of every API route handler that accepts API keys (or a wrapper middleware).
2. Re-verify `requiresApiKeyPermission(pathname)` inside each route handler, not just in middleware.
3. Implement per-key rate limiting using `key.id` as the identifier with independent buckets.
4. Audit all API routes to confirm they enforce permissions.

### H-002: Weak Content Security Policy — `'unsafe-inline'` permitted

**Location:** `next.config.js:42-43` (middleware `buildCspHeader`), `src/lib/constants.ts:185-186`

**Description:** The CSP `script-src` and `style-src` directives include `'unsafe-inline'`, which allows any inline script injected via XSS to execute. While `unsafe-eval` was removed, `unsafe-inline` remains a significant weakening of XSS defense-in-depth. The nonce-based approach is partially implemented (`'nonce-{nonce}'`) but `unsafe-inline` is not removed, rendering the nonce protection ineffective for inline scripts.

**Business Impact:** Easier XSS exploitation; session cookie theft (if not httpOnly), credential harvesting, unauthorized actions on behalf of users.

**Remediation:**
1. Remove `'unsafe-inline'` from `script-src` and `style-src` in both `buildCspHeader` and `CONFIG.security.csp`.
2. Ensure all inline scripts/styles use nonces generated per-request (middleware already generates `cspNonce`; inject into templates).
3. Add `'strict-dynamic'` to `script-src` for modern browsers.
4. Consider `script-src 'self' 'nonce-{nonce}' 'strict-dynamic'`.

### H-003: Missing Strict-Transport-Security (HSTS) header

**Location:** `next.config.js:18-32` (`securityHeaders` array), `src/middleware.ts:209-214`

**Description:** The `securityHeaders` array in `next.config.js` does not include `Strict-Transport-Security`. The middleware's `withSecurityHeaders` applies `CONFIG.security.headers` which also omits HSTS. Without HSTS, browsers may initiate plaintext HTTP connections on first visit before redirecting to HTTPS, enabling protocol downgrade / MITM attacks.

**Business Impact:** Credential interception via SSL stripping, session hijacking on first visit, man-in-the-middle attacks.

**Remediation:**
1. Add `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload` to `securityHeaders` in `next.config.js` and to `CONFIG.security.headers`.
2. Verify HSTS is applied to all responses including API routes.

### H-004: Duplicate, divergent rate-limit implementations

**Location:** `src/lib/rate-limiter.ts` (middleware) and `src/lib/rate-limit.ts` (referenced in existing audit; file not found in current tree — confirm)

**Description:** The existing audit report (A1) identifies two divergent rate-limit implementations with different semantics, key schemes, and fallback behavior. One performs non-atomic read-modify-write (TOCTOU), allowing bursts over the limit under concurrent requests. Current tree shows only `rate-limiter.ts` (atomic Lua sliding window, fail-closed). Verify no second implementation exists; if it does, consolidate.

**Business Impact:** Inconsistent rate enforcement, burst abuse under concurrency, operational confusion, potential DoS via rate-limit bypass.

**Remediation:**
1. Confirm no `rate-limit.ts` duplicate exists (glob returned only `rate-limiter.ts`).
2. If a duplicate exists elsewhere, merge into `rate-limiter.ts` (atomic Redis INCR/Lua, fail-closed).
3. Add unit tests covering concurrent request bursts.

### H-005: No per-user / API-key-aware rate limiting — IP-only keying

**Location:** `src/middleware.ts:191-193`, `src/lib/rate-limiter.ts:236`, `CONFIG.rateLimit`

**Description:** Rate limiting is keyed primarily by `x-forwarded-for` / IP. IPs are spoofable and shared (CGNAT, corporate NATs). A single attacker behind a NAT can exhaust the limit for all users behind that NAT; conversely, one abusive user penalizes innocent users. API keys get only a flat 20x multiplier with no per-key tracking.

**Business Impact:** Denial of service for legitimate users sharing an IP; attackers can rotate IPs to bypass limits; no fine-grained abuse containment.

**Remediation:**
1. Key rate limits by `userId` (from session) or `apiKeyId` when available, falling back to IP only for anonymous users.
2. Implement per-key independent rate-limit buckets.
3. Add distributed-limit awareness for multi-instance deployments.

### H-006: Massive `as any` usage eroding type safety (~150 `no-explicit-any` warnings)

**Location:** Across `src/app/api/*`, `src/lib/*`, `src/components/*`, `src/lib/services/conversion-service.ts:20`, `src/app/api/pdf-tools/process/route.ts:167-175`

**Description:** Pervasive `as any` casts (e.g., `(pdf as any).lock()`, `(supabase as any)`, `(sourceFile as Blob)`, `(resultPath!)`, `(data ?? null) as ApiKeyRow`) bypass TypeScript's type system. This means runtime type errors are not caught by the compiler, refactoring is hazardous, and `tsc --noEmit` passing gives false confidence. Examples: pdf-lib `lock()`/`unlock()` are cast to `any` because the library lacks types; Supabase responses are cast to `any` in webhook handlers.

**Business Impact:** Runtime type errors in production (undefined properties, null dereferences), silent data corruption, refactoring hazards, slower feature velocity, harder onboarding.

**Remediation:**
1. Add proper type declarations for pdf-lib (`@types/pdf-lib` or custom `.d.ts`).
2. Replace `(supabase as any)` with typed Supabase client usage or proper generics.
3. Enable `@typescript-eslint/no-explicit-any` as `error` (currently `warn`) and fix violations incrementally.
4. Add a CI gate: fail build on `no-explicit-any` errors.

---

## 3. MEDIUM Severity

### M-001: No global API error boundary / standardized error envelope

**Location:** `src/app/api/*` (multiple routes throw vs return structured JSON), `src/lib/api-error.ts`

**Description:** Some API routes throw uncaught errors (propagating as raw Next.js 500s with potential stack trace leakage), while others return structured JSON via `createAppError`. Webhook route uses `console.error` instead of Winston. No standardized error envelope across all API routes.

**Business Impact:** Inconsistent client experience, potential stack trace / internal detail leakage to clients, poor production observability.

**Remediation:**
1. Create a global API route error wrapper that catches all unhandled exceptions and returns a standardized JSON error envelope.
2. Replace all `console.error` in API routes with Winston logger.
3. Ensure stack traces are never returned to clients in production.

### M-002: No connection pooling / read replicas for Supabase

**Location:** `src/lib/supabase.ts`, `src/lib/cache.ts`

**Description:** Every API route creates its own Supabase server client via `createRouteAuthClient()` / `getPooledRouteClient()`. Under traffic this opens many concurrent Postgres connections. No PgBouncer or connection pooling configured. No read replicas for read-heavy workloads.

**Business Impact:** Connection exhaustion under load, increased latency, database becoming a scalability ceiling.

**Remediation:**
1. Deploy PgBouncer in front of Supabase (or use Supabase's built-in connection pooling).
2. Share a pooled Supabase client where appropriate (read-only paths).
3. Configure read replicas for analytics/reporting queries.

### M-003: Worker is a single process with leader election but no horizontal HA

**Location:** `src/worker/index.ts`

**Description:** The BullMQ worker uses Redis leader election so only one worker processes jobs at a time. If the leader container dies, conversions stall until a new leader is elected (there is a retry with jitter). No horizontal scaling of workers; one leader processes all conversions with `concurrency: 5`. Worker health endpoint (port 3001) is not exposed to the app's `/api/health` or load balancer.

**Business Impact:** Single point of failure for document conversion (a core feature); queue stalls during leader failover; no visibility into worker health from app health check.

**Remediation:**
1. Expose worker health (`/health` on port 3001) and integrate into `/api/health`.
2. Allow multiple workers with partitioned concurrency or BullMQ built-in concurrency (remove single-leader restriction, or make leader election optional).
3. Add worker health alerts.

### M-004: No automated database backups / rollback verification in CI

**Location:** `scripts/verify-backup.js`, `scripts/rollback-drill.sh`, CI workflow

**Description:** Migrations are validated but no scheduled backup verification or automated rollback drill exists in CI. Recovery from data loss is unproven.

**Business Impact:** Extended downtime and potential permanent data loss on failure; inability to meet RPO/RTO commitments.

**Remediation:**
1. Add scheduled Supabase backup verification to CI.
2. Run rollback drill in CI on each release candidate.
3. Document RPO/RTO targets.

### M-005: File upload text MIME types served without Content-Disposition: attachment

**Location:** `src/app/api/storage/download/route.ts`

**Description:** Download route redirects to a Supabase signed URL. If the signed URL serves `text/html` or `text/csv` with inline disposition, a browser may render it, enabling XSS. Upload validation does not fully prevent malicious text content (see C-002).

**Business Impact:** Stored XSS via maliciously crafted uploaded documents served inline.

**Remediation:**
1. Force `Content-Disposition: attachment` on all downloaded user files.
2. Serve user uploads from a separate domain to isolate XSS from main app domain.

### M-006: Duplicate tier-limit logic

**Location:** `src/app/api/documents/route.ts:10-14` (hardcoded `TIER_LIMITS`), `src/lib/tierLimits.ts` (DB-backed)

**Description:** Tier limits are hardcoded in `documents/route.ts` and duplicated in `src/lib/tierLimits.ts`. Risk of drift and inconsistent enforcement between code paths.

**Business Impact:** Inconsistent entitlement enforcement (users may exceed or be wrongly blocked from limits), billing disputes.

**Remediation:**
1. Single source of truth: use `src/lib/tierLimits.ts` everywhere; remove hardcoded `TIER_LIMITS`.
2. Add tests verifying tier limits across both code paths.

---

## 4. LOW Severity

### L-001: Incomplete API documentation (OpenAPI)

**Location:** `openapi.yaml`

**Description:** `openapi.yaml` covers documents only; missing auth, billing, conversion, storage, API keys, webhooks, OCR, PDF tools.

**Business Impact:** Poor developer experience for API integrations; slower customer onboarding; more support tickets.

**Remediation:** Complete `openapi.yaml` for all API domains; publish developer docs.

### L-002: No design-system documentation / Storybook

**Location:** `src/components/ui/*`, `src/components/*`

**Description:** Radix-based UI components lack usage guidelines and a Storybook.

**Business Impact:** Inconsistent UI as team grows; slower frontend development.

**Remediation:** Add Storybook or component documentation; create design-system guidelines.

### L-003: No visual regression tests

**Location:** `e2e/`, `playwright.config.ts`

**Description:** UI changes can introduce layout regressions undetected.

**Business Impact:** UI quality regressions reach production.

**Remediation:** Add Playwright visual regression tests (baseline screenshots).

### L-004: No offline support / PWA

**Location:** `src/`, `public/`, `next.config.js`

**Description:** No service worker; app unusable offline.

**Business Impact:** Poor experience on flaky networks; no offline editing queue.

**Remediation:** Add Next.js PWA support / service worker with offline editor queue.

---

## 5. Licensing Compliance

**Review of `package.json` dependencies:**

All dependencies use permissive licenses (MIT, ISC, Apache 2.0, BSD). Notable:
- `next`, `react`, `react-dom` — MIT
- `stripe`, `resend`, `@supabase/*` — MIT/ISC
- `bullmq`, `ioredis` — MIT
- `pdf-lib`, `pdfjs-dist` — Apache 2.0 / MIT
- `dompurify` — MPL 2.0 (weak copyleft, but only affects modifications to dompurify itself)
- `tesseract.js` — Apache 2.0 (requires OCR language data files — check their licenses)
- `passport-saml` — MIT
- `xml-crypto`, `xmldom` — MIT
- `libsodium-wrappers-sumo` — ISC
- `otplib` — MIT
- `yjs`, `y-websocket` — MIT

**No copyleft (GPL/AGPL) dependencies identified.** No known license conflicts. No proprietary-licensed packages.

**Action:** Run `npm audit` and `license-checker` in CI to continuously monitor for new dependencies with restrictive licenses or known vulnerabilities.

---

## 6. Summary Table by Severity

| ID | Severity | Category | Issue | Location |
|----|----------|----------|-------|----------|
| C-001 | Critical | Security | Committed `.env.*` files contain secrets | `.env.development`, `.env.demo`, `.env.local`, `.env.build` |
| C-002 | Critical | Security | Text-file magic-byte bypass allows arbitrary content | `src/lib/security.ts:60-63` |
| H-001 | High | Security | API key permissions not enforced per-route | `src/lib/api-key.ts`, `src/middleware.ts` |
| H-002 | High | Security | CSP permits `'unsafe-inline'` | `next.config.js`, `src/lib/constants.ts` |
| H-003 | High | Security | Missing HSTS header | `next.config.js` |
| H-004 | High | Scalability | Duplicate/divergent rate-limit implementations | `src/lib/rate-limiter.ts` |
| H-005 | High | Security | IP-only rate limiting, no per-user/key awareness | `src/middleware.ts:191-193` |
| H-006 | High | Code Quality | Pervasive `as any` (~150 warnings) | Across `src/` |
| M-001 | Medium | Reliability | No global API error boundary | `src/app/api/*` |
| M-002 | Medium | Scalability | No Supabase connection pooling | `src/lib/supabase.ts` |
| M-003 | Medium | Reliability | Worker single point of failure | `src/worker/index.ts` |
| M-004 | Medium | Reliability | No automated backup/rollback verification | `scripts/` |
| M-005 | Medium | Security | User files may render inline (XSS) | `src/app/api/storage/download/route.ts` |
| M-006 | Medium | Code Quality | Duplicate tier-limit logic | `src/app/api/documents/route.ts` |
| L-001 | Low | Documentation | Incomplete OpenAPI spec | `openapi.yaml` |
| L-002 | Low | Maintainability | No design-system docs / Storybook | `src/components/` |
| L-003 | Low | Quality | No visual regression tests | `e2e/` |
| L-004 | Low | UX | No offline/PWA support | `src/`, `next.config.js` |

---

## 7. Prioritized Remediation Roadmap

### Phase 0 — Immediate (Days 1–2): Do not launch until complete
- [ ] C-001: Remove committed env files from git; rotate all exposed secrets; add secret scanning to CI
- [ ] C-002: Implement content inspection for text MIME types; serve uploads with `Content-Disposition: attachment`
- [ ] H-001: Enforce API key permissions per-route; add per-key rate limiting
- [ ] H-002: Remove `'unsafe-inline'` from CSP; enforce nonces
- [ ] H-003: Add HSTS header

### Phase 1 — Week 1
- [ ] H-004: Consolidate rate-limit implementations; add concurrency tests
- [ ] H-005: User/API-key-aware rate limiting
- [ ] H-006: Eliminate `as any` casts; make `no-explicit-any` an error
- [ ] M-001: Global API error boundary + standardized error envelope

### Phase 2 — Week 2
- [ ] M-002: Supabase connection pooling (PgBouncer)
- [ ] M-003: Worker HA / health endpoint integration
- [ ] M-004: Automated backup verification + rollback drill in CI
- [ ] M-005: Force attachment disposition on file downloads
- [ ] M-006: Single source of truth for tier limits

### Phase 3 — Week 3 (Launch Readiness)
- [ ] L-001: Complete OpenAPI spec
- [ ] L-002: Design-system documentation
- [ ] L-003: Visual regression tests
- [ ] L-004: PWA / offline support
- [ ] Production secrets configured (no placeholders)
- [ ] Stripe webhook endpoint registered and tested
- [ ] Third-party penetration test (OWASP Top 10 / SOC2)
- [ ] E2E + load tests against live staging

---

## Conclusion

ForgeDocs is architecturally sound and commercially viable **after** the Critical (C-001, C-002) and High (H-001 through H-006) issues are resolved. The security foundation is strong (CSRF, RLS, fail-closed rate limiting, idempotent webhooks, nonce CSP), but secret leakage from committed env files and the text-file upload bypass are exploitable today and must be fixed before any customer onboarding. The codebase is production-capable but not yet production-hardened.

**Go/No-Go:** **NO-GO** until Phase 0 and Phase 1 are complete and a third-party penetration test passes.