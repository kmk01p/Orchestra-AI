-- =====================================================================
-- 016 — 같은 분야 팀원 여러 명이 일을 나눠 '동시에' 하기 (v1.4)
-- 팀장이 한 번에 나눠 준 일은 group_id(첫 작업 id)로 묶고, stage(단계 번호)로 순서를 정한다.
-- 같은 stage의 일은 동시에 시작하고, 다음 stage는 after_ids(앞 단계 모두)가 끝나야 시작한다.
-- depends_on은 예전 화면·레시피와 맞추려고 after_ids의 첫 작업을 그대로 둔다.
-- =====================================================================
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS group_id uuid;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS stage int NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS after_ids uuid[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS tasks_group_idx ON tasks (tenant_id, group_id);
