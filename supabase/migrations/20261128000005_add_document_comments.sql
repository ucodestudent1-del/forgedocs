-- up ---
-- Document comments and mentions (P2-2)
-- Migration: 20261128000005_add_document_comments

CREATE TABLE IF NOT EXISTS document_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  position JSONB NOT NULL DEFAULT '{}'::jsonb,
  parent_id UUID REFERENCES document_comments(id) ON DELETE CASCADE,
  resolved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS comment_mentions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id UUID NOT NULL REFERENCES document_comments(id) ON DELETE CASCADE,
  mentioned_user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (comment_id, mentioned_user_id)
);

CREATE INDEX IF NOT EXISTS idx_document_comments_document_id ON document_comments(document_id);
CREATE INDEX IF NOT EXISTS idx_document_comments_parent_id ON document_comments(parent_id);
CREATE INDEX IF NOT EXISTS idx_document_comments_resolved ON document_comments(resolved);
CREATE INDEX IF NOT EXISTS idx_comment_mentions_comment_id ON comment_mentions(comment_id);
CREATE INDEX IF NOT EXISTS idx_comment_mentions_mentioned_user ON comment_mentions(mentioned_user_id);

ALTER TABLE document_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE comment_mentions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view comments on accessible documents" ON document_comments
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM documents WHERE id = document_comments.document_id AND user_id = auth.uid())
  );

CREATE POLICY "Users can create comments on accessible documents" ON document_comments
  FOR INSERT WITH CHECK (
    auth.uid() = author_id AND
    EXISTS (SELECT 1 FROM documents WHERE id = document_comments.document_id AND user_id = auth.uid())
  );

CREATE POLICY "Users can update own comments" ON document_comments
  FOR UPDATE USING (auth.uid() = author_id);

CREATE POLICY "Users can delete own comments" ON document_comments
  FOR DELETE USING (auth.uid() = author_id);

CREATE POLICY "Users can view mentions on accessible documents" ON comment_mentions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM document_comments dc
      JOIN documents d ON d.id = dc.document_id
      WHERE dc.id = comment_mentions.comment_id AND d.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can create mentions" ON comment_mentions
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM document_comments dc
      WHERE dc.id = comment_mentions.comment_id AND dc.author_id = auth.uid()
    )
  );

-- down ---
DROP POLICY IF EXISTS "Users can create mentions" ON comment_mentions;
DROP POLICY IF EXISTS "Users can view mentions on accessible documents" ON comment_mentions;
DROP POLICY IF EXISTS "Users can delete own comments" ON document_comments;
DROP POLICY IF EXISTS "Users can update own comments" ON document_comments;
DROP POLICY IF EXISTS "Users can create comments on accessible documents" ON document_comments;
DROP POLICY IF EXISTS "Users can view comments on accessible documents" ON document_comments;
DROP INDEX IF EXISTS idx_comment_mentions_mentioned_user;
DROP INDEX IF EXISTS idx_comment_mentions_comment_id;
DROP INDEX IF EXISTS idx_document_comments_resolved;
DROP INDEX IF EXISTS idx_document_comments_parent_id;
DROP INDEX IF EXISTS idx_document_comments_document_id;
DROP TABLE IF EXISTS comment_mentions;
DROP TABLE IF EXISTS document_comments;
