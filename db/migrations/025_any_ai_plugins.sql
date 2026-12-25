-- =====================================================================
-- 025 — 어떤 AI든 여러 개 연결 + 플러그인(외부 도구) (v2.2)
-- ai_connections.slot: 'custom'(OpenAI 호환)을 주소마다 하나씩 여러 개 둘 수 있게 하는 이름표
-- ai_connections.paid: 돈이 드는 키. 무료 AI를 먼저 쓰고 모자랄 때만 쓴다
-- plugins: 캔바·노션·위키 폴더처럼 팀이 일할 때 쓰는 외부 도구 (MCP). 비밀(토큰)은 잠가서 저장한다
-- =====================================================================
ALTER TABLE ai_connections ADD COLUMN IF NOT EXISTS slot text NOT NULL DEFAULT '' CHECK (length(slot) <= 200);
ALTER TABLE ai_connections ADD COLUMN IF NOT EXISTS label text NOT NULL DEFAULT '' CHECK (length(label) <= 60);
ALTER TABLE ai_connections ADD COLUMN IF NOT EXISTS paid boolean NOT NULL DEFAULT false;
UPDATE ai_connections SET slot = left(base_url, 200) WHERE provider = 'custom' AND slot = '' AND base_url IS NOT NULL;
ALTER TABLE ai_connections DROP CONSTRAINT IF EXISTS ai_connections_tenant_id_provider_key;
ALTER TABLE ai_connections DROP CONSTRAINT IF EXISTS ai_connections_slot_key;
ALTER TABLE ai_connections ADD CONSTRAINT ai_connections_slot_key UNIQUE (tenant_id, provider, slot);

CREATE OR REPLACE FUNCTION project_create(p_token_hash text, p_name text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid; src uuid; tid uuid;
BEGIN
  SELECT user_id, tenant_id INTO uid, src FROM auth_sessions WHERE token_hash = p_token_hash AND expires_at > now();
  IF uid IS NULL THEN RAISE EXCEPTION 'NO_SESSION'; END IF;
  SELECT t.id INTO tid FROM tenants t JOIN memberships m ON m.tenant_id = t.id AND m.user_id = uid AND m.role = 'owner'
   WHERE t.goal = '' AND NOT EXISTS (SELECT 1 FROM manager_bots b WHERE b.tenant_id = t.id)
     AND NOT EXISTS (SELECT 1 FROM onboarding_sessions o WHERE o.tenant_id = t.id)
     AND NOT EXISTS (SELECT 1 FROM tenant_files f WHERE f.tenant_id = t.id) LIMIT 1;
  IF tid IS NOT NULL THEN PERFORM project_open(p_token_hash, tid); RETURN tid; END IF;
  IF (SELECT count(*) FROM memberships WHERE user_id = uid) >= 50 THEN RAISE EXCEPTION 'PLAN_LIMIT: 프로젝트는 50개까지 만들 수 있어요'; END IF;
  -- 지금 프로젝트에 연결한 AI가 없으면, AI가 있는 가장 최근 프로젝트에서 이어받는다
  IF src IS NULL OR NOT EXISTS (SELECT 1 FROM ai_connections WHERE tenant_id = src) THEN
    SELECT t.id INTO src FROM tenants t JOIN memberships m ON m.tenant_id = t.id AND m.user_id = uid
     ORDER BY EXISTS (SELECT 1 FROM ai_connections a WHERE a.tenant_id = t.id) DESC, t.last_opened_at DESC LIMIT 1;
  END IF;
  tid := create_workspace(p_token_hash, p_name, 'company');
  IF src IS NOT NULL THEN
    UPDATE tenants n SET language = o.language, owner_profile = o.owner_profile FROM tenants o WHERE n.id = tid AND o.id = src;
    INSERT INTO ai_connections (tenant_id, provider, slot, label, paid, base_url, key_enc, key_hint, models, priority, enabled, last_error, last_ok_at)
      SELECT tid, provider, slot, label, paid, base_url, key_enc, key_hint, models, priority, enabled, last_error, last_ok_at FROM ai_connections WHERE tenant_id = src;
    INSERT INTO ui_translations (tenant_id, lang, dict, keys) SELECT tid, lang, dict, keys FROM ui_translations WHERE tenant_id = src;
  END IF;
  RETURN tid;
END $$;

CREATE OR REPLACE FUNCTION project_share_ai(p_token_hash text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid; src uuid;
BEGIN
  SELECT user_id, tenant_id INTO uid, src FROM auth_sessions WHERE token_hash = p_token_hash AND expires_at > now();
  IF uid IS NULL OR src IS NULL OR project_member(p_token_hash, src, true) IS NULL THEN RETURN; END IF;
  DELETE FROM ai_connections c USING memberships m WHERE m.user_id = uid AND m.role = 'owner' AND m.tenant_id = c.tenant_id AND c.tenant_id <> src
     AND NOT EXISTS (SELECT 1 FROM ai_connections o WHERE o.tenant_id = src AND o.provider = c.provider AND o.slot = c.slot);
  INSERT INTO ai_connections (tenant_id, provider, slot, label, paid, base_url, key_enc, key_hint, models, priority, enabled, last_error, last_ok_at)
    SELECT m.tenant_id, o.provider, o.slot, o.label, o.paid, o.base_url, o.key_enc, o.key_hint, o.models, o.priority, o.enabled, o.last_error, o.last_ok_at
      FROM ai_connections o JOIN memberships m ON m.user_id = uid AND m.role = 'owner' AND m.tenant_id <> src WHERE o.tenant_id = src
  ON CONFLICT (tenant_id, provider, slot) DO UPDATE SET label = EXCLUDED.label, paid = EXCLUDED.paid, base_url = EXCLUDED.base_url, key_enc = EXCLUDED.key_enc, key_hint = EXCLUDED.key_hint,
    models = EXCLUDED.models, priority = EXCLUDED.priority, enabled = EXCLUDED.enabled, last_error = EXCLUDED.last_error, last_ok_at = EXCLUDED.last_ok_at;
END $$;

CREATE TABLE IF NOT EXISTS plugins (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  kind        text NOT NULL CHECK (kind IN ('remote', 'local', 'folder')),  -- 인터넷 주소 · 내 컴퓨터 프로그램 · 내 컴퓨터 폴더
  config      jsonb NOT NULL DEFAULT '{}'::jsonb,       -- {url} · {command, args} · {path}
  secret_enc  text,                                      -- 잠근 비밀: 토큰, 로그인 정보
  tools       jsonb NOT NULL DEFAULT '[]'::jsonb,       -- [{name, description, schema, write}]
  write_mode  text NOT NULL DEFAULT 'ask' CHECK (write_mode IN ('off', 'ask', 'auto')),  -- 만들기·바꾸기: 안 함 · 결재 · 바로
  status      text NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'login', 'error')),
  enabled     boolean NOT NULL DEFAULT true,
  last_error  text,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);
ALTER TABLE plugins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON plugins;
CREATE POLICY tenant_isolation ON plugins USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON plugins TO orchestra_app;

-- 플러그인으로 바깥에 무언가를 만들거나 바꾸는 일도 결재를 받는다
ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_kind_check;
ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_kind_check CHECK (kind IN
  ('code_merge', 'production_deploy', 'external_email', 'payment', 'bot_termination', 'certificate_issue', 'org_change', 'plugin_action'));

-- 플러그인 실행만 반려하면, 바깥에는 아무것도 하지 않고 결과물은 완료로 남긴다
CREATE OR REPLACE FUNCTION enforce_task_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE ok boolean;
BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  ok := CASE OLD.status
    WHEN 'queued'            THEN NEW.status IN ('in_progress', 'failed', 'cancelled')
    WHEN 'in_progress'       THEN NEW.status IN ('in_review', 'queued', 'failed', 'cancelled')
    WHEN 'in_review'         THEN NEW.status IN ('queued', 'awaiting_approval', 'done', 'failed', 'cancelled')
    WHEN 'awaiting_approval' THEN NEW.status IN ('done', 'queued', 'failed', 'cancelled')
    WHEN 'failed'            THEN NEW.status IN ('queued', 'cancelled')
    WHEN 'cancelled'         THEN NEW.status IN ('queued')
    ELSE false
  END;
  IF NOT ok THEN
    RAISE EXCEPTION 'STATE_RULE: 작업 상태를 %에서 %(으)로 바꿀 수 없어요', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'in_review' AND NEW.status IN ('done', 'awaiting_approval')
     AND (NEW.reviewer_bot_id IS NULL OR NEW.reviewer_bot_id = NEW.owner_bot_id) THEN
    RAISE EXCEPTION 'REVIEW_RULE: 만든 사람과 다른 사람이 확인해야 끝낼 수 있어요'
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'awaiting_approval' AND NEW.status = 'done' AND NOT EXISTS (
       SELECT 1 FROM approval_requests WHERE task_id = NEW.id AND (status = 'approved' OR (status = 'rejected' AND kind = 'plugin_action'))) THEN
    RAISE EXCEPTION 'APPROVAL_RULE: 대표 결재 없이 실행할 수 없어요'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
