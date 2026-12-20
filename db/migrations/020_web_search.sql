-- =====================================================================
-- 020 — 웹 검색 (v1.5): 팀원이 인터넷에서 찾아보고 사이트를 읽는다
-- 기본은 함께 설치되는 무료 검색기(SearXNG). 대표가 원하면 Tavily·Brave 키를 넣어 더 안정적으로.
-- 키는 APP_SECRET으로 잠가서 저장한다. 하루 검색 횟수는 web_lookups로 센다.
-- =====================================================================
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS web_search boolean NOT NULL DEFAULT true;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS web_provider text NOT NULL DEFAULT 'auto';
ALTER TABLE tenants DROP CONSTRAINT IF EXISTS tenants_web_provider_check;
ALTER TABLE tenants ADD CONSTRAINT tenants_web_provider_check CHECK (web_provider IN ('auto', 'tavily', 'brave'));
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS web_key_sealed text;

CREATE TABLE IF NOT EXISTS web_lookups (
  id          bigserial PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('search', 'read')),
  target      text NOT NULL CHECK (length(target) <= 500),   -- 검색어 또는 주소
  task_id     uuid REFERENCES tasks(id) ON DELETE SET NULL,
  ok          boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS web_lookups_tenant_day ON web_lookups (tenant_id, created_at);
ALTER TABLE web_lookups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON web_lookups;
CREATE POLICY tenant_isolation ON web_lookups USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, DELETE ON web_lookups TO orchestra_app;
GRANT USAGE ON SEQUENCE web_lookups_id_seq TO orchestra_app;
