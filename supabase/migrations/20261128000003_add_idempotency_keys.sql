-- Idempotency keys table for API request deduplication
CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  response_body TEXT,
  status_code INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_user_id ON idempotency_keys(user_id);
CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expires_at ON idempotency_keys(expires_at);

-- Enable RLS
ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;

-- Users can only see their own idempotency keys
CREATE POLICY "Users can view own idempotency keys" ON idempotency_keys
  FOR SELECT USING (auth.uid() = user_id);

-- Service role can manage all keys
CREATE POLICY "Service role can manage idempotency keys" ON idempotency_keys
  FOR ALL USING (auth.role() = 'service_role');

-- Auto-cleanup expired keys (run via pg_cron or scheduled job)
-- DELETE FROM idempotency_keys WHERE expires_at < NOW();