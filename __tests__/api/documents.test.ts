import { GET, POST } from '@/app/api/documents/route'

// Mock next/server with factory function to avoid hoisting issues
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
      json: jest.fn((body, init) => ({
        ...body,
        status: init?.status || 200,
        headers: new Map(Object.entries(init?.headers || {})),
        json: async () => body,
      })),
    },
  }
})

const createMockSupabaseClient = (user: any = { id: 'user-123' }) => ({
  auth: {
    getUser: jest.fn().mockResolvedValue({ data: { user }, error: null }),
  },
  from: jest.fn(() => ({
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    filter: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    range: jest.fn().mockResolvedValue({ data: [], error: null, count: 0 }),
    insert: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue({ data: { id: 'doc-1' }, error: null }),
  })),
})

// Mock the dependencies
jest.mock('@/lib/supabase', () => ({
  getPooledRouteClient: jest.fn(() => createMockSupabaseClient()),
  createRouteAuthClient: jest.fn(() => createMockSupabaseClient()),
}))

jest.mock('@/lib/csrf', () => ({
  validateCSRF: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('@/lib/rate-limiter', () => ({
  documentRateLimit: jest.fn().mockResolvedValue(null),
}))

jest.mock('@/lib/pagination', () => ({
  parsePagination: jest.fn(() => ({ page: 1, limit: 20, offset: 0 })),
  MAX_PAGE_SIZE: 100,
  DEFAULT_PAGE_SIZE: 20,
}))

jest.mock('@/lib/cache', () => ({
  cacheGet: jest.fn().mockResolvedValue(null),
  cacheSet: jest.fn().mockResolvedValue(undefined),
  cacheDel: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('@/lib/tierLimits', () => ({
  checkTierLimit: jest.fn().mockResolvedValue({ allowed: true, limit: 500, current: 0, remaining: 500 }),
  trackUsage: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('@/lib/api-key', () => ({
  getApiUserId: jest.fn().mockResolvedValue(null),
}))

jest.mock('@/lib/guest-session', () => ({
  getGuestUserId: jest.fn().mockReturnValue('guest-id'),
  isGuestMode: jest.fn().mockReturnValue(false),
}))

jest.mock('@/lib/encryption', () => ({
  encryptDocument: jest.fn().mockResolvedValue({ encryptedContent: 'encrypted', key: 'key', iv: 'iv' }),
  decryptDocument: jest.fn(),
  isEncryptedDocument: jest.fn().mockReturnValue(false),
}))

jest.mock('@/lib/webhooks', () => ({
  fireWebhookEvent: jest.fn(),
  WebhookEvent: {},
}))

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

describe('Documents API', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('GET', () => {
    it('should return 401 when not authenticated', async () => {
      getPooledRouteClient.mockResolvedValue(createMockSupabaseClient(null))
      createRouteAuthClient.mockResolvedValue(createMockSupabaseClient(null))

      const req = new (jest.requireMock('next/server').NextRequest)('http://localhost/api/documents')
      const response = await GET(req)
      const data = await response.json()

      expect(response.status).toBe(401)
      expect(data.error).toBe('Unauthorized')
    })

    it('should return documents when authenticated', async () => {
      getPooledRouteClient.mockResolvedValue(createMockSupabaseClient())
      createRouteAuthClient.mockResolvedValue(createMockSupabaseClient())

      const req = new (jest.requireMock('next/server').NextRequest)('http://localhost/api/documents')
      const response = await GET(req)
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.documents).toEqual([])
      expect(data.count).toBe(0)
    })
  })

  describe('POST', () => {
    it('should return 400 for invalid document data', async () => {
      getPooledRouteClient.mockResolvedValue(createMockSupabaseClient())
      createRouteAuthClient.mockResolvedValue(createMockSupabaseClient())

      const req = new (jest.requireMock('next/server').NextRequest)('http://localhost/api/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: '' }),
      })

      const response = await POST(req)
      expect(response.status).toBeGreaterThanOrEqual(400)
    })

    it('should create document with valid data', async () => {
      const mockSingle = jest.fn().mockResolvedValue({ data: { id: 'doc-new', title: 'Test Document' }, error: null })
      const mockSelect = jest.fn().mockReturnValue({ single: mockSingle })
      const mockInsert = jest.fn().mockReturnValue({ select: mockSelect })
      
      const mockFrom = jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        filter: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        range: jest.fn().mockResolvedValue({ data: [], error: null, count: 0 }),
        insert: mockInsert,
        single: jest.fn().mockResolvedValue({ data: { id: 'doc-1' }, error: null }),
      }))

      getPooledRouteClient.mockResolvedValue({
        auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null }) },
        from: mockFrom,
      })
      createRouteAuthClient.mockResolvedValue({
        auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null }) },
        from: mockFrom,
      })

      const req = new (jest.requireMock('next/server').NextRequest)('http://localhost/api/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Test Document', description: 'Test' }),
      })

      const response = await POST(req)
      expect(response.status).toBe(201)
    })
  })
})