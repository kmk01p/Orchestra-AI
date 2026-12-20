-- =====================================================================
-- 013 — 작업 상태 머신 + 넘기기 제한 + 예산 + 코드 실행 기록
-- 엔진 코드가 실수해도 DB가 규칙을 막는다 (두 겹 안전장치).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 상태 이동 규칙
--   queued → in_progress → in_review → (awaiting_approval →) done
--   고치기·넘기기·반려 = 다시 queued, 어디서든 failed 가능, done은 끝
--   검수 없이 끝낼 수 없다: in_review 에서 done/결재로 갈 때는 만든 사람과 다른 검수자가 있어야 한다
--   결재 없이 실행할 수 없다: awaiting_approval → done 은 승인된 결재가 있어야 한다
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION enforce_task_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE ok boolean;
BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  ok := CASE OLD.status
    WHEN 'queued'            THEN NEW.status IN ('in_progress', 'failed')
    WHEN 'in_progress'       THEN NEW.status IN ('in_review', 'queued', 'failed')
    WHEN 'in_review'         THEN NEW.status IN ('queued', 'awaiting_approval', 'done', 'failed')
    WHEN 'awaiting_approval' THEN NEW.status IN ('done', 'queued', 'failed')
    WHEN 'failed'            THEN NEW.status IN ('queued')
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
       SELECT 1 FROM approval_requests WHERE task_id = NEW.id AND status = 'approved') THEN
    RAISE EXCEPTION 'APPROVAL_RULE: 대표 결재 없이 실행할 수 없어요'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS task_transition ON tasks;
CREATE TRIGGER task_transition BEFORE UPDATE OF status ON tasks
  FOR EACH ROW EXECUTE FUNCTION enforce_task_transition();

-- 상태 기록 (작업 카드의 '지나온 길')
CREATE TABLE task_events (
  id          bigserial PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  task_id     uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  from_status text,
  to_status   text NOT NULL,
  owner_bot_id uuid,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX task_events_task ON task_events (task_id, id);
ALTER TABLE task_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task_events USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT ON task_events TO orchestra_app;
GRANT USAGE ON SEQUENCE task_events_id_seq TO orchestra_app;

CREATE OR REPLACE FUNCTION log_task_event() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO task_events (tenant_id, task_id, from_status, to_status, owner_bot_id) VALUES (NEW.tenant_id, NEW.id, NULL, NEW.status, NEW.owner_bot_id);
  ELSIF NEW.status IS DISTINCT FROM OLD.status OR NEW.owner_bot_id IS DISTINCT FROM OLD.owner_bot_id THEN
    INSERT INTO task_events (tenant_id, task_id, from_status, to_status, owner_bot_id) VALUES (NEW.tenant_id, NEW.id, OLD.status, NEW.status, NEW.owner_bot_id);
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS task_event_log ON tasks;
CREATE TRIGGER task_event_log AFTER INSERT OR UPDATE OF status, owner_bot_id ON tasks
  FOR EACH ROW EXECUTE FUNCTION log_task_event();

-- ---------------------------------------------------------------------
-- 2. 넘기기(핸드오프): 한 작업은 최대 2번까지, 같은 회사의 다른 '활동 중 팀원'에게만
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION enforce_handoff_rule() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE n int; target record;
BEGIN
  SELECT count(*) INTO n FROM handoffs WHERE task_id = NEW.task_id;
  IF n >= 2 THEN
    RAISE EXCEPTION 'HANDOFF_LIMIT: 한 작업은 최대 2번까지만 넘길 수 있어요' USING ERRCODE = 'check_violation';
  END IF;
  SELECT tenant_id, role, status INTO target FROM manager_bots WHERE id = NEW.to_bot_id;
  IF target.tenant_id IS DISTINCT FROM NEW.tenant_id OR target.role <> 'member' OR target.status <> 'active' THEN
    RAISE EXCEPTION 'HANDOFF_RULE: 같은 팀의 활동 중인 팀원에게만 넘길 수 있어요' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS handoff_rule ON handoffs;
CREATE TRIGGER handoff_rule BEFORE INSERT ON handoffs FOR EACH ROW EXECUTE FUNCTION enforce_handoff_rule();

-- ---------------------------------------------------------------------
-- 3. 예산: 세션이 예산을 넘긴 토큰을 쓰면 '예산 초과 종료'로 바꾼다.
--    한 작업의 작성 세션 수 = 1 + 고치기 한도 + 넘기기 2번 을 넘을 수 없다 (무한 반복 이중 방어)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION enforce_session_budget() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.tokens_used > NEW.token_budget AND NEW.status IN ('running', 'completed') THEN
    NEW.status := 'killed_budget';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS worker_session_budget ON worker_sessions;
CREATE TRIGGER worker_session_budget BEFORE UPDATE OF tokens_used, status ON worker_sessions
  FOR EACH ROW EXECUTE FUNCTION enforce_session_budget();

CREATE OR REPLACE FUNCTION enforce_session_count() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE lim int; n int;
BEGIN
  IF NEW.purpose <> 'author' THEN RETURN NEW; END IF;
  SELECT max_round_trips INTO lim FROM org_rules WHERE tenant_id = NEW.tenant_id AND is_active;
  SELECT count(*) INTO n FROM worker_sessions WHERE task_id = NEW.task_id AND purpose = 'author';
  IF n >= COALESCE(lim, 3) + 3 THEN
    RAISE EXCEPTION 'LOOP_LIMIT: 이 작업은 이미 %번 다시 만들었어요', n USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS worker_session_count ON worker_sessions;
CREATE TRIGGER worker_session_count BEFORE INSERT ON worker_sessions
  FOR EACH ROW EXECUTE FUNCTION enforce_session_count();

-- ---------------------------------------------------------------------
-- 4. 코드 실행 기록 (Docker 샌드박스)
--    작업마다 새 컨테이너에서 실행하고 끝나면 지운다. 여기엔 결과만 남는다.
-- ---------------------------------------------------------------------
CREATE TABLE sandbox_runs (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  task_id            uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  worker_session_id  uuid REFERENCES worker_sessions(id) ON DELETE SET NULL,
  deliverable_id     uuid REFERENCES deliverables(id) ON DELETE SET NULL,
  command            text NOT NULL CHECK (length(command) <= 2000),
  exit_code          int,
  timed_out          boolean NOT NULL DEFAULT false,
  duration_ms        int NOT NULL DEFAULT 0,
  stdout             text NOT NULL DEFAULT '',
  stderr             text NOT NULL DEFAULT '',
  files              jsonb NOT NULL DEFAULT '[]'::jsonb,   -- 실행 뒤 out/ 폴더에 생긴 파일
  error              text,                                  -- 샌드박스에 닿지 못했을 때
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sandbox_runs_task ON sandbox_runs (task_id, created_at DESC);
ALTER TABLE sandbox_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON sandbox_runs USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT ON sandbox_runs TO orchestra_app;
