-- =====================================================================
-- 011 — 회사 공통 기억 (모든 Postgres에서 동작)
-- 대표가 알려 준 선호·사실, 결재 결정, 끝난 일의 요약을 회사(테넌트)별로 쌓고
-- 팀장·팀원이 일할 때 관련 있는 것만 골라 읽는다.
-- 의미 검색(pgvector)은 012에서 더한다. 없으면 글자 겹침으로 찾는다.
-- =====================================================================
CREATE TABLE IF NOT EXISTS tenant_memories (
  id          bigserial PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  scope       text NOT NULL DEFAULT 'org',
  content     text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE tenant_memories
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'note',
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS task_id uuid REFERENCES tasks(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS uses int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_used_at timestamptz;

ALTER TABLE tenant_memories DROP CONSTRAINT IF EXISTS tenant_memories_kind_check;
ALTER TABLE tenant_memories ADD CONSTRAINT tenant_memories_kind_check
  CHECK (kind IN ('preference', 'fact', 'decision', 'result', 'note'));
ALTER TABLE tenant_memories DROP CONSTRAINT IF EXISTS tenant_memories_source_check;
ALTER TABLE tenant_memories ADD CONSTRAINT tenant_memories_source_check
  CHECK (source IN ('user', 'lead', 'system'));
ALTER TABLE tenant_memories DROP CONSTRAINT IF EXISTS tenant_memories_content_check;
ALTER TABLE tenant_memories ADD CONSTRAINT tenant_memories_content_check
  CHECK (length(content) BETWEEN 1 AND 1000);
ALTER TABLE tenant_memories DROP CONSTRAINT IF EXISTS tenant_memories_scope_check;
ALTER TABLE tenant_memories ADD CONSTRAINT tenant_memories_scope_check
  CHECK (scope = 'org' OR scope ~ '^bot:[0-9a-f-]{36}$');

CREATE INDEX IF NOT EXISTS tenant_memories_tenant_id_scope_idx ON tenant_memories (tenant_id, scope);
CREATE INDEX IF NOT EXISTS tenant_memories_recent ON tenant_memories (tenant_id, created_at DESC);

ALTER TABLE tenant_memories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON tenant_memories;
CREATE POLICY tenant_isolation ON tenant_memories
  USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_memories TO orchestra_app;
GRANT USAGE ON SEQUENCE tenant_memories_id_seq TO orchestra_app;

-- 기억이 끝없이 늘지 않게: 회사당 500개. 넘으면 고정하지 않은 가장 오래된 것부터 지운다.
CREATE OR REPLACE FUNCTION trim_tenant_memories() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM tenant_memories WHERE id IN (
    SELECT id FROM tenant_memories
     WHERE tenant_id = NEW.tenant_id AND NOT pinned
     ORDER BY created_at DESC, id DESC OFFSET 500);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS tenant_memories_trim ON tenant_memories;
CREATE TRIGGER tenant_memories_trim AFTER INSERT ON tenant_memories
  FOR EACH ROW EXECUTE FUNCTION trim_tenant_memories();

-- 고정 기억은 20개까지 (모든 일에 항상 들어가므로 비용이 늘지 않게)
CREATE OR REPLACE FUNCTION limit_pinned_memories() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  IF NOT NEW.pinned THEN RETURN NEW; END IF;
  SELECT count(*) INTO n FROM tenant_memories WHERE tenant_id = NEW.tenant_id AND pinned AND id <> NEW.id;
  IF n >= 20 THEN
    RAISE EXCEPTION 'MEMORY_LIMIT: 고정 기억은 20개까지예요' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tenant_memories_pin_limit ON tenant_memories;
CREATE TRIGGER tenant_memories_pin_limit BEFORE INSERT OR UPDATE OF pinned ON tenant_memories
  FOR EACH ROW EXECUTE FUNCTION limit_pinned_memories();

-- 팀원별 '덧붙인 지시' (SOUL.md 끝에 붙는다. 대표가 직접 고칠 수 있는 부분)
ALTER TABLE manager_bots ADD COLUMN IF NOT EXISTS soul_extra text NOT NULL DEFAULT '';
ALTER TABLE manager_bots DROP CONSTRAINT IF EXISTS manager_bots_soul_extra_check;
ALTER TABLE manager_bots ADD CONSTRAINT manager_bots_soul_extra_check CHECK (length(soul_extra) <= 1500);
