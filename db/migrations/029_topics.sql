-- =====================================================================
-- 029 — 답글로 이어 가는 주제 (v1.0)
-- topic: 답글이 시작된 첫 말의 번호. NULL이면 큰 대화. 그 주제에서 맡긴 일의 보고도 같은 주제로 돌아온다
-- =====================================================================
ALTER TABLE bot_messages ADD COLUMN IF NOT EXISTS topic bigint REFERENCES bot_messages(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS topic bigint REFERENCES bot_messages(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS bot_messages_topic ON bot_messages (topic) WHERE topic IS NOT NULL;
CREATE INDEX IF NOT EXISTS tasks_topic ON tasks (topic) WHERE topic IS NOT NULL;
