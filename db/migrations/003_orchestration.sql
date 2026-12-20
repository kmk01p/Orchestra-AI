-- =====================================================================
-- 003 — 로그인, 팀원(워커) 로봇, 아바타 상태, 1:1 대화, 산출물, 작업 큐
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 로그인 (이메일 + 비밀번호)
--    users/auth_sessions 는 테넌트 밖(전역) 테이블이라 앱이 직접 읽지 못하게 하고
--    아래 SECURITY DEFINER 함수로만 접근한다. (남의 이메일 목록을 읽을 수 없음)
-- ---------------------------------------------------------------------
ALTER TABLE users ADD COLUMN password_hash text, ADD COLUMN display_name text;
REVOKE SELECT ON users FROM orchestra_app;

CREATE TABLE auth_sessions (
  token_hash  text PRIMARY KEY,                       -- 쿠키 토큰의 SHA-256 (원문은 DB에 없음)
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id   uuid REFERENCES tenants(id) ON DELETE SET NULL,  -- 지금 보고 있는 워크스페이스
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL
);

CREATE OR REPLACE FUNCTION auth_signup(p_email text, p_hash text, p_name text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid;
BEGIN
  INSERT INTO users (email, password_hash, display_name) VALUES (lower(p_email), p_hash, p_name)
  ON CONFLICT (email) DO NOTHING RETURNING id INTO uid;
  RETURN uid;  -- 이미 있는 이메일이면 NULL
END $$;

CREATE OR REPLACE FUNCTION auth_password_hash(p_email text)
RETURNS TABLE (user_id uuid, password_hash text)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT id, password_hash FROM users WHERE email = lower(p_email)
$$;

CREATE OR REPLACE FUNCTION auth_create_session(p_token_hash text, p_user uuid, p_days int) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE tid uuid;
BEGIN
  SELECT tenant_id INTO tid FROM memberships WHERE user_id = p_user ORDER BY tenant_id LIMIT 1;
  INSERT INTO auth_sessions (token_hash, user_id, tenant_id, expires_at)
  VALUES (p_token_hash, p_user, tid, now() + make_interval(days => p_days));
END $$;

CREATE OR REPLACE FUNCTION auth_session(p_token_hash text)
RETURNS TABLE (user_id uuid, tenant_id uuid, email text, display_name text)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT s.user_id, s.tenant_id, u.email, u.display_name
    FROM auth_sessions s JOIN users u ON u.id = s.user_id
   WHERE s.token_hash = p_token_hash AND s.expires_at > now()
$$;

CREATE OR REPLACE FUNCTION auth_logout(p_token_hash text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM auth_sessions WHERE token_hash = p_token_hash
$$;

-- 워크스페이스 만들기: 로그인한 사용자를 owner로 연결하고, 세션이 그 워크스페이스를 보게 한다
DROP FUNCTION create_workspace(text, text, text, text);
CREATE OR REPLACE FUNCTION create_workspace(p_token_hash text, p_name text, p_kind text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid;
  tid uuid := gen_random_uuid();
  credits bigint;
BEGIN
  SELECT user_id INTO uid FROM auth_sessions WHERE token_hash = p_token_hash AND expires_at > now();
  IF uid IS NULL THEN RAISE EXCEPTION 'NO_SESSION'; END IF;
  INSERT INTO tenants (id, name, kind, plan_code) VALUES (tid, p_name, p_kind, 'trial');
  INSERT INTO memberships (tenant_id, user_id, role) VALUES (tid, uid, 'owner');
  SELECT monthly_credits INTO credits FROM plans WHERE code = 'trial';
  INSERT INTO credit_wallets (tenant_id, balance_credits) VALUES (tid, credits);
  INSERT INTO credit_ledger (tenant_id, delta, reason) VALUES (tid, credits, 'monthly_grant');
  UPDATE auth_sessions SET tenant_id = tid WHERE token_hash = p_token_hash;
  RETURN tid;
END $$;

REVOKE ALL ON FUNCTION auth_signup(text, text, text), auth_password_hash(text),
  auth_create_session(text, uuid, int), auth_session(text), auth_logout(text),
  create_workspace(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_signup(text, text, text), auth_password_hash(text),
  auth_create_session(text, uuid, int), auth_session(text), auth_logout(text),
  create_workspace(text, text, text) TO orchestra_app;

-- ---------------------------------------------------------------------
-- 2. 팀장 봇 확장: 아바타, 책상 위치, 실시간 상태(가상 오피스 연출용), 계약직 정보
-- ---------------------------------------------------------------------
ALTER TABLE manager_bots
  ADD COLUMN mission          text NOT NULL DEFAULT '',
  ADD COLUMN is_system        boolean NOT NULL DEFAULT false,   -- 아틀라스(인사 총괄)
  ADD COLUMN avatar           int NOT NULL DEFAULT 0,            -- 아바타 색/모양 번호
  ADD COLUMN desk             int NOT NULL DEFAULT 0,            -- 책상 자리 번호
  ADD COLUMN activity         text NOT NULL DEFAULT 'offline'
    CHECK (activity IN ('offline', 'arriving', 'idle', 'working', 'visiting', 'meeting', 'awaiting_approval', 'leaving')),
  ADD COLUMN activity_label   text,                              -- 말풍선/작업 레이블
  ADD COLUMN activity_target  uuid,                              -- 찾아가는 동료 봇
  ADD COLUMN activity_at      timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN contract_project text,
  ADD COLUMN contract_until   date;

-- 플랜 인원 제한에서 시스템 봇(아틀라스)은 제외
CREATE OR REPLACE FUNCTION enforce_manager_bot_limit() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE lim int; cnt int;
BEGIN
  IF NEW.status <> 'active' OR NEW.is_system THEN RETURN NEW; END IF;
  SELECT p.max_manager_bots INTO lim FROM tenants t JOIN plans p ON p.code = t.plan_code WHERE t.id = NEW.tenant_id;
  IF lim IS NULL THEN RETURN NEW; END IF;
  SELECT count(*) INTO cnt FROM manager_bots
   WHERE tenant_id = NEW.tenant_id AND status = 'active' AND NOT is_system AND id <> NEW.id;
  IF cnt >= lim THEN
    RAISE EXCEPTION 'PLAN_LIMIT: 현재 요금제는 팀장 봇을 최대 %명까지 둘 수 있습니다', lim USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- 팀원(실무 워커) 로봇: 팀장 산하에서 워커 세션을 실제로 수행하는 '페르소나 없는' 실무자
CREATE TABLE team_members (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  manager_bot_id  uuid NOT NULL REFERENCES manager_bots(id) ON DELETE CASCADE,
  name            text NOT NULL,
  role            text NOT NULL,
  model_tier      text NOT NULL CHECK (model_tier IN ('reasoning', 'coding', 'light')),
  avatar          int NOT NULL DEFAULT 0,
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 3. 작업/세션/결재 확장
-- ---------------------------------------------------------------------
ALTER TABLE tasks
  ADD COLUMN brief            text NOT NULL DEFAULT '',
  ADD COLUMN model_tier       text NOT NULL DEFAULT 'coding' CHECK (model_tier IN ('reasoning', 'coding', 'light')),
  ADD COLUMN approval_kind    text,      -- 사람 결재가 필요한 경우 그 종류
  ADD COLUMN approval_summary text,
  ADD COLUMN feedback         text;      -- 리뷰/반려 피드백 (다음 작성 세션에 전달)

ALTER TABLE worker_sessions
  ADD COLUMN member_id uuid REFERENCES team_members(id) ON DELETE SET NULL;

ALTER TABLE approval_requests ADD COLUMN decision_note text;

-- 산출물 (문서, 코드, 커리큘럼 등)
CREATE TABLE deliverables (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  task_id            uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  worker_session_id  uuid REFERENCES worker_sessions(id) ON DELETE SET NULL,
  title              text NOT NULL,
  content            text NOT NULL,
  version            int NOT NULL DEFAULT 1,
  created_at         timestamptz NOT NULL DEFAULT now()
);

-- 사용자 ↔ 봇 1:1 대화
CREATE TABLE bot_messages (
  id          bigserial PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  bot_id      uuid NOT NULL REFERENCES manager_bots(id) ON DELETE CASCADE,
  author      text NOT NULL CHECK (author IN ('user', 'bot', 'system')),
  content     text NOT NULL,
  task_id     uuid REFERENCES tasks(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- 오피스 소식(피드)
CREATE TABLE activity_log (
  id          bigserial PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  bot_id      uuid REFERENCES manager_bots(id) ON DELETE SET NULL,
  text        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- 조직 프로필(미션, 자체 승인/결재 기준)은 규칙과 함께 버전 관리
ALTER TABLE org_rules
  ADD COLUMN mission     text NOT NULL DEFAULT '',
  ADD COLUMN self_approve text[] NOT NULL DEFAULT '{}',
  ADD COLUMN escalate     text[] NOT NULL DEFAULT '{}';

-- ---------------------------------------------------------------------
-- 4. 작업 큐 (오케스트레이션 엔진이 꺼내 가는 '할 일 쪽지함')
--    앱은 자기 테넌트에만 쪽지를 넣을 수 있고(RLS), 엔진은 claim_job()으로 하나씩 꺼낸다.
-- ---------------------------------------------------------------------
CREATE TABLE jobs (
  id          bigserial PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  type        text NOT NULL,
  payload     jsonb NOT NULL DEFAULT '{}'::jsonb,
  run_at      timestamptz NOT NULL DEFAULT now(),
  status      text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
  attempts    int NOT NULL DEFAULT 0,
  last_error  text,
  locked_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_ready ON jobs (run_at) WHERE status = 'queued';

CREATE OR REPLACE FUNCTION claim_job() RETURNS SETOF jobs
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- 엔진이 죽어서 'running'에 멈춘 쪽지는 5분 뒤 다시 꺼낼 수 있게 한다
  UPDATE jobs SET status = 'queued' WHERE status = 'running' AND locked_at < now() - interval '5 minutes' AND attempts < 3;
  RETURN QUERY
  UPDATE jobs SET status = 'running', attempts = attempts + 1, locked_at = now()
   WHERE id = (SELECT id FROM jobs WHERE status = 'queued' AND run_at <= now()
               ORDER BY run_at, id FOR UPDATE SKIP LOCKED LIMIT 1)
  RETURNING *;
END $$;
REVOKE ALL ON FUNCTION claim_job() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_job() TO orchestra_app;

-- ---------------------------------------------------------------------
-- 5. RLS + 권한
-- ---------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['team_members', 'deliverables', 'bot_messages', 'activity_log', 'jobs'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id())', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON team_members, deliverables, bot_messages, activity_log TO orchestra_app;
GRANT SELECT, INSERT, UPDATE ON jobs TO orchestra_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO orchestra_app;
