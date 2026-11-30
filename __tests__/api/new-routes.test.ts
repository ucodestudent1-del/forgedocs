import { GET, POST } from '@/app/api/documents/[id]/comments/route'
import { PATCH, DELETE as deleteComment } from '@/app/api/documents/[id]/comments/[commentId]/route'
import { POST as sharePost } from '@/app/api/documents/[id]/share/route'
import { GET as sharedGet } from '@/app/api/shared/[token]/route'
import { POST as cancelPost } from '@/app/api/e-signatures/[id]/cancel/route'
import { POST as remindPost } from '@/app/api/e-signatures/[id]/remind/route'
import { GET as downloadGet } from '@/app/api/e-signatures/[id]/download/route'
import { GET as accountsGet, POST as accountsPost } from '@/app/api/accounts/route'
import { GET as encryptionStatusGet } from '@/app/api/settings/encryption-status/route'

jest.mock('next/server', () => {
  class MockRequest {
    url: string
    headers: Map<string, string>
    constructor(url: string, options: { headers?: Record<string, string>; body?: string } = {}) {
      this.url = url
      this.headers = new Map(Object.entries(options.headers || {}))
      this._body = options.body
    }
    get(name: string): string | null {
      return this.headers.get(name.toLowerCase()) || null
    }
    async json() {
      return JSON.parse(this._body || '{}')
    }
  }
  return {
    NextRequest: MockRequest,
    NextResponse: {
      json: jest.fn((body: any, init: any = {}) => ({
        ...body,
        status: init.status || 200,
        headers: new Map(Object.entries(init.headers || {})),
        json: async () => body,
      })),
    },
  }
})

// Table-aware mock: returns canned data per table name
const tableData: Record<string, any> = {
  documents: { id: 'doc-1', user_id: 'user-123', title: 'Doc' },
  signature_requests: { id: 'sr-1', user_id: 'user-123', status: 'pending', document_name: 'Doc', document_path: 'u/1/file.pdf' },
  document_comments: { id: 'c-1', author_id: 'user-123', document_id: 'doc-1' },
  accounts: { id: 'a-1', name: 'Workspace', owner_id: 'user-123' },
  document_shares: {
    id: 's-1', document_id: 'doc-1', token: 'tok-1', permission: 'view',
    expires_at: null, access_count: 0, max_access: null,
    documents: { id: 'doc-1', title: 'Doc', content: 'hi', format: 'text/plain', file_size: 2, user_id: 'u-1' },
  },
}

const makeChain = (overrides: any = {}) => {
  const chain: any = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    range: jest.fn().mockResolvedValue({ data: [], error: null, count: 0 }),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue({ data: null, error: null }),
    maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
    ...overrides,
  }
  return chain
}

const buildSupabase = (tableResults: Record<string, any> = {}) => {
  const from = jest.fn((table: string) => {
    const result = tableResults[table] ?? tableData[table] ?? null
    const chain = makeChain({ single: jest.fn().mockResolvedValue({ data: result, error: null }) })
    return chain
  })
  return {
    auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null }) },
    from,
    storage: {
      from: jest.fn(() => ({
        createSignedUrl: jest.fn().mockResolvedValue({ data: { signedUrl: 'https://signed-url' }, error: null }),
      })),
    },
  }
}

jest.mock('@/lib/supabase', () => ({
  getPooledRouteClient: jest.fn(),
  createRouteAuthClient: jest.fn(),
}))

jest.mock('@/lib/csrf', () => ({ validateCSRF: jest.fn().mockResolvedValue(undefined) }))
jest.mock('@/lib/rate-limiter', () => ({ documentRateLimit: jest.fn().mockResolvedValue(null) }))
jest.mock('@/lib/pagination', () => ({
  parsePagination: jest.fn(() => ({ page: 1, limit: 20, offset: 0 })),
  MAX_PAGE_SIZE: 100,
  DEFAULT_PAGE_SIZE: 20,
}))
jest.mock('@/lib/cache', () => ({ cacheGet: jest.fn().mockResolvedValue(null), cacheSet: jest.fn(), cacheDel: jest.fn() }))
jest.mock('@/lib/tierLimits', () => ({
  checkTierLimit: jest.fn().mockResolvedValue({ allowed: true, limit: 500, current: 0, remaining: 500 }),
  trackUsage: jest.fn().mockResolvedValue(undefined),
}))
jest.mock('@/lib/encryption', () => ({
  encryptDocument: jest.fn(() => 'v1:iv:tag:data'),
  decryptDocument: jest.fn(() => 'decrypted'),
  isEncryptedDocument: jest.fn(() => false),
  reEncryptDocument: jest.fn(() => 'v1:newiv:newtag:newdata'),
}))
jest.mock('@/lib/webhooks', () => ({ fireWebhookEvent: jest.fn(), WebhookEvent: {} }))
jest.mock('@/lib/account-authz', () => ({
  requireAccountMembership: jest.fn().mockResolvedValue(undefined),
  validateResourceAccountAccess: jest.fn(),
  accountScope: jest.fn(),
}))
jest.mock('@/lib/idempotency', () => ({
  extractIdempotencyKey: jest.fn().mockReturnValue(null),
  checkIdempotencyKey: jest.fn().mockResolvedValue(null),
  storeIdempotencyResult: jest.fn().mockResolvedValue(undefined),
}))
jest.mock('@/lib/audit', () => ({
  logAuditEvent: jest.fn().mockResolvedValue(undefined),
  getClientIp: jest.fn().mockReturnValue('127.0.0.1'),
  getClientUserAgent: jest.fn().mockReturnValue('test-agent'),
}))

const { getPooledRouteClient, createRouteAuthClient } = require('@/lib/supabase')

const req = (url: string, opts: { method?: string; body?: any; headers?: Record<string,string> } = {}) =>
  new (jest.requireMock('next/server').NextRequest)(url, {
    method: opts.method ?? 'GET',
    headers: opts.headers ?? {},
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })

describe('New API routes (plan implementation)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(getPooledRouteClient as jest.Mock).mockResolvedValue(buildSupabase())
    ;(createRouteAuthClient as jest.Mock).mockResolvedValue(buildSupabase())
  })

  describe('Comments API', () => {
    let client: any
    beforeEach(() => {
      client = buildSupabase()
      ;(getPooledRouteClient as jest.Mock).mockResolvedValue(client)
    })

    it('GET returns 401 when unauthenticated', async () => {
      client.auth.getUser.mockResolvedValue({ data: { user: null }, error: null })
      const res = await GET(req('http://localhost/api/documents/doc-1/comments'), { params: { id: 'doc-1' } } as any)
      const data = await res.json()
      expect(res.status).toBe(401)
    })

    it('POST creates a comment', async () => {
      const res = await POST(req('http://localhost/api/documents/doc-1/comments', {
        method: 'POST',
        body: { content: 'Hello' },
      }), { params: { id: 'doc-1' } } as any)
      const data = await res.json()
      expect(res.status).toBe(201)
      expect(data.comment.id).toBe('c-1')
    })

    it('PATCH updates a comment', async () => {
      const res = await PATCH(req('http://localhost/api/documents/doc-1/comments/c-1', {
        method: 'PATCH',
        body: { resolved: true },
      }), { params: { id: 'doc-1', commentId: 'c-1' } } as any)
      const data = await res.json()
      expect(res.status).toBe(200)
      expect(data.comment.id).toBe('c-1')
    })

    it('DELETE removes a comment', async () => {
      const res = await deleteComment(req('http://localhost/api/documents/doc-1/comments/c-1', {
        method: 'DELETE',
      }), { params: { id: 'doc-1', commentId: 'c-1' } } as any)
      const data = await res.json()
      expect(res.status).toBe(200)
      expect(data.success).toBe(true)
    })
  })

  describe('Share API', () => {
    it('POST creates a share link', async () => {
      ;(getPooledRouteClient as jest.Mock).mockResolvedValueOnce(buildSupabase())
      const res = await sharePost(req('http://localhost/api/documents/doc-1/share', {
        method: 'POST',
        body: { expires_in_days: 7 },
      }), { params: { id: 'doc-1' } } as any)
      const data = await res.json()
      expect(res.status).toBe(201)
      expect(data.shareUrl).toContain('/shared/')
    })
  })

  describe('Shared token API', () => {
    it('GET returns document for valid token', async () => {
      ;(getPooledRouteClient as jest.Mock).mockResolvedValueOnce(buildSupabase())
      const res = await sharedGet(req('http://localhost/api/shared/tok-1'), { params: { token: 'tok-1' } } as any)
      const data = await res.json()
      expect(res.status).toBe(200)
      expect(data.document.id).toBe('doc-1')
    })
  })

  describe('E-signature actions', () => {
    it('POST cancel works for owner', async () => {
      ;(getPooledRouteClient as jest.Mock).mockResolvedValueOnce(buildSupabase())
      const res = await cancelPost(req('http://localhost/api/e-signatures/sr-1/cancel', { method: 'POST' }), { params: { id: 'sr-1' } } as any)
      const data = await res.json()
      expect(res.status).toBe(200)
      expect(data.status).toBe('cancelled')
    })

    it('POST remind works', async () => {
      ;(getPooledRouteClient as jest.Mock).mockResolvedValueOnce(buildSupabase())
      const res = await remindPost(req('http://localhost/api/e-signatures/sr-1/remind', { method: 'POST' }), { params: { id: 'sr-1' } } as any)
      const data = await res.json()
      expect(res.status).toBe(200)
    })

    it('GET download returns signed URL', async () => {
      ;(getPooledRouteClient as jest.Mock).mockResolvedValueOnce(buildSupabase())
      const res = await downloadGet(req('http://localhost/api/e-signatures/sr-1/download'), { params: { id: 'sr-1' } } as any)
      const data = await res.json()
      expect(res.status).toBe(200)
      expect(data.downloadUrl).toBe('https://signed-url')
    })
  })

  describe('Accounts API', () => {
    it('GET lists accounts', async () => {
      ;(getPooledRouteClient as jest.Mock).mockResolvedValueOnce(buildSupabase())
      const res = await accountsGet(req('http://localhost/api/accounts'))
      const data = await res.json()
      expect(res.status).toBe(200)
    })

    it('POST creates an account', async () => {
      ;(getPooledRouteClient as jest.Mock).mockResolvedValueOnce(buildSupabase())
      const res = await accountsPost(req('http://localhost/api/accounts', { method: 'POST', body: { name: 'Workspace' } }))
      const data = await res.json()
      expect(res.status).toBe(201)
      expect(data.account.name).toBe('Workspace')
    })
  })

  describe('Encryption status API', () => {
    it('GET returns encryption status', async () => {
      ;(getPooledRouteClient as jest.Mock).mockResolvedValueOnce(buildSupabase())
      process.env.DOCUMENT_ENCRYPTION_KEY = 'test-key'
      const res = await encryptionStatusGet(req('http://localhost/api/settings/encryption-status'))
      const data = await res.json()
      expect(res.status).toBe(200)
      expect(data.encryptionConfigured).toBe(true)
      delete process.env.DOCUMENT_ENCRYPTION_KEY
    })
  })
})
