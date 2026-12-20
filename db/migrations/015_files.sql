-- =====================================================================
-- 015 — 참고 파일 (v1.3)
-- 대표가 올린 자료(PDF·워드·엑셀·한글 hwpx·글 파일)를 회사별로 보관한다.
-- 올릴 때 글자를 뽑아 text 에 넣어 두고, 팀이 일할 때마다 모든 파일을 참고한다.
-- =====================================================================
CREATE TABLE IF NOT EXISTS tenant_files (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  mime        text NOT NULL DEFAULT 'application/octet-stream',
  size        int  NOT NULL CHECK (size >= 0),
  data        bytea NOT NULL,                -- 원본 (내려받기용)
  text        text NOT NULL DEFAULT '',      -- 뽑아 둔 글자 (AI가 읽는 것)
  note        text,                          -- 글자를 못 뽑았을 때 이유
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tenant_files_tenant_idx ON tenant_files (tenant_id, created_at);

ALTER TABLE tenant_files ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON tenant_files;
CREATE POLICY tenant_isolation ON tenant_files
  USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_files TO orchestra_app;

-- 대화에서 고른 파일 (그 일에서 '특히 봐야 할' 파일. 다른 파일도 모두 참고한다)
ALTER TABLE bot_messages ADD COLUMN IF NOT EXISTS file_ids uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS file_ids uuid[] NOT NULL DEFAULT '{}';
