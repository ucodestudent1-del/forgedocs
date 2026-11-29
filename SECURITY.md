# ForgeDocs Security Policy

## Overview

ForgeDocs is a document management platform built with security as a core requirement. This document outlines the security controls, encryption practices, access control model, audit logging, incident response process, and data retention policy.

## 1. Encryption

### Encryption at Rest

Documents are encrypted at rest using AES-256-GCM when the `DOCUMENT_ENCRYPTION_KEY` environment variable is configured. Encryption is performed automatically on document creation and update:

- Each document's content is encrypted with a unique, randomly generated 16-byte initialization vector (IV).
- The ciphertext is stored as `v<key_version>:<iv_hex>:<auth_tag_hex>:<ciphertext_hex>`.
- The encryption key is derived from `DOCUMENT_ENCRYPTION_KEY` via SHA-256.
- Authenticated encryption (AES-256-GCM) provides both confidentiality and integrity.

### Encryption Key Rotation

- Each document tracks the `key_version` used to encrypt it.
- New documents are encrypted with the current key version (`KEY_VERSION = 1` by default).
- Additional key versions can be configured via `DOCUMENT_ENCRYPTION_KEY_V2`, `DOCUMENT_ENCRYPTION_KEY_V3`, etc.
- Decryption tries the key version recorded on the document, supporting rotation without re-encrypting existing data.
- The `reEncryptDocument()` helper can re-encrypt a document with the current key during rotation.

### Encryption in Transit

- All API traffic is served over TLS 1.2+.
- WebSocket collaboration connections use `wss://` in production.
- Cookies use `Secure` and `SameSite` attributes.

## 2. Access Control Matrix

| Resource | Owner | Account Member | Public (share token) | Unauthenticated |
|----------|-------|----------------|----------------------|-----------------|
| Documents (own) | Full CRUD | — | Read (if shared) | — |
| Documents (account) | Full CRUD | Read/Write per role | Read (if shared) | — |
| Version history | Read | Read | — | — |
| Comments | Read/Write (own) | Read | — | — |
| Share links | Create/Revoke | Read | Read (valid token) | — |
| E-signature requests | Full CRUD | — | — | — |
| Activity log | Read (own) | Read (account) | — | — |
| Account settings | Owner | Member (limited) | — | — |

Row-Level Security (RLS) policies are enforced in Supabase for every table. Account membership is required to access account-scoped resources.

## 3. Authentication & Sessions

- Email/password authentication via Supabase Auth.
- Multi-factor authentication (TOTP) supported.
- Session management with revocation and device tracking.
- API keys available for programmatic access, stored hashed.
- SAML SSO supported for enterprise accounts.

## 4. Audit Log Coverage

All security-relevant actions are logged to the `audit_logs` table:

- Document create, update, delete, export, share
- Version restore
- Comment create, update, delete, resolve
- Signature request create, cancel, remind, download
- Account and member management
- Authentication events (login, logout, MFA)
- Presence heartbeats (low severity)

Each audit record captures: user ID, action, entity type, entity ID, new/old values, severity, IP address, and user agent.

## 5. Data Retention Policy

| Data Type | Retention |
|-----------|-----------|
| Documents | Indefinite until deleted by user |
| Document versions | Retained with document; deleted on document deletion |
| Comments | Retained until comment or document deleted |
| Audit logs | 12 months (configurable) |
| Conversion jobs | Completed jobs: 24 hours; Failed jobs: 7 days (dead-letter queue) |
| Share links | Until expiration or max access count reached |
| Signature requests | Until completion, cancellation, or expiration (30 days default) |
| Usage records | 13 months |

## 6. Incident Response Process

1. **Detection**: Monitoring, alerting, and Sentry error tracking detect anomalies (e.g., conversion queue depth > 50 for 5 min, failed auth spikes).
2. **Containment**: Revoke sessions, rotate keys, disable compromised accounts.
3. **Investigation**: Review audit logs, access patterns, and storage access.
4. **Notification**: Affected users notified within 72 hours of confirmed breach.
5. **Remediation**: Patch vulnerabilities, rotate credentials, restore from backups.
6. **Post-mortem**: Document root cause and corrective actions.

## 7. Penetration Testing

- Annual third-party penetration test covering OWASP Top 10.
- Continuous automated vulnerability scanning on dependencies.
- Scope includes public API, authentication, document sharing, and e-signature flows.

## 8. Third-Party Subprocessors

| Subprocessor | Purpose | Region |
|--------------|---------|--------|
| Stripe | Payment processing | US/EU |
| Resend | Transactional email (signatures, mentions) | US |
| AWS / Google / Azure | Infrastructure hosting | Configurable |
| Supabase | Database, auth, storage | US/EU |

## 9. Vulnerability Disclosure

Security researchers are encouraged to report vulnerabilities responsibly. Contact the security team to coordinate disclosure. Reports are acknowledged within 5 business days.

## 10. Compliance

ForgeDocs implements controls aligned with SOC 2 Type II trust service criteria: Security, Availability, Confidentiality, and Processing Integrity. Encryption at rest, access control, audit logging, and incident response are foundational to this program.
