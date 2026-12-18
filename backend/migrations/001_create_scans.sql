CREATE TABLE IF NOT EXISTS scans (
  id UUID PRIMARY KEY,
  url TEXT NOT NULL,
  title TEXT,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  progress SMALLINT NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  created_at TIMESTAMPTZ NOT NULL,
  duration_ms INTEGER,
  issues JSONB NOT NULL DEFAULT '[]'::jsonb,
  logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  error TEXT
);

CREATE INDEX IF NOT EXISTS scans_created_at_idx ON scans (created_at DESC);
