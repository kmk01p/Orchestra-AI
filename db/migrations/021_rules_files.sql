-- =====================================================================
-- 021 — 규칙 고치기 · 파일 요약 (v1.6)
-- =====================================================================
-- 대표가 직접 정한 규칙 (한 줄씩). 팀장·팀원·검수자가 일할 때마다 함께 받는다
ALTER TABLE org_rules ADD COLUMN IF NOT EXISTS custom_rules text[] NOT NULL DEFAULT '{}';
-- 참고 파일 요약: [요약하기]를 누르면 한 번 만들어 두고 다시 쓴다 (running = 만드는 중, failed = 실패)
ALTER TABLE tenant_files ADD COLUMN IF NOT EXISTS summary text;
ALTER TABLE tenant_files ADD COLUMN IF NOT EXISTS summary_state text;
