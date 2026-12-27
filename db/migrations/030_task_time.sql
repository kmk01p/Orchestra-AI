-- =====================================================================
-- 030 — 작업 시간 제한 (v1.1)
-- 영상처럼 오래 걸리는 일을 위해 시간을 넉넉히, 또는 직접 정한다.
-- org_rules.task_minutes    : 작업 하나에 쓸 수 있는 시간(분). NULL = 제한 없음
-- manager_bots.task_minutes : 이 팀원만 다르게. NULL = 팀 설정을 따름, 0 = 제한 없음
-- tasks.worked_seconds      : 실제로 일한 시간 (기다리거나 쉰 시간은 세지 않는다)
-- =====================================================================
ALTER TABLE org_rules ADD COLUMN IF NOT EXISTS task_minutes int CHECK (task_minutes IS NULL OR task_minutes BETWEEN 10 AND 1440);
ALTER TABLE manager_bots ADD COLUMN IF NOT EXISTS task_minutes int CHECK (task_minutes IS NULL OR task_minutes = 0 OR task_minutes BETWEEN 10 AND 1440);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS worked_seconds int NOT NULL DEFAULT 0;

-- 쉬는 팀원 자동 퇴근: 8시간까지였던 것을 24시간까지
ALTER TABLE org_rules DROP CONSTRAINT IF EXISTS org_rules_auto_offduty_minutes_check;
ALTER TABLE org_rules ADD CONSTRAINT org_rules_auto_offduty_minutes_check CHECK (auto_offduty_minutes IS NULL OR auto_offduty_minutes BETWEEN 5 AND 1440);
