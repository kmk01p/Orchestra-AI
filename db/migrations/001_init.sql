-- =====================================================================
-- 오케스트라 (AI 조직 빌더 SaaS) — 001 초기 스키마
--
-- 핵심 원칙
--  1) 멀티 테넌트 격리: 모든 업무 테이블에 tenant_id가 있고,
--     Postgres RLS(행 단위 보안)로 "자기 회사 데이터만" 보이게 DB가 강제한다.
--     (비유: 같은 오피스 빌딩이지만 각 회사 사무실 문은 그 회사 출입증으로만 열린다)
--  2) 원가 방어: 크레딧 지갑(credit_wallets) 잔액이 0 밑으로 내려갈 수 없도록
--     CHECK 제약을 걸고, 모든 API 사용량은 usage_events + credit_ledger에 기록한다.
--  3) 하네스 규칙 일부를 DB 제약으로 강제: 세션 레이블 형식, 작성자-검수자 세션 분리,
--     왕복 횟수 상한, 플랜별 팀장 봇 인원 제한.
--
-- 이 파일은 관리자(소유자) 계정으로 실행한다. 앱은 별도의 권한 낮은 역할
-- (orchestra_app)로 접속하므로 RLS를 우회할 수 없다.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid()

-- ---------------------------------------------------------------------
-- 0. 앱 전용 DB 역할 (RLS 우회 불가)
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'orchestra_app') THEN
    CREATE ROLE orchestra_app LOGIN PASSWORD 'orchestra_app_dev_pw'
      NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END $$;

-- 현재 요청의 테넌트 ID를 읽는 헬퍼. 앱은 트랜잭션마다
--   SET LOCAL app.tenant_id = '<uuid>'
-- 를 먼저 실행한다(src/lib/db.ts 의 withTenant). 설정이 없으면 NULL → 아무 행도 안 보임.
CREATE OR REPLACE FUNCTION current_tenant_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid
$$;

-- ---------------------------------------------------------------------
-- 1. 요금제 (전역 테이블, 테넌트 무관 / 앱은 읽기만)
-- ---------------------------------------------------------------------
CREATE TABLE plans (
  code                   text PRIMARY KEY,           -- 'trial' | 'starter' | 'pro' | 'byok'
  display_name           text NOT NULL,
  monthly_price_usd      numeric(10,2) NOT NULL,
  monthly_credits        bigint NOT NULL,            -- 1 크레딧 = API 원가 $0.001
  max_manager_bots       int,                        -- NULL = 무제한
  max_concurrent_workers int NOT NULL,
  allow_tft              boolean NOT NULL DEFAULT false,
  allow_auto_hiring      boolean NOT NULL DEFAULT false,
  is_byok                boolean NOT NULL DEFAULT false
);

INSERT INTO plans VALUES
  ('trial',   'Free trial', 0.00,  5000,    8, 3, true,  true,  false),
  ('starter', 'Starter', 29.00,  10000,    6, 2, false, false, false),
  ('pro',     'Pro',     99.00,  40000, NULL, 6, true,  true,  false),
  ('byok',    'BYOK',    29.00,      0, NULL, 4, true,  true,  true);

-- ---------------------------------------------------------------------
-- 2. 테넌트(고객 워크스페이스) / 사용자 / 멤버십
-- ---------------------------------------------------------------------
CREATE TABLE tenants (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('company', 'university')),
  plan_code   text NOT NULL REFERENCES plans(code) DEFAULT 'trial',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email       text NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        text NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
  PRIMARY KEY (tenant_id, user_id)
);

-- ---------------------------------------------------------------------
-- 3. 크레딧 지갑 + 원장(장부)  — "선불 교통카드" 방식
-- ---------------------------------------------------------------------
CREATE TABLE credit_wallets (
  tenant_id          uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  balance_credits    bigint NOT NULL DEFAULT 0 CHECK (balance_credits >= 0), -- 마이너스 불가
  reserved_credits   bigint NOT NULL DEFAULT 0 CHECK (reserved_credits >= 0),
  auto_downgrade     boolean NOT NULL DEFAULT true,  -- 잔액 부족 시 경량 모델로 강등
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE credit_ledger (
  id          bigserial PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  delta       bigint NOT NULL,                       -- +충전 / -사용
  reason      text NOT NULL CHECK (reason IN ('monthly_grant', 'topup', 'usage', 'refund', 'adjustment')),
  usage_event_id bigint,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 4. 공통 조직 규칙(하네스) — 버전 관리
-- ---------------------------------------------------------------------
CREATE TABLE org_rules (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  version                 int NOT NULL,
  rules_md                text NOT NULL,             -- 공통 조직 규칙 본문(마크다운)
  max_round_trips         int NOT NULL DEFAULT 3 CHECK (max_round_trips BETWEEN 1 AND 10),
  session_token_budget    int NOT NULL DEFAULT 200000 CHECK (session_token_budget > 0),
  is_active               boolean NOT NULL DEFAULT true,
  created_at              timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, version)
);
CREATE UNIQUE INDEX org_rules_one_active ON org_rules (tenant_id) WHERE is_active;

-- ---------------------------------------------------------------------
-- 5. 아틀라스 온보딩 인터뷰 세션
-- ---------------------------------------------------------------------
CREATE TABLE onboarding_sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'interviewing'
                CHECK (status IN ('interviewing', 'proposed', 'approved', 'abandoned')),
  transcript    jsonb NOT NULL DEFAULT '[]'::jsonb,  -- [{role, content}]
  proposed_org  jsonb,                               -- 아틀라스가 만든 조직도 JSON
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 6. 팀장 봇 (매니저 레이어) — 채용/퇴사 수명주기 포함
-- ---------------------------------------------------------------------
CREATE TABLE manager_bots (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name               text NOT NULL,                  -- 예: '노바'
  title              text NOT NULL,                  -- 예: '개발 팀장'
  responsibilities   text[] NOT NULL DEFAULT '{}',   -- R&R
  out_of_scope       text[] NOT NULL DEFAULT '{}',   -- 핸드오프 기준
  model_tier         text NOT NULL CHECK (model_tier IN ('reasoning', 'coding', 'light')),
  soul_md            text NOT NULL,                  -- 시스템 프롬프트(SOUL.md)
  employment         text NOT NULL DEFAULT 'permanent' CHECK (employment IN ('permanent', 'contract')),
  status             text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_termination', 'retired')),
  hired_at           timestamptz NOT NULL DEFAULT now(),
  retired_at         timestamptz,
  UNIQUE (tenant_id, name)
);

-- ---------------------------------------------------------------------
-- 7. 프로젝트 / 작업(칸반 카드)
-- ---------------------------------------------------------------------
CREATE TABLE projects (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);

CREATE TABLE tasks (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id        uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  owner_bot_id      uuid NOT NULL REFERENCES manager_bots(id),
  title             text NOT NULL,
  status            text NOT NULL DEFAULT 'queued'
                    CHECK (status IN ('queued', 'in_progress', 'in_review', 'awaiting_approval', 'done', 'failed')),
  round_trips       int NOT NULL DEFAULT 0,          -- 에이전트 간 왕복 횟수 (무한 루프 방어)
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- 핸드오프 기록 (전문성 보호)
CREATE TABLE handoffs (
  id            bigserial PRIMARY KEY,
  tenant_id     uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  task_id       uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  from_bot_id   uuid NOT NULL REFERENCES manager_bots(id),
  to_bot_id     uuid NOT NULL REFERENCES manager_bots(id),
  reason        text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (from_bot_id <> to_bot_id)
);

-- ---------------------------------------------------------------------
-- 8. 워커 세션 (실무 레이어) + 세션 로그
-- ---------------------------------------------------------------------
CREATE TABLE worker_sessions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  task_id             uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  manager_bot_id      uuid NOT NULL REFERENCES manager_bots(id),
  -- 세션 레이블 강제: [담당팀장명 - 프로젝트명 - 작업주제]
  label               text NOT NULL CHECK (label ~ '^\[[^]]+ - [^]]+ - [^]]+\]$'),
  purpose             text NOT NULL CHECK (purpose IN ('author', 'review')),
  -- 작성자-검수자 분리: 리뷰 세션은 반드시 '다른' 작성 세션을 가리킨다
  reviews_session_id  uuid REFERENCES worker_sessions(id),
  model               text NOT NULL,
  token_budget        int NOT NULL CHECK (token_budget > 0),
  tokens_used         int NOT NULL DEFAULT 0 CHECK (tokens_used >= 0),
  sandbox_id          text,                            -- E2B 등 샌드박스 ID
  status              text NOT NULL DEFAULT 'queued'
                      CHECK (status IN ('queued', 'running', 'completed', 'failed', 'killed_budget', 'killed_loop')),
  started_at          timestamptz,
  ended_at            timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CHECK ((purpose = 'review') = (reviews_session_id IS NOT NULL)),
  CHECK (reviews_session_id IS NULL OR reviews_session_id <> id)
);

CREATE TABLE session_events (
  id                 bigserial PRIMARY KEY,
  tenant_id          uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  worker_session_id  uuid NOT NULL REFERENCES worker_sessions(id) ON DELETE CASCADE,
  type               text NOT NULL,                  -- 'message' | 'tool_call' | 'artifact' | 'error' ...
  content            jsonb NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 9. 승인 인박스 (Human-in-the-Loop) — 되돌릴 수 없는 결정만
-- ---------------------------------------------------------------------
CREATE TABLE approval_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  task_id       uuid REFERENCES tasks(id) ON DELETE CASCADE,
  requested_by  uuid NOT NULL REFERENCES manager_bots(id),
  kind          text NOT NULL CHECK (kind IN
                  ('code_merge', 'production_deploy', 'external_email', 'payment',
                   'bot_termination', 'certificate_issue', 'org_change')),
  summary       text NOT NULL,
  payload       jsonb NOT NULL DEFAULT '{}'::jsonb,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
  decided_by    uuid REFERENCES users(id),
  decided_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 10. 사용량 이벤트 (모든 LLM 호출 1건 = 1행) — 원가/마진 분석의 원천
-- ---------------------------------------------------------------------
CREATE TABLE usage_events (
  id                 bigserial PRIMARY KEY,
  tenant_id          uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  worker_session_id  uuid REFERENCES worker_sessions(id) ON DELETE SET NULL,
  source             text NOT NULL,                  -- 'atlas' | 'manager' | 'worker'
  model              text NOT NULL,
  input_tokens       int NOT NULL DEFAULT 0,
  output_tokens      int NOT NULL DEFAULT 0,
  cache_read_tokens  int NOT NULL DEFAULT 0,
  cost_usd_micros    bigint NOT NULL,                -- 실제 원가(백만분의 1달러)
  credits_charged    bigint NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now()
);

-- 자주 쓰는 조회 인덱스 (항상 tenant_id가 앞에)
CREATE INDEX ON manager_bots (tenant_id, status);
CREATE INDEX ON tasks (tenant_id, status);
CREATE INDEX ON worker_sessions (tenant_id, status);
CREATE INDEX ON session_events (tenant_id, worker_session_id, id);
CREATE INDEX ON approval_requests (tenant_id, status);
CREATE INDEX ON usage_events (tenant_id, created_at);
CREATE INDEX ON credit_ledger (tenant_id, created_at);

-- =====================================================================
-- 하네스 규칙을 DB 트리거로 강제
-- =====================================================================

-- (a) 플랜별 팀장 봇 인원 제한 (Starter = 최대 4명)
CREATE OR REPLACE FUNCTION enforce_manager_bot_limit() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  lim int;
  cnt int;
BEGIN
  IF NEW.status <> 'active' THEN RETURN NEW; END IF;
  SELECT p.max_manager_bots INTO lim
    FROM tenants t JOIN plans p ON p.code = t.plan_code WHERE t.id = NEW.tenant_id;
  IF lim IS NULL THEN RETURN NEW; END IF;
  SELECT count(*) INTO cnt FROM manager_bots
   WHERE tenant_id = NEW.tenant_id AND status = 'active' AND id <> NEW.id;
  IF cnt >= lim THEN
    RAISE EXCEPTION 'PLAN_LIMIT: 현재 요금제는 팀장 봇을 최대 %명까지 둘 수 있습니다', lim
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER manager_bot_limit
  BEFORE INSERT OR UPDATE OF status ON manager_bots
  FOR EACH ROW EXECUTE FUNCTION enforce_manager_bot_limit();

-- (b) 왕복 횟수 상한 (무한 루프 방어) — 조직 규칙의 max_round_trips 초과 금지
CREATE OR REPLACE FUNCTION enforce_round_trip_limit() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  lim int;
BEGIN
  SELECT max_round_trips INTO lim FROM org_rules
   WHERE tenant_id = NEW.tenant_id AND is_active;
  IF lim IS NOT NULL AND NEW.round_trips > lim THEN
    RAISE EXCEPTION 'LOOP_LIMIT: 에이전트 간 왕복 횟수 상한(%)을 넘었습니다', lim
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER task_round_trip_limit
  BEFORE INSERT OR UPDATE OF round_trips ON tasks
  FOR EACH ROW EXECUTE FUNCTION enforce_round_trip_limit();

-- (c) 독립 리뷰: 리뷰 세션은 (1) 같은 테넌트의 작성(author) 세션을 가리켜야 하고
--     (2) 작성 세션과 다른 팀장이 맡아야 한다.
CREATE OR REPLACE FUNCTION enforce_independent_review() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  a record;
BEGIN
  IF NEW.purpose <> 'review' THEN RETURN NEW; END IF;
  SELECT tenant_id, purpose, manager_bot_id INTO a
    FROM worker_sessions WHERE id = NEW.reviews_session_id;
  IF a.tenant_id IS DISTINCT FROM NEW.tenant_id OR a.purpose <> 'author' THEN
    RAISE EXCEPTION 'REVIEW_RULE: 리뷰 대상은 같은 워크스페이스의 작성 세션이어야 합니다';
  END IF;
  IF a.manager_bot_id = NEW.manager_bot_id THEN
    RAISE EXCEPTION 'REVIEW_RULE: 작성한 팀장이 스스로 검수할 수 없습니다 (작성자-검수자 분리)';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER worker_session_independent_review
  BEFORE INSERT OR UPDATE OF reviews_session_id, manager_bot_id ON worker_sessions
  FOR EACH ROW EXECUTE FUNCTION enforce_independent_review();

-- =====================================================================
-- RLS (행 단위 보안) — 테넌트 격리의 핵심
-- =====================================================================
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'memberships', 'credit_wallets', 'credit_ledger', 'org_rules',
    'onboarding_sessions', 'manager_bots', 'projects', 'tasks', 'handoffs',
    'worker_sessions', 'session_events', 'approval_requests', 'usage_events'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING (tenant_id = current_tenant_id())
         WITH CHECK (tenant_id = current_tenant_id())', t);
  END LOOP;
END $$;

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_self ON tenants
  USING (id = current_tenant_id()) WITH CHECK (id = current_tenant_id());

-- 앱 역할 권한: 필요한 것만 (최소 권한 원칙)
GRANT USAGE ON SCHEMA public TO orchestra_app;
GRANT SELECT ON plans TO orchestra_app;
GRANT SELECT, UPDATE ON tenants TO orchestra_app;
GRANT SELECT ON users TO orchestra_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  memberships, org_rules, onboarding_sessions, manager_bots, projects, tasks,
  handoffs, worker_sessions, session_events, approval_requests
  TO orchestra_app;
-- 돈과 관련된 테이블은 앱이 직접 UPDATE/DELETE 못 하게: 아래 함수로만 변경
GRANT SELECT ON credit_wallets, credit_ledger, usage_events TO orchestra_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO orchestra_app;

-- =====================================================================
-- 보안 함수 (SECURITY DEFINER: 정해진 일만 관리자 권한으로 수행)
-- =====================================================================

-- 새 워크스페이스(테넌트) 생성 — 가입 시 1회. 지갑에 월 크레딧 지급.
CREATE OR REPLACE FUNCTION create_workspace(p_name text, p_kind text, p_plan text, p_owner_email text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  tid uuid;
  uid uuid;
  credits bigint;
BEGIN
  INSERT INTO tenants (name, kind, plan_code) VALUES (p_name, p_kind, p_plan) RETURNING id INTO tid;
  INSERT INTO users (email) VALUES (lower(p_owner_email))
    ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id INTO uid;
  INSERT INTO memberships (tenant_id, user_id, role) VALUES (tid, uid, 'owner');
  SELECT monthly_credits INTO credits FROM plans WHERE code = p_plan;
  INSERT INTO credit_wallets (tenant_id, balance_credits) VALUES (tid, credits);
  INSERT INTO credit_ledger (tenant_id, delta, reason) VALUES (tid, credits, 'monthly_grant');
  RETURN tid;
END $$;

-- LLM 호출 1건의 사용량 기록 + 크레딧 차감을 '한 번에' 처리.
-- 잔액이 모자라면 차감하지 않고 false 반환 → 앱이 모델 강등/중단을 결정.
-- 테넌트는 인자가 아니라 현재 세션의 app.tenant_id에서만 가져온다 (남의 지갑 차감 불가).
CREATE OR REPLACE FUNCTION record_usage(
  p_source text, p_model text, p_input int, p_output int, p_cache_read int,
  p_cost_usd_micros bigint, p_worker_session_id uuid DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  tid uuid := current_tenant_id();
  credits bigint := GREATEST(1, ceil(p_cost_usd_micros / 1000.0)::bigint); -- 1 크레딧 = $0.001
  ok boolean;
  ev bigint;
BEGIN
  IF tid IS NULL THEN RAISE EXCEPTION 'NO_TENANT'; END IF;
  UPDATE credit_wallets SET balance_credits = balance_credits - credits, updated_at = now()
   WHERE tenant_id = tid AND balance_credits >= credits;
  ok := FOUND;
  INSERT INTO usage_events (tenant_id, worker_session_id, source, model, input_tokens, output_tokens,
                            cache_read_tokens, cost_usd_micros, credits_charged)
  VALUES (tid, p_worker_session_id, p_source, p_model, p_input, p_output, p_cache_read,
          p_cost_usd_micros, CASE WHEN ok THEN credits ELSE 0 END)
  RETURNING id INTO ev;
  IF ok THEN
    INSERT INTO credit_ledger (tenant_id, delta, reason, usage_event_id) VALUES (tid, -credits, 'usage', ev);
  END IF;
  IF p_worker_session_id IS NOT NULL THEN
    UPDATE worker_sessions SET tokens_used = tokens_used + p_input + p_output
     WHERE id = p_worker_session_id AND tenant_id = tid;
  END IF;
  RETURN ok;
END $$;

REVOKE ALL ON FUNCTION create_workspace(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION record_usage(text, text, int, int, int, bigint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_workspace(text, text, text, text) TO orchestra_app;
GRANT EXECUTE ON FUNCTION record_usage(text, text, int, int, int, bigint, uuid) TO orchestra_app;
GRANT EXECUTE ON FUNCTION current_tenant_id() TO orchestra_app;
