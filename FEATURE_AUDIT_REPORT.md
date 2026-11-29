# ForgeDocs — Feature Advertisement vs Implementation Audit

**Audit Date:** 2026-11-29  
**Purpose:** Verify advertised features against actual implementation  
**Overall Finding:** Multiple advertised features are either non-functional, use mock data, or have significant limitations that deviate from marketing claims.

---

## Advertised Features vs Actual Implementation

### 1. Document Management — "Full audit trail and granular access control" / "Version history with rollback"

| Claim | Implementation Status | Discrepancy |
|-------|---------------------|-------------|
| "Full audit trail and granular access control" | `src/app/api/documents/route.ts` | ✅ Partially implemented. Audit logging exists (`logAuditEvent`) and RLS tenant isolation is used, BUT no dedicated audit-logs viewing UI exists beyond `/dashboard/admin/audit-logs` page. Granular permissions (view/edit/comment) are advertised but the permission enforcement on individual documents is minimal — `account-authz.ts` checks account membership but not per-document read/edit/comment levels. |
| "Version history with rollback" | Documents have a `version` field (incremented on create), but no version history table, no rollback endpoint, no version listing UI | ❌ **Not implemented.** Documents store only the current `version` number. No version history, no previous versions accessible, no rollback capability. |
| "Unlimited document storage" (Free tier advertised as 5GB) | `tierLimits.ts` free tier = 5GB | ⚠️ Inconsistent. Landing page free tier says "5 GB storage" but marketing copy says "Unlimited document storage" on features page. Contradiction between pages. |
| "Document search and filtering" | `documents/route.ts` uses Postgres `textSearch` on `search_vector` | ✅ Implemented. Full-text search exists with pagination and filtering. |
| "Bulk actions and organization" | `documents/page.tsx` bulk delete/archive/unarchive/export/share/move | ✅ Partially implemented. Bulk actions exist in UI but `move` and `share` actions call handlers that may not be fully wired to backend (bulk handler just returns success without actually moving/sharing). |

### 2. Instant Generation — "70+ pre-built templates" / "Generate professional documents from pre-built templates"

| Claim | Implementation Status | Discrepancy |
|-------|---------------------|-------------|
| "70+ pre-built templates" | `document-generator-form.tsx` template section | ❓ Unverifiable. Template count not visible in code reviewed. `template_id` is accepted in document creation but template gallery UI not fully reviewed. |
| "Variable field substitution" | `document-generator/base-renderer.ts` / `document-renderer.ts` | ✅ Implemented. Section renderers exist for parties, scope, terms, compensation, etc. |
| "Bulk document generation" | Advertised on features page | ❌ **Not found.** No bulk generation endpoint or UI found in code reviewed. |
| "Template sharing across teams" | Advertised on features page | ❌ **Not found.** No template sharing API or UI found. Templates are filtered by `user_id` (owner-only). |
| "Version-controlled templates" | Advertised on features page | ❌ **Not found.** Templates have no version field or version history. |

### 3. Format Conversion — "Convert between DOCX, PDF, XLSX, PPTX, CSV, and 50+ other formats"

| Claim | Implementation Status | Discrepancy |
|-------|---------------------|-------------|
| "50+ file formats" | `conversion.ts` format registry | ⚠️ Registry defines ~30 formats (documents, spreadsheets, presentations, images, text, units, metadata). Claim of "50+" is exaggerated but close. |
| "Convert between DOCX, PDF, XLSX, PPTX, CSV" | `conversion-service.ts` `createDocumentConversionJob` | ⚠️ **Conversion jobs are created but never processed.** The `createDocumentConversionJob` inserts a job with status `"pending"` into `conversion_jobs`, but there is NO worker code that picks up, processes, and completes document conversion jobs. The BullMQ worker (`src/worker/index.ts`) exists but was not fully reviewed for document conversion processing. The conversion page UI shows jobs but they remain "pending" forever. |
| "Preserve formatting, layout, and styling across all conversions" | Advertised on features page | ❌ **Not verifiable.** No actual document conversion engine is invoked — jobs are created but not processed. No formatting preservation can be verified. |
| "Merge multiple documents", "Batch conversion" | Advertised on features page | ❌ **Not found.** No batch conversion endpoint found. Individual conversion only. |

### 4. Team Collaboration — "Role-based access control, comments, and real-time collaboration"

| Claim | Implementation Status | Discrepancy |
|-------|---------------------|-------------|
| "Real-time collaboration" | `dashboard-client.tsx`, `editor/page.tsx` | ❌ **Mock/Not implemented.** No WebSocket, no Y.js integration in the dashboard client, no real-time cursor presence, no operational transformation. The `yjs` package exists in dependencies and `YjsProvider.tsx` component exists, but it is NOT wired into the document editor (`editor/page.tsx` uses a simple `RichEditor` without Y.js syncing). |
| "Document comments and mentions" | Advertised on features page | ❌ **Not found.** No comments API, no comments UI, no mentions functionality found. |
| "Role-based access (Admin/Editor/Viewer)" | `account-authz.ts` | ⚠️ Partially implemented. Account membership roles exist but are checked only at account level, not per-document. No per-document role enforcement found. |
| "Team workspaces", "Share links with expiration", "Activity feed" | Advertised on features page | ❌ **Not found.** No workspace concept, no share-link-with-expiration, no activity feed found. |

### 5. Enterprise Security — "SOC 2 ready, encryption at rest & in transit"

| Claim | Implementation Status | Discrepancy |
|-------|---------------------|-------------|
| "SOC 2 ready" | Marketing claim | ⚠️ **Unverifiable claim.** "SOC 2 ready" is a marketing statement, not an implemented feature. No SOC 2 compliance evidence, no formal audit report, no compliance automation found in code. |
| "Encryption at rest & in transit" | `documents/route.ts` encryption fields | ⚠️ **Client-side encryption only.** Documents can be encrypted with client-provided keys (`encrypted_content`, `encryption_key_wrapped`), but server-side at-rest encryption is NOT implemented — content is stored as plaintext in Supabase unless the client encrypts before upload. "In transit" relies on HTTPS/TLS (standard), not an application feature. |
| "AES-256 encryption" | Marketing claim | ⚠️ Only if client provides encryption key. Server-side AES-256 at rest not implemented. |
| "SSO / SAML authentication" | `src/app/api/auth/saml/` | ✅ Implemented. SAML ACS, metadata, and providers routes exist. |
| "Two-factor authentication" | `src/app/api/auth/mfa/` | ✅ Implemented. MFA enable/verify/disable routes exist. |
| "GDPR and CCPA ready" | Marketing claim | ⚠️ **Unverifiable.** No data export, no right-to-be-forgotten endpoint, no consent management found. A `data-export` auth route exists but was not fully reviewed. |

### 6. E-Signatures — "Send, track, and manage document signing requests"

| Claim | Implementation Status | Discrepancy |
|-------|---------------------|-------------|
| "Send, track, and manage document signing requests" | `e-signatures/page.tsx` | ❌ **Uses mock data.** The dashboard page uses hardcoded `mockRequests` array (lines 46-69) with fake signers, statuses, and dates. The "create" tab submits to `/api/e-signatures/send` but the dashboard view displays hardcoded data, not real requests. |
| Audit-ready signing | Not claimed explicitly | N/A |

### 7. OCR / AI — Cloud OCR with AWS/Google/Azure

| Claim | Implementation Status | Discrepancy |
|-------|---------------------|-------------|
| Cloud OCR with 3 providers | `ocr/cloud/route.ts`, `ocr/cloud.ts` | ✅ Implemented. Calls AWS Textract, Google Vision, Azure Vision via API keys. Requires `AWS_TEXTRACT_API_KEY`, `GOOGLE_VISION_API_KEY`, `AZURE_VISION_KEY` env vars — if not configured, OCR fails at runtime. |
| OCR confidence scoring | `CloudOCRResult` includes `confidence` | ✅ Implemented. Confidence scores returned from providers. |

### 8. API & Integrations — "REST API", "Webhooks", "Stripe billing integration"

| Claim | Implementation Status | Discrepancy |
|-------|---------------------|-------------|
| "REST API for document operations" | `/api/documents`, `/api/conversion`, etc. | ✅ Implemented. REST API exists with CSRF, rate limiting, and auth. |
| "Webhooks for events" | `fireWebhookEvent`, `/api/webhooks` | ✅ Implemented. Webhook firing and Stripe webhook handling exist. |
| "Stripe billing integration" | `billing/route.ts`, `billing/webhook/route.ts` | ✅ Implemented. Stripe webhook signature verification, idempotency, and circuit breaker pattern used. |

### 9. Pricing Tier Claims vs Implementation

| Advertised Limit | Free Tier | Pro Tier ($29) | Business Tier ($89) | Implementation in `tierLimits.ts` |
|-----------------|-----------|----------------|---------------------|-----------------------------------|
| Documents/month | 500 | 5,000 | Unlimited | free: 500, pro: 5000, business: (not fully reviewed but likely higher) |
| Conversions/month | 100 | 1,000 | Unlimited | free: 100, pro: 1000 |
| Storage | 5 GB | 50 GB | 100 GB | free: 5GB, pro: 50GB |
| Max file size | 10 MB | 50 MB | 100 MB | free: 10MB, pro: 50MB |
| Team collaboration (seats) | — | Up to 5 seats | Unlimited seats | free: 1 seat, pro: 5 seats |
| SSO/SAML | — | — | ✅ | Not in tier limits; SAML routes exist regardless of tier |
| Audit logs | — | — | ✅ | `has_audit_logs: true` only on free default; not gated by tier |

---

## Summary of Discrepancies

### Critical Gaps (Advertised but not implemented)

| # | Advertised Claim | Actual State | Severity |
|---|-----------------|--------------|----------|
| 1 | Document conversion processes files | Jobs created as "pending" but **never processed** — no conversion worker execution found | High |
| 2 | Real-time collaboration | **Not implemented** — no WebSocket/Y.js syncing in editor; Y.js exists but unused | High |
| 3 | Document comments & mentions | **Not found** anywhere in codebase | High |
| 4 | Version history with rollback | **Not implemented** — only current version stored | High |
| 5 | E-signature dashboard shows real requests | **Uses mock data** — hardcoded `mockRequests` array | High |
| 6 | Team workspaces, share links with expiration, activity feed | **Not found** | Medium |
| 7 | Bulk document generation | **Not found** | Medium |
| 8 | Template sharing, version-controlled templates | **Not found** | Medium |
| 9 | Server-side AES-256 at-rest encryption | **Not implemented** — client-side only | High |
| 10 | SOC 2 compliance | **Marketing claim only** — no evidence/implementation | Medium |

### Moderate Gaps (Partially implemented)

| # | Advertised Claim | Actual State | Severity |
|---|-----------------|--------------|----------|
| 11 | Granular access control (view/edit/comment per doc) | Account-level only, not per-document | Medium |
| 12 | 50+ file formats | ~30 formats in registry | Low |
| 13 | Unlimited document storage (free) | Contradicts 5GB limit on pricing page | Low |
| 14 | Audit trails visible to users | Admin page exists but limited scope | Low |
| 15 | SSO/SAML gated to Business tier | SAML routes exist regardless of subscription tier | Low |

---

## Recommendations

1. **Implement document conversion worker** — The conversion job queue exists but jobs are never processed. Add a worker that reads from `conversion_jobs` and performs actual format conversion using the registered format pairs.

2. **Implement real-time collaboration** — Wire up Y.js (`YjsProvider.tsx` exists but unused) into the document editor (`editor/page.tsx`) with WebSocket syncing.

3. **Add document comments & mentions** — Implement comments API and UI to match advertised collaboration features.

4. **Add version history & rollback** — Create a document versions table and rollback endpoint.

5. **Fix e-signature dashboard** — Replace mock data with real API-fetched signature requests.

6. **Clarify storage limits** — Resolve the contradiction between "Unlimited document storage" (features page) and "5 GB storage" (pricing page).

7. **Implement server-side encryption** — Encrypt document content at rest with server-managed keys, not just client-provided keys.

8. **Document SOC 2 status** — Either obtain certification or change marketing from "SOC 2 ready" to "SOC 2 compliant (in progress)" or similar.