-- v1.0: 팀장은 한 명, 그 밑에 분야별 팀원.
-- 팀원도 '봇'으로 같은 표(manager_bots)에 둔다: 책상·상태·작업 세션·검수를 그대로 쓸 수 있다.
--   role = 'lead'  : 대표와 대화하는 유일한 팀장
--   role = 'member': 분야별 팀원 (field = 개발·마케팅…), parent_id = 팀장
--   role = 'hr'    : 인사팀 아틀라스 (is_system)
ALTER TABLE manager_bots
  ADD COLUMN role      text NOT NULL DEFAULT 'lead' CHECK (role IN ('lead', 'member', 'hr')),
  ADD COLUMN field     text,
  ADD COLUMN parent_id uuid REFERENCES manager_bots(id) ON DELETE SET NULL;
UPDATE manager_bots SET role = 'hr' WHERE is_system;
CREATE INDEX ON manager_bots (tenant_id, role) WHERE status = 'active';

-- 비영리·무료: 요금제 이름과 인원 제한 정리 (팀원 수 기준, 팀장·인사팀 제외)
UPDATE plans SET display_name = '무료', max_manager_bots = 8 WHERE code = 'trial';  -- 팀원(member)만 센다: 최대 8명
CREATE OR REPLACE FUNCTION enforce_manager_bot_limit() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE lim int; cnt int;
BEGIN
  IF NEW.status <> 'active' OR NEW.role <> 'member' THEN RETURN NEW; END IF;
  SELECT p.max_manager_bots INTO lim FROM tenants t JOIN plans p ON p.code = t.plan_code WHERE t.id = NEW.tenant_id;
  IF lim IS NULL THEN RETURN NEW; END IF;
  SELECT count(*) INTO cnt FROM manager_bots
   WHERE tenant_id = NEW.tenant_id AND status = 'active' AND role = 'member' AND id <> NEW.id;
  IF cnt >= lim THEN
    RAISE EXCEPTION 'PLAN_LIMIT: 팀원은 최대 %명까지 둘 수 있어요', lim USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- 결재 종류: 팀원 내보내기(bot_termination)는 그대로, 팀원 채용 승인은 필요 없음
-- 인사팀 자동 퇴근 v2: 팀원만 퇴근시킨다 (팀장은 대표의 대화 창구라 늘 자리에 있음).
-- 알림은 팀장 대화방에 '인사팀' 시스템 메시지로 남긴다.
CREATE OR REPLACE FUNCTION hr_auto_offduty() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  WITH idle AS (
    SELECT b.id, b.tenant_id, b.name FROM manager_bots b
      JOIN org_rules r ON r.tenant_id = b.tenant_id AND r.is_active
     WHERE r.auto_offduty_minutes IS NOT NULL AND b.status = 'active' AND b.role = 'member' AND b.activity = 'idle'
       AND b.activity_at < now() - make_interval(mins => r.auto_offduty_minutes)
       AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.owner_bot_id = b.id
                         AND (t.status IN ('in_progress', 'in_review', 'awaiting_approval') OR (t.status = 'queued' AND t.dispatched)))
       AND NOT EXISTS (SELECT 1 FROM meetings m WHERE m.tenant_id = b.tenant_id AND m.status IN ('running', 'paused', 'summarizing') AND b.id = ANY (m.bot_ids))
     FOR UPDATE OF b SKIP LOCKED
  ), upd AS (
    UPDATE manager_bots b SET activity = 'leaving', activity_label = '인사팀: 일이 없어 퇴근', activity_target = NULL, activity_at = now()
      FROM idle WHERE b.id = idle.id RETURNING idle.id, idle.tenant_id, idle.name
  ), settle AS (
    INSERT INTO jobs (tenant_id, type, payload, run_at)
    SELECT tenant_id, 'bot.settle', jsonb_build_object('botId', id, 'expect', 'leaving'), now() + interval '6 seconds' FROM upd
  ), per AS (
    SELECT tenant_id, string_agg(name, ', ') AS names FROM upd GROUP BY tenant_id
  ), logged AS (
    INSERT INTO activity_log (tenant_id, text)
    SELECT tenant_id, '인사팀: 일이 없는 ' || names || ' 퇴근 (AI 사용 절약)' FROM per
  )
  INSERT INTO bot_messages (tenant_id, bot_id, author, content)
  SELECT per.tenant_id, l.id, 'system', '인사팀: 일이 없는 ' || per.names || ' 님을 퇴근시켰어요. 일을 맡기면 바로 다시 출근해요.'
    FROM per JOIN manager_bots l ON l.tenant_id = per.tenant_id AND l.role = 'lead' AND l.status = 'active';
  RETURN 0;
END $$;
REVOKE ALL ON FUNCTION hr_auto_offduty() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hr_auto_offduty() TO orchestra_app;

-- 로그인 시도 제한 (무차별 대입 방어): 이메일·IP별 최근 실패 기록
CREATE TABLE IF NOT EXISTS auth_attempts (
  id         bigserial PRIMARY KEY,
  key        text NOT NULL,
  ok         boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_attempts_key_time ON auth_attempts (key, created_at);
GRANT SELECT, INSERT, DELETE ON auth_attempts TO orchestra_app;
GRANT USAGE ON SEQUENCE auth_attempts_id_seq TO orchestra_app;

-- 작업 카드에 확인(검수) 한 줄 요약을 남겨 대화방 카드에 보여 준다
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS review_note text;
