-- =====================================================================
-- 012 — 회사 기억 의미 검색 (pgvector가 있는 Postgres에서만)
-- 임베딩은 768차원 (제미나이 gemini-embedding-001 을 768로 줄여 받음, Ollama nomic-embed-text 도 768).
-- 임베딩을 못 만들면 embedding 은 비어 있고, 그 기억은 글자 겹침 검색으로 찾는다.
-- =====================================================================
-- @requires-extension vector
CREATE EXTENSION IF NOT EXISTS vector;
DROP INDEX IF EXISTS tenant_memories_embedding_idx;
ALTER TABLE tenant_memories DROP COLUMN IF EXISTS embedding;
ALTER TABLE tenant_memories ADD COLUMN embedding vector(768);
CREATE INDEX tenant_memories_embedding_idx ON tenant_memories USING hnsw (embedding vector_cosine_ops);
