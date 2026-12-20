-- =====================================================================
-- 004: 팀으로 일하기 기능
--   · 업무 보드: '준비됨' 카드, 앞 작업이 끝나면 다음 작업 자동 시작, 검수 팀장 지정
--   · 회의 2.0: 목표·턴 수·비판 역할·일시정지·끼어들기, 회의록 + 후속 카드
--   · 반복 업무(예약): 매일 아침 브리핑 같은 일
--   · 안전 설정: 하루 코인 한도, 결재 받을 일 종류
--   · 내 정보: 대표(사용자) 소개 → 팀장들이 맥락으로 사용
-- =====================================================================

-- 내 정보 (대표 소개)
ALTER TABLE tenants ADD COLUMN owner_profile jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 업무 보드
ALTER TABLE tasks
  ADD COLUMN dispatched     boolean NOT NULL DEFAULT true,          -- false = '준비됨' 칸에서 [시작]을 기다림
  ADD COLUMN depends_on     uuid REFERENCES tasks(id) ON DELETE SET NULL, -- 이 작업이 끝나야 시작
  ADD COLUMN reviewer_bot_id uuid REFERENCES manager_bots(id) ON DELETE SET NULL, -- 검수 팀장 지정(없으면 자동)
  ADD COLUMN source         text NOT NULL DEFAULT 'chat' CHECK (source IN ('chat', 'meeting', 'recipe', 'board', 'routine'));
CREATE INDEX tasks_depends ON tasks (depends_on) WHERE depends_on IS NOT NULL;

-- 안전 설정 (4가지 경계선: 권한·비용·위험한 일·최종 검토)
ALTER TABLE org_rules
  ADD COLUMN daily_credit_cap int CHECK (daily_credit_cap IS NULL OR daily_credit_cap > 0),
  ADD COLUMN approval_kinds   text[] NOT NULL DEFAULT ARRAY['code_merge', 'production_deploy', 'external_email', 'payment', 'certificate_issue'];

-- 회의
CREATE TABLE meetings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  topic       text NOT NULL,
  goal        text NOT NULL DEFAULT '',
  bot_ids     uuid[] NOT NULL,
  critic_id   uuid REFERENCES manager_bots(id) ON DELETE SET NULL,
  rounds      int NOT NULL DEFAULT 2 CHECK (rounds BETWEEN 1 AND 5),     -- 한 사람당 발언 횟수 (비용 상한)
  turn        int NOT NULL DEFAULT 0,                                    -- 지금까지 발언 수
  status      text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'paused', 'summarizing', 'done', 'cancelled')),
  transcript  jsonb NOT NULL DEFAULT '[]'::jsonb,                        -- [{who, name, text, at}]
  summary     jsonb,                                                     -- {summary, decisions[], followups[]}
  task_id     uuid REFERENCES tasks(id) ON DELETE SET NULL,              -- 회의록 결과물이 붙는 카드
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- 반복 업무
CREATE TABLE routines (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  bot_id      uuid NOT NULL REFERENCES manager_bots(id) ON DELETE CASCADE,
  text        text NOT NULL CHECK (length(text) BETWEEN 2 AND 500),
  at_time     time NOT NULL,                                             -- 현지 시각
  days        int[] NOT NULL DEFAULT ARRAY[1,2,3,4,5],                   -- 0=일 … 6=토
  tz          text NOT NULL DEFAULT 'Asia/Seoul',
  enabled     boolean NOT NULL DEFAULT true,
  last_run_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['meetings', 'routines'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id())', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON meetings, routines TO orchestra_app;

-- 예약 시각이 된 반복 업무를 할 일 대기열에 넣는다 (엔진이 30초마다 호출).
-- 여러 회사의 예약을 한 번에 봐야 해서 SECURITY DEFINER. 하는 일은 '쪽지 넣기'뿐이다.
-- 오늘 이미 실행했으면 건너뛰고, 서버가 잠깐 꺼져 있었으면 켜진 뒤 그날 안에 한 번 실행한다.
CREATE OR REPLACE FUNCTION fire_due_routines() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  WITH due AS (
    SELECT r.id, r.tenant_id, r.bot_id, r.text FROM routines r
      JOIN manager_bots b ON b.id = r.bot_id AND b.status = 'active'
     WHERE r.enabled
       AND extract(dow FROM now() AT TIME ZONE r.tz)::int = ANY (r.days)
       AND (now() AT TIME ZONE r.tz)::time >= r.at_time
       AND (r.last_run_at IS NULL OR (r.last_run_at AT TIME ZONE r.tz)::date < (now() AT TIME ZONE r.tz)::date)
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

-- 하루 코인 한도 확인용: 오늘(서울 기준) 쓴 코인
CREATE OR REPLACE VIEW usage_today WITH (security_invoker = true) AS
  SELECT COALESCE(SUM(credits_charged), 0)::int AS credits FROM usage_events
   WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul';
GRANT SELECT ON usage_today TO orchestra_app;
