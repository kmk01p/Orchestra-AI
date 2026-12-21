-- =====================================================================
-- 022 — 기한·반복·취소·긴 문서 (v2.0)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 작업: 취소 상태, 기한, 쪽수, 기한 제안(계획), 쉬었다 이어 하기
-- ---------------------------------------------------------------------
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_status_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_status_check
  CHECK (status IN ('queued', 'in_progress', 'in_review', 'awaiting_approval', 'done', 'failed', 'cancelled'));

ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS due_at        timestamptz,                    -- 언제까지 (같은 묶음은 같은 값)
  ADD COLUMN IF NOT EXISTS start_at      timestamptz,                    -- 이때 시작 (없으면 바로)
  ADD COLUMN IF NOT EXISTS resume_at     timestamptz,                    -- 무료 한도에 걸려 쉬는 중이면, 다시 이어 할 때
  ADD COLUMN IF NOT EXISTS restarted_at  timestamptz,                    -- 대표가 [다시 하기]를 누른 때
  ADD COLUMN IF NOT EXISTS pages         int NOT NULL DEFAULT 0 CHECK (pages BETWEEN 0 AND 300),
  ADD COLUMN IF NOT EXISTS plan_state    text CHECK (plan_state IN ('proposed', 'accepted')),
  ADD COLUMN IF NOT EXISTS plan          jsonb,                          -- 인사팀과 계산한 일정 (묶음의 첫 작업에만)
  ADD COLUMN IF NOT EXISTS doc           jsonb;                          -- 긴 문서의 장 목록·핵심 사실·웹 자료
CREATE INDEX IF NOT EXISTS tasks_due ON tasks (tenant_id, due_at) WHERE due_at IS NOT NULL;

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
       SELECT 1 FROM approval_requests WHERE task_id = NEW.id AND status = 'approved') THEN
    RAISE EXCEPTION 'APPROVAL_RULE: 대표 결재 없이 실행할 수 없어요'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- 다시 만들기 횟수 제한: 도중에 멈춘 세션(무료 한도·취소)은 세지 않고, 대표가 [다시 하기]를 누르면 새로 센다
CREATE OR REPLACE FUNCTION enforce_session_count() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE lim int; n int; since timestamptz;
BEGIN
  IF NEW.purpose <> 'author' THEN RETURN NEW; END IF;
  SELECT max_round_trips INTO lim FROM org_rules WHERE tenant_id = NEW.tenant_id AND is_active;
  SELECT restarted_at INTO since FROM tasks WHERE id = NEW.task_id;
  SELECT count(*) INTO n FROM worker_sessions WHERE task_id = NEW.task_id AND purpose = 'author'
     AND status <> 'failed' AND created_at >= COALESCE(since, '-infinity'::timestamptz);
  IF n >= COALESCE(lim, 3) + 3 THEN
    RAISE EXCEPTION 'LOOP_LIMIT: 이 작업은 이미 %번 다시 만들었어요', n USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------
-- 2. 긴 문서의 절: 하나씩 쓰고 바로 저장해서, 멈춰도 그 자리부터 이어 쓴다
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS doc_sections (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  task_id       uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  idx           int  NOT NULL,                     -- 장×100 + 절 (이 순서로 이어 붙인다)
  chapter       int  NOT NULL,
  title         text NOT NULL,
  brief         text NOT NULL DEFAULT '',
  target_chars  int  NOT NULL DEFAULT 3000,
  content       text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'written', 'revise', 'ok')),
  feedback      text,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_id, idx)
);
ALTER TABLE doc_sections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON doc_sections;
CREATE POLICY tenant_isolation ON doc_sections USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON doc_sections TO orchestra_app;

-- ---------------------------------------------------------------------
-- 3. 반복 업무: 매월 며칠, 긴 지시, 컴퓨터가 꺼져 있던 동안 놓친 예약 챙기기
-- ---------------------------------------------------------------------
ALTER TABLE routines ADD COLUMN IF NOT EXISTS month_day int CHECK (month_day BETWEEN 1 AND 31);  -- 있으면 요일 대신 매월 이 날 (없는 날이면 말일)
ALTER TABLE routines DROP CONSTRAINT IF EXISTS routines_text_check;
ALTER TABLE routines ADD CONSTRAINT routines_text_check CHECK (length(text) BETWEEN 2 AND 2000);

-- 업데이트하자마자 오래전에 놓친 예약이 갑자기 실행되지 않게, 지금부터 센다
UPDATE routines SET last_run_at = now() WHERE COALESCE(last_run_at, created_at) < now() - interval '1 day';

-- 가장 최근에 돌아온 예약 시각을 찾아, 그 뒤로 아직 안 했으면 한 번 실행한다.
-- 서버가 며칠 꺼져 있었어도 켜지면 놓친 예약을 (여러 번이 아니라) 한 번 챙긴다.
CREATE OR REPLACE FUNCTION fire_due_routines() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  WITH due AS (
    SELECT r.id, r.tenant_id, r.bot_id, r.text FROM routines r
      JOIN manager_bots b ON b.id = r.bot_id AND b.status = 'active'
     WHERE r.enabled
       AND COALESCE(r.last_run_at, r.created_at) < (
         SELECT max((d.day + r.at_time) AT TIME ZONE r.tz)
           FROM (SELECT (now() AT TIME ZONE r.tz)::date - g AS day FROM generate_series(0, 31) g) d
          WHERE (d.day + r.at_time) AT TIME ZONE r.tz <= now()
            AND CASE WHEN r.month_day IS NULL THEN extract(dow FROM d.day)::int = ANY (r.days)
                     ELSE extract(day FROM d.day)::int = LEAST(r.month_day,
                            extract(day FROM (date_trunc('month', d.day::timestamp) + interval '1 month - 1 day'))::int) END)
     FOR UPDATE OF r SKIP LOCKED
  ), mark AS (
    UPDATE routines r SET last_run_at = now() FROM due WHERE r.id = due.id RETURNING due.*
  )
  INSERT INTO jobs (tenant_id, type, payload)
  SELECT tenant_id, 'routine.run', jsonb_build_object('routineId', id, 'botId', bot_id, 'text', text) FROM mark;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION fire_due_routines() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fire_due_routines() TO orchestra_app;

CREATE INDEX IF NOT EXISTS jobs_task ON jobs ((payload->>'taskId')) WHERE status = 'queued';
