-- v2.1 프로젝트: 한 사람이 프로젝트를 여러 개 (프로젝트 1개 = 테넌트 1개, 그래서 자료는 지금처럼 RLS로 서로 안 섞인다)
ALTER TABLE tenants DROP CONSTRAINT IF EXISTS tenants_kind_check;
ALTER TABLE tenants ADD CONSTRAINT tenants_kind_check CHECK (kind IN ('company', 'university', 'teamwork', 'studio', 'community', 'personal'));
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS goal text NOT NULL DEFAULT '';
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS last_opened_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE tenants ALTER COLUMN language SET DEFAULT 'en';

-- 이 열쇠(세션)의 주인이 이 프로젝트의 구성원인지 확인하고 사용자 번호를 돌려준다
CREATE OR REPLACE FUNCTION project_member(p_token_hash text, p_tenant uuid, p_owner boolean DEFAULT false) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.user_id FROM auth_sessions s JOIN memberships m ON m.user_id = s.user_id AND m.tenant_id = p_tenant
   WHERE s.token_hash = p_token_hash AND s.expires_at > now() AND (NOT p_owner OR m.role = 'owner')
$$;

-- 내 프로젝트 목록 (진행 상황 숫자까지 한 번에)
CREATE OR REPLACE FUNCTION project_list(p_token_hash text)
RETURNS TABLE (id uuid, name text, kind text, goal text, created_at timestamptz, last_opened_at timestamptz, current boolean, ready boolean,
               lead text, lead_avatar int, members int, open_tasks int, done_tasks int, approvals int, last_activity timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, t.name, t.kind, t.goal, t.created_at, t.last_opened_at, COALESCE(t.id = s.tenant_id, false), l.id IS NOT NULL, l.name, l.avatar,
         (SELECT count(*)::int FROM manager_bots b WHERE b.tenant_id = t.id AND b.status = 'active' AND b.role = 'member'),
         (SELECT count(*)::int FROM tasks k WHERE k.tenant_id = t.id AND k.status IN ('queued', 'in_progress', 'in_review', 'awaiting_approval')),
         (SELECT count(*)::int FROM tasks k WHERE k.tenant_id = t.id AND k.status = 'done'),
         (SELECT count(*)::int FROM approval_requests a WHERE a.tenant_id = t.id AND a.status = 'pending'),
         GREATEST(t.last_opened_at, (SELECT max(g.created_at) FROM activity_log g WHERE g.tenant_id = t.id))
    FROM auth_sessions s JOIN memberships m ON m.user_id = s.user_id JOIN tenants t ON t.id = m.tenant_id
    LEFT JOIN manager_bots l ON l.tenant_id = t.id AND l.role = 'lead' AND l.status = 'active'
   WHERE s.token_hash = p_token_hash AND s.expires_at > now()
   ORDER BY 15 DESC
$$;

-- 프로젝트 열기: 이 세션이 앞으로 볼 프로젝트를 바꾼다
CREATE OR REPLACE FUNCTION project_open(p_token_hash text, p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF project_member(p_token_hash, p_tenant) IS NULL THEN RETURN false; END IF;
  UPDATE auth_sessions SET tenant_id = p_tenant WHERE token_hash = p_token_hash;
  UPDATE tenants SET last_opened_at = now() WHERE id = p_tenant;
  RETURN true;
END $$;

-- 새 프로젝트: 아직 팀을 안 만든 빈 프로젝트가 있으면 그것을 다시 쓰고, 연결한 AI와 내 정보·언어는 지금 프로젝트에서 이어받는다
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
    INSERT INTO ai_connections (tenant_id, provider, base_url, key_enc, key_hint, models, priority, enabled, last_error, last_ok_at)
      SELECT tid, provider, base_url, key_enc, key_hint, models, priority, enabled, last_error, last_ok_at FROM ai_connections WHERE tenant_id = src;
    INSERT INTO ui_translations (tenant_id, lang, dict, keys) SELECT tid, lang, dict, keys FROM ui_translations WHERE tenant_id = src;
  END IF;
  RETURN tid;
END $$;

-- AI 연결은 내 프로젝트 모두가 함께 쓴다: 한 프로젝트에서 바꾸면 내가 주인인 다른 프로젝트에도 똑같이 맞춘다
CREATE OR REPLACE FUNCTION project_share_ai(p_token_hash text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid; src uuid;
BEGIN
  SELECT user_id, tenant_id INTO uid, src FROM auth_sessions WHERE token_hash = p_token_hash AND expires_at > now();
  IF uid IS NULL OR src IS NULL OR project_member(p_token_hash, src, true) IS NULL THEN RETURN; END IF;
  DELETE FROM ai_connections c USING memberships m WHERE m.user_id = uid AND m.role = 'owner' AND m.tenant_id = c.tenant_id AND c.tenant_id <> src
     AND NOT EXISTS (SELECT 1 FROM ai_connections o WHERE o.tenant_id = src AND o.provider = c.provider);
  INSERT INTO ai_connections (tenant_id, provider, base_url, key_enc, key_hint, models, priority, enabled, last_error, last_ok_at)
    SELECT m.tenant_id, o.provider, o.base_url, o.key_enc, o.key_hint, o.models, o.priority, o.enabled, o.last_error, o.last_ok_at
      FROM ai_connections o JOIN memberships m ON m.user_id = uid AND m.role = 'owner' AND m.tenant_id <> src WHERE o.tenant_id = src
  ON CONFLICT (tenant_id, provider) DO UPDATE SET base_url = EXCLUDED.base_url, key_enc = EXCLUDED.key_enc, key_hint = EXCLUDED.key_hint,
    models = EXCLUDED.models, priority = EXCLUDED.priority, enabled = EXCLUDED.enabled, last_error = EXCLUDED.last_error, last_ok_at = EXCLUDED.last_ok_at;
END $$;

-- 프로젝트 지우기: 그 안의 팀·대화·작업·결과물·파일이 모두 지워진다 (되돌릴 수 없음). 주인만 할 수 있다.
CREATE OR REPLACE FUNCTION project_delete(p_token_hash text, p_tenant uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := project_member(p_token_hash, p_tenant, true);
BEGIN
  IF uid IS NULL THEN RETURN false; END IF;
  UPDATE auth_sessions SET tenant_id = NULL WHERE tenant_id = p_tenant;
  DELETE FROM tenants WHERE id = p_tenant;
  UPDATE auth_sessions s SET tenant_id = (SELECT m.tenant_id FROM memberships m JOIN tenants t ON t.id = m.tenant_id WHERE m.user_id = s.user_id ORDER BY t.last_opened_at DESC LIMIT 1)
   WHERE s.token_hash = p_token_hash AND s.tenant_id IS NULL;
  RETURN true;
END $$;

-- 새로 시작: 대화·작업·결과물·회의·반복 업무·일정·기억을 비운다. 팀, 안전 설정, 연결한 AI, 올린 파일은 남는다.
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
  UPDATE manager_bots SET activity = 'idle', activity_label = NULL, activity_target = NULL, activity_at = now()
   WHERE tenant_id = p_tenant AND status = 'active' AND activity <> 'offline';
  RETURN true;
END $$;

-- 로그인 없는 설치형(내 컴퓨터 전용): 이 컴퓨터의 주인을 한 명으로 보고 바로 연다.
-- 예전에 로그인해서 쓰던 데이터가 있으면 그 계정(프로젝트가 가장 많은 사람)을 주인으로 삼고, 이 컴퓨터의 프로젝트를 모두 이어받는다.
CREATE OR REPLACE FUNCTION local_open(p_token_hash text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid; tid uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(7210001);
  IF EXISTS (SELECT 1 FROM auth_sessions WHERE token_hash = p_token_hash) THEN RETURN; END IF;
  SELECT u.id INTO uid FROM users u ORDER BY (SELECT count(*) FROM memberships m WHERE m.user_id = u.id) DESC, u.created_at LIMIT 1;
  IF uid IS NULL THEN INSERT INTO users (email, display_name) VALUES ('owner@local', '') RETURNING id INTO uid; END IF;
  INSERT INTO memberships (tenant_id, user_id, role) SELECT t.id, uid, 'owner' FROM tenants t
    ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = 'owner';
  SELECT t.id INTO tid FROM tenants t ORDER BY EXISTS (SELECT 1 FROM manager_bots b WHERE b.tenant_id = t.id) DESC, (SELECT max(g.created_at) FROM activity_log g WHERE g.tenant_id = t.id) DESC NULLS LAST LIMIT 1;
  INSERT INTO auth_sessions (token_hash, user_id, tenant_id, expires_at) VALUES (p_token_hash, uid, tid, now() + interval '100 years');
END $$;

REVOKE ALL ON FUNCTION project_member(text, uuid, boolean), project_list(text), project_open(text, uuid), project_create(text, text), project_share_ai(text),
  project_delete(text, uuid), project_reset(text, uuid), local_open(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION project_list(text), project_open(text, uuid), project_create(text, text), project_share_ai(text),
  project_delete(text, uuid), project_reset(text, uuid), local_open(text) TO orchestra_app;
