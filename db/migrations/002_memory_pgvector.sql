-- =====================================================================
-- 002 — 테넌트별 공통 메모리 (pgvector)
-- 팀장 봇들이 "이 회사의 목표/선호/과거 결정"을 의미 검색으로 찾아 쓰는 기억 저장소.
-- pgvector 확장이 없는 Postgres에서는 scripts/migrate.mjs가 이 파일을 건너뛴다.
-- =====================================================================
-- @requires-extension vector
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS tenant_memories (
  id          bigserial PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  scope       text NOT NULL DEFAULT 'org',            -- 'org' 공통 | 'bot:<id>' 특정 팀장
  content     text NOT NULL,
  embedding   vector(1024),                            -- 임베딩 모델 차원에 맞춰 조정
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tenant_memories_tenant_id_scope_idx ON tenant_memories (tenant_id, scope);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenant_memories' AND column_name = 'embedding') THEN
    CREATE INDEX IF NOT EXISTS tenant_memories_embedding_idx ON tenant_memories USING hnsw (embedding vector_cosine_ops);
  END IF;
END $$;

ALTER TABLE tenant_memories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON tenant_memories;
CREATE POLICY tenant_isolation ON tenant_memories
  USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_memories TO orchestra_app;
GRANT USAGE ON SEQUENCE tenant_memories_id_seq TO orchestra_app;
