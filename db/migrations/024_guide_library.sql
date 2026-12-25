-- =====================================================================
-- 024 — 먼저 찾아보고 제안하는 팀 + 결과물 보관함 (v2.2)
-- guide: 이 분야에서 알아야 할 것, 물어볼 것, 대표가 답한 것 (팀장·팀원·검수자가 함께 본다)
-- suggestions: 팀장이 제안하는 할 일 순서. 대표가 누르면 일이 되고, 일이 지워지면(새로 시작) 다시 제안으로 돌아온다
-- bot_messages.extra: 대화 안의 질문 카드·제안 카드 / tasks.starred: 보관함 별표
-- =====================================================================
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS guide jsonb;
ALTER TABLE bot_messages ADD COLUMN IF NOT EXISTS extra jsonb;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS starred boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS suggestions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  seq         int  NOT NULL,
  phase       text NOT NULL DEFAULT '' CHECK (length(phase) <= 60),
  title       text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  why         text NOT NULL DEFAULT '' CHECK (length(why) <= 600),
  request     text NOT NULL CHECK (length(request) BETWEEN 1 AND 4000),
  hidden      boolean NOT NULL DEFAULT false,
  task_id     uuid REFERENCES tasks(id) ON DELETE SET NULL,   -- 이 제안으로 시작한 일(묶음의 첫 작업)
  started_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS suggestions_tenant_seq ON suggestions (tenant_id, seq);
CREATE INDEX IF NOT EXISTS suggestions_task ON suggestions (task_id);
ALTER TABLE suggestions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON suggestions;
CREATE POLICY tenant_isolation ON suggestions USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON suggestions TO orchestra_app;
