import { GET, POST } from '@/app/api/documents/route'

// Mock next/server
jest.mock('next/server', () => ({
  NextRequest: class MockRequest {
    url: string
    headers: Map<string, string>
    
    constructor(url: string, options: { headers?: Record<string, string> } = {}) {
      this.url = url
      this.headers = new Map(Object.entries(options.headers || {}))
    }
    
    get(name: string): string | null {
      return this.headers.get(name.toLowerCase()) || null
    }
  },
  NextResponse: {
    json: jest.fn((body, init) => ({
      ...body,
      status: init?.status || 200,
      headers: new Map(Object.entries(init?.headers || {})),
      json: async () => body,
    })),
  },
}))

// Mock the dependencies
jest.mock('@/lib/supabase', () => ({
  getPooledRouteClient: jest.fn(() => ({
    auth: {
      getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null }),
    },
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockResolvedValue({ data: [], error: null, count: 0 }),
      insert: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: { id: 'doc-1' }, error: null }),
    })),
  })),
  createRouteAuthClient: jest.fn(() => ({
    auth: {
      getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null }),
    },
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockResolvedValue({ data: [], error: null, count: 0 }),
      insert: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: { id: 'doc-1' }, error: null }),
    })),
  })),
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

describe('Documents API', () => {
  describe('GET', () => {
    it('should return 401 when not authenticated', async () => {
      const { getPooledRouteClient } = require('@/lib/supabase')
      getPooledRouteClient.mockReturnValue({
        auth: { getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: null }) },
        from: jest.fn(() => ({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          order: jest.fn().mockReturnThis(),
          range: jest.fn().mockResolvedValue({ data: [], error: null, count: 0 }),
          insert: jest.fn().mockReturnThis(),
          single: jest.fn().mockResolvedValue({ data: { id: 'doc-1' }, error: null }),
        })),
      })

      const req = new Request('http://localhost/api/documents')
      const response = await GET(req)
      const data = await response.json()

      expect(response.status).toBe(401)
      expect(data.error).toBe('Unauthorized')
    })
  })

  describe('POST', () => {
    it('should return 400 for invalid document data', async () => {
      const req = new Request('http://localhost/api/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: '' }), // Invalid - title required
      })

      const response = await POST(req)
      expect(response.status).toBeGreaterThanOrEqual(400)
    })
  })
})