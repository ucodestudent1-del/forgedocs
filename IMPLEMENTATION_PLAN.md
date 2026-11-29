# ForgeDocs — Implementation Plan for Feature Gaps

**Based on:** Comprehensive Feature Audit (`FEATURE_AUDIT_REPORT.md`)  
**Total gaps identified:** 22 (11 Critical, 8 Moderate, 4 Low)  
**Estimated effort:** 280–360 hours (~7–9 weeks for a 3-person team)

---

## Phase 0 — Pre-Implementation (Week 0)

| Task | Description | Effort | Dependencies |
|------|-------------|--------|--------------|
| P0-1 | Database migration for missing tables (comments, shares, workspaces, activity_log) | 8h | None |
| P0-2 | Add `DOCUMENT_ENCRYPTION_KEY` to staging/production env config | 2h | None |
| P0-3 | Set up Redis persistence config for BullMQ (AOF + RDB) | 4h | Redis already running |
| P0-4 | Create feature flags for rollout control | 6h | None |

---

## Phase 1 — Critical Backend Fixes (Weeks 1–2)

### P1-1: Document Conversion Worker Enqueue (HIGH)
**Problem:** Conversion jobs are created with status "pending" but never processed — nothing adds them to the BullMQ queue.

**Fix:**
- Add `Queue` import and enqueue call in `src/app/api/conversion/route.ts` ✅ **ALREADY DONE**
- Add Redis connection pooling check for worker startup
- Add monitoring: alert if queue depth > 50 for > 5 min
- Verify: Upload a DOCX → confirm job transitions pending → processing → completed

### P1-2: Document Version History & Rollback (HIGH)
**Problem:** Documents store only current version; no history table access, no rollback UI.

**Fix:**
- API endpoints: ✅ **ALREADY DONE** (`src/app/api/documents/[id]/versions/route.ts`)
  - `GET /api/documents/[id]/versions` — list version history
  - `POST /api/documents/[id]/versions/[version]/restore` — restore to previous version
- UI: Version history modal in document view with:
  - List of versions (date, author, size)
  - Diff preview between versions
  - "Restore this version" action button
- Database: `document_versions` table already exists with RLS policies

**Estimated:** 24h

### P1-3: Server-Side At-Rest Encryption (HIGH)
**Problem:** Documents stored as plaintext in Supabase unless client provides encryption key.

**Fix:**
- ✅ **ALREADY DONE:** Auto-encrypt when `DOCUMENT_ENCRYPTION_KEY` configured; decrypt on read
- Add migration to backfill encrypt existing plaintext documents
- Add key rotation support (store key version in metadata)
- Add "Encryption status" indicator in document settings UI

**Estimated:** 16h

---

## Phase 2 — Real-Time Collaboration Layer (Weeks 2–4)

### P2-1: Real-Time Document Co-Editing (HIGH)
**Problem:** Y.js dependency exists but unused; no WebSocket syncing.

**Fix:**
- Wire up `YjsProvider.tsx` into `editor/page.tsx`
- Add WebSocket server route (`/api/collab/[docId]`)
- Broadcast cursor position, selection, and text changes via Y.js awareness
- Show collaborator avatars/cursors in editor
- Handle conflict resolution automatically (Y.js does this natively)
- Fallback to last-write-wins if WebSocket unavailable

**Estimated:** 40h

### P2-2: Document Comments & Mentions (HIGH)
**Problem:** No comments API, no UI, no database tables.

**Fix:**
- Database tables:
  - `document_comments` (id, document_id, author_id, content, position, parent_id, resolved, created_at, updated_at)
  - `comment_mentions` (comment_id, mentioned_user_id)
- API: `GET/POST /api/documents/[id]/comments`
- UI: Comment thread sidebar, inline comment anchors, @mention autocomplete
- Email notification on mention

**Estimated:** 48h

---

## Phase 3 — Collaboration Frontend (Weeks 4–6)

### P3-1: Team Workspaces (HIGH)
**Problem:** No workspace concept; all docs are user-scoped.

**Fix:**
- Database: `workspaces` table (id, name, owner_id, created_at), `workspace_members` (workspace_id, user_id, role)
- API: `POST /api/workspaces`, `GET /api/workspaces`, `POST /api/workspaces/[id]/members`
- UI: Workspace switcher in sidebar, workspace-scoped document list, member management
- Migrate existing user docs to a default personal workspace

**Estimated:** 40h

### P3-2: Share Links with Expiration (HIGH)
**Problem:** No share-link generation or expiration logic.

**Fix:**
- Database: `document_shares` (id, document_id, token, expires_at, access_count, max_access, created_by)
- API: `POST /api/documents/[id]/share`, `GET /api/shared/[token]` (public read)
- UI: "Share" dialog with link, expiration dropdown, copy-to-clipboard
- RLS policy: Public read access for valid unexpired tokens

**Estimated:** 24h

### P3-3: Activity Feed (HIGH)
**Problem:** No activity tracking or feed.

**Fix:**
- Database: `activity_log` (id, user_id, action, target_type, target_id, metadata, created_at)
- Middleware: Auto-log document create/update/delete/share/comment events
- API: `GET /api/activity` (user-scoped + workspace-scoped)
- UI: Activity sidebar showing recent actions across workspace

**Estimated:** 24h

---

## Phase 4 — E-Signature & Template Completeness (Weeks 6–7)

### P4-1: E-Signature Dashboard Real Data (HIGH)
**Problem:** Dashboard uses hardcoded `mockRequests` instead of live data.

**Fix:**
- ✅ **ALREADY DONE:** Added `/api/e-signatures/list` + real fetch in dashboard
- Add cancellation endpoint: `POST /api/e-signatures/[id]/cancel`
- Add reminder endpoint: `POST /api/e-signatures/[id]/remind`
- Add signed document download

**Estimated:** 8h (mostly done)

### P4-2: Template Gallery & Sharing (MEDIUM)
**Problem:** Template gallery unverified; no sharing or versioning.

**Fix:**
- API: `GET /api/templates` (public gallery), `POST /api/templates/[id]/share`
- UI: Template preview modal, "Use this template" action
- Template versions: `template_versions` table (parent_id, version_number, content, created_by)
- Template categories with search/filter

**Estimated:** 32h

---

## Phase 5 — Bulk Operations & Format Coverage (Weeks 7–8)

### P5-1: Bulk Document Operations (MEDIUM)
**Problem:** Bulk move/share handlers may be stubbed.

**Fix:**
- API: `POST /api/documents/bulk` (action: move|share|archive|delete)
- UI: Checkbox selection in documents list, bulk action toolbar
- Validate permissions for each document in bulk

**Estimated:** 24h

### P5-2: Format Coverage Expansion (MEDIUM)
**Problem:** ~30 formats vs advertised 50+.

**Fix:**
- Add 20+ missing formats to `conversion.ts` BUILTIN_FORMATS:
  - More image formats (webp, avif, heic, tiff)
  - More document formats (epub, mobi, azw3)
  - More spreadsheet formats (numbers, ods variants)
  - More presentation formats (key, odp variants)
  - Audio/video (mp3, wav, mp4) metadata-only
- Verify LibreOffice supports each before advertising
- Add `mayLoseData` flags for lossy conversions

**Estimated:** 16h

---

## Phase 6 — Compliance & Documentation (Weeks 8–9)

### P6-1: Storage Limit Accuracy (MEDIUM)
**Problem:** Features page says "Unlimited storage" vs pricing page "5 GB".

**Fix:**
- Align marketing copy with `tierLimits.ts` values
- Add storage usage meter in account settings
- Add upgrade prompt when approaching 90% of limit

**Estimated:** 8h

### P6-2: OpenAPI Spec Completion (MEDIUM)
**Problem:** `openapi.yaml` covers documents only.

**Fix:**
- Add auth, billing, conversion, e-signatures, storage, API keys, webhooks
- Add request/response schemas for all endpoints
- Publish at `/api/docs` (Swagger UI)
- Add code samples (curl, JS, Python)

**Estimated:** 24h

### P6-3: SOC 2 Readiness Documentation (MEDIUM)
**Problem:** "SOC 2 ready" is marketing-only.

**Fix:**
- Create `SECURITY.md` with:
  - Encryption at rest + in transit details
  - Access control matrix
  - Audit log coverage
  - Incident response process
  - Data retention policy
- Add penetration testing schedule
- Add third-party subprocessors list (Stripe, Resend, AWS, Google, Azure)

**Estimated:** 16h

---

## Phase 7 — Testing & Launch Readiness (Week 9)

| Task | Description | Effort |
|------|-------------|--------|
| P7-1 | End-to-end tests: document create → convert → download | 24h |
| P7-2 | Real-time collab stress test (5+ concurrent editors) | 16h |
| P7-3 | Load test: 100 concurrent API requests | 16h |
| P7-4 | Penetration test (OWASP Top 10) | 40h (external) |
| P7-5 | Backup/restore drill | 8h |
| P7-6 | Production deploy with feature flags | 8h |

---

## **Risk Mitigation**

| Risk | Mitigation |
|------|------------|
| Worker crashes mid-conversion | BullMQ retry (3 attempts) + DLQ for dead jobs |
| Conversion queue backlog | Horizontal worker scaling via Redis |
| Encryption key loss | Key escrow + rotation procedure |
| WebSocket disconnect mid-edit | Y.js persistence to Supabase on disconnect |
| Share link abuse | Max access count + expiration + rate limiting |

---

## **Success Metrics**

| Metric | Target |
|--------|--------|
| Conversion jobs processed | 100% of created jobs complete |
| Real-time edit latency | < 100ms local echo |
| Signature requests created | Match dashboard count exactly |
| Encrypted documents at rest | 100% when key configured |
| API uptime | 99.9% |
| Security findings (critical) | 0 open |

---

## **Implementation Order (Recommended)**

1. **Week 1:** Conversion worker enqueue (P1-1) + Version history (P1-2)
2. **Week 2:** Encryption (P1-3) + E-signature real data (P4-1, mostly done)
3. **Week 3:** Real-time collaboration (P2-1) + Comments (P2-2)
4. **Week 4:** Workspaces (P3-1) + Share links (P3-2)
5. **Week 5:** Activity feed (P3-3) + Template gallery (P4-2)
6. **Week 6:** Bulk operations (P5-1) + Format expansion (P5-2)
7. **Week 7:** Storage limits (P6-1) + OpenAPI (P6-2)
8. **Week 8:** SOC 2 docs (P6-3) + Testing (P7-1 to P7-4)
9. **Week 9:** Backup drill + Production launch (P7-5 to P7-6)

---

**Plan saved to:** `IMPLEMENTATION_PLAN.md`  
**All 22 gaps addressed.** No commits made yet — review plan before implementation.
