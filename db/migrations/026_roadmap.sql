-- =====================================================================
-- 026 — 로드맵, 매주 제안, 빠진 것 점검, 목표 숫자 (v2.2)
-- 단계(이름, 다음으로 넘어갈 조건)는 tenants.guide.stages 에 두고, 할 일은 suggestions.phase 로 단계와 이어진다
-- =====================================================================
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS office_design text NOT NULL DEFAULT 'basic'; -- 오피스 디자인
CREATE TABLE IF NOT EXISTS checks (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  seq        int  NOT NULL DEFAULT 0,
  title      text NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
  why        text NOT NULL DEFAULT '',
  stage      text NOT NULL DEFAULT '',
  must       boolean NOT NULL DEFAULT false,      -- 빠뜨리면 큰 문제가 되는 것 (신고, 허가, 안전)
  where_to   text NOT NULL DEFAULT '',            -- 어디에서 확인하거나 처리하는지
  url        text NOT NULL DEFAULT '',
  state      text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'done', 'na')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, title)
);
CREATE TABLE IF NOT EXISTS metrics (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  seq        int  NOT NULL DEFAULT 0,
  name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  unit       text NOT NULL DEFAULT '',
  better     text NOT NULL DEFAULT 'up' CHECK (better IN ('up', 'down')),
  every      text NOT NULL DEFAULT 'week' CHECK (every IN ('week', 'month')),
  target     numeric,
  due        date,
  guide      text NOT NULL DEFAULT '',            -- 어떻게 보는 숫자인지, 낮으면 무엇부터 의심할지
  low        text NOT NULL DEFAULT '',            -- 뒤처질 때 팀에게 맡길 부탁 글
  told_at    timestamptz,                         -- 뒤처졌다고 마지막으로 알린 때
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);
CREATE TABLE IF NOT EXISTS metric_entries (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  metric_id  uuid NOT NULL REFERENCES metrics(id) ON DELETE CASCADE,
  at         date NOT NULL,
  value      numeric NOT NULL,
  UNIQUE (metric_id, at)
);
CREATE INDEX IF NOT EXISTS checks_tenant ON checks (tenant_id, seq);
CREATE INDEX IF NOT EXISTS metrics_tenant ON metrics (tenant_id, seq);
CREATE INDEX IF NOT EXISTS metric_entries_metric ON metric_entries (metric_id, at);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['checks', 'metrics', 'metric_entries'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO orchestra_app', t);
  END LOOP;
END $$;

-- 팀장이 스스로 하는 점검과 매주 제안. 최근 2주 안에 연 프로젝트만 (안 쓰는 프로젝트가 AI를 쓰지 않게)
--  매주: 지난 제안에서 7일이 지났으면 '이번 주 할 일'
--  하루: 마지막 점검 뒤에 끝낸 일이 있고 20시간이 지났으면 점검 / 하루가 지나도록 시작을 안 했으면 한 번만
CREATE OR REPLACE FUNCTION fire_guide_checks() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  WITH due AS (
    SELECT t.id, COALESCE((t.guide->>'week_at')::timestamptz, t.created_at) < now() - interval '7 days' AS week
      FROM tenants t
     WHERE t.guide IS NOT NULL AND COALESCE(t.guide->>'auto', 'true') <> 'false' AND t.last_opened_at > now() - interval '14 days'
       AND EXISTS (SELECT 1 FROM manager_bots b WHERE b.tenant_id = t.id AND b.role = 'lead' AND b.status = 'active')
       AND EXISTS (SELECT 1 FROM suggestions s WHERE s.tenant_id = t.id)
       AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.tenant_id = t.id AND j.type IN ('guide.plan', 'guide.check', 'guide.week') AND j.status IN ('queued', 'running'))
       AND (COALESCE((t.guide->>'week_at')::timestamptz, t.created_at) < now() - interval '7 days'
         OR (COALESCE((t.guide->>'checked_at')::timestamptz, t.created_at) < now() - interval '20 hours'
             AND CASE WHEN EXISTS (SELECT 1 FROM tasks k WHERE k.tenant_id = t.id AND k.source <> 'meeting')
                 THEN EXISTS (SELECT 1 FROM tasks k WHERE k.tenant_id = t.id AND k.source <> 'meeting' AND k.status = 'done' AND k.updated_at > COALESCE((t.guide->>'checked_at')::timestamptz, t.created_at))
                 ELSE t.guide->>'checked_at' IS NULL END))
     FOR UPDATE OF t SKIP LOCKED
  ), mark AS (
    UPDATE tenants t SET guide = t.guide || jsonb_build_object('checked_at', now()::text) || CASE WHEN due.week THEN jsonb_build_object('week_at', now()::text) ELSE '{}'::jsonb END
      FROM due WHERE t.id = due.id RETURNING t.id, due.week
  )
  INSERT INTO jobs (tenant_id, type, payload) SELECT id, CASE WHEN week THEN 'guide.week' ELSE 'guide.check' END, '{}'::jsonb FROM mark;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION fire_guide_checks() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fire_guide_checks() TO orchestra_app;

-- 새로 시작: 로드맵도 처음으로
CREATE OR REPLACE FUNCTION project_reset(p_token_hash text, p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF project_member(p_token_hash, p_tenant, true) IS NULL THEN RETURN false; END IF;
  DELETE FROM jobs WHERE tenant_id = p_tenant;
  DELETE FROM meetings WHERE tenant_id = p_tenant;
  DELETE FROM routines WHERE tenant_id = p_tenant;
  DELETE FROM approval_requests WHERE tenant_id = p_tenant;
  DELETE FROM bot_messages WHERE tenant_id = p_tenant;
  DELETE FROM deliverables WHERE tenant_id = p_tenant;
  DELETE FROM projects WHERE tenant_id = p_tenant; -- 작업·세션·넘기기 기록은 함께 지워진다
  DELETE FROM calendar_events WHERE tenant_id = p_tenant;
  DELETE FROM tenant_memories WHERE tenant_id = p_tenant;
  DELETE FROM activity_log WHERE tenant_id = p_tenant;
  -- 로드맵: 할 일과 점검 항목, 목표는 남기고 진행 표시와 적은 숫자만 지운다
  UPDATE suggestions SET task_id = NULL, started_at = NULL, hidden = false WHERE tenant_id = p_tenant;
  UPDATE checks SET state = 'open' WHERE tenant_id = p_tenant;
  DELETE FROM metric_entries WHERE tenant_id = p_tenant;
  UPDATE tenants SET guide = guide - 'checked_at' - 'checked_done' - 'week_at' WHERE id = p_tenant AND guide IS NOT NULL;
  UPDATE manager_bots SET activity = 'idle', activity_label = NULL, activity_target = NULL, activity_at = now()
   WHERE tenant_id = p_tenant AND status = 'active' AND activity <> 'offline';
  RETURN true;
END $$;
