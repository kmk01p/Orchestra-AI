-- =====================================================================
-- 019 — 바깥 연결: 슬랙 · 메일 · 카카오톡(나에게) · 캘린더 (v1.4)
-- 비밀값(웹훅 주소, 앱 비밀번호, 카카오 토큰)은 APP_SECRET으로 잠가서 config_sealed에 둔다.
-- 화면에는 끝 4자리만 보여 준다. 바깥으로 보내는 일은 대표 결재 뒤에만 한다.
-- =====================================================================
CREATE TABLE IF NOT EXISTS integrations (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind           text NOT NULL CHECK (kind IN ('slack', 'email', 'kakao')),
  label          text NOT NULL DEFAULT '' CHECK (length(label) <= 120),   -- 화면에 보일 요약 (예: 메일 주소, 채널)
  config_sealed  text NOT NULL,
  notify_approvals boolean NOT NULL DEFAULT true,   -- 결재할 일이 생기면 알림
  notify_done      boolean NOT NULL DEFAULT false,  -- 일이 끝나면 알림
  last_error     text,
  last_sent_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, kind)
);
ALTER TABLE integrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON integrations;
CREATE POLICY tenant_isolation ON integrations USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON integrations TO orchestra_app;

-- 캘린더: 구독 주소(비밀 토큰)로 구글·아웃룩·애플 캘린더에 팀 일정을 띄운다
CREATE TABLE IF NOT EXISTS calendar_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  title       text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  starts_at   timestamptz NOT NULL,
  minutes     int NOT NULL DEFAULT 60 CHECK (minutes BETWEEN 0 AND 1440),  -- 0 = 하루 종일
  note        text NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
  task_id     uuid REFERENCES tasks(id) ON DELETE SET NULL,
  created_by  text NOT NULL DEFAULT 'owner',   -- owner | team
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS calendar_events_idx ON calendar_events (tenant_id, starts_at);
ALTER TABLE calendar_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON calendar_events;
CREATE POLICY tenant_isolation ON calendar_events USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON calendar_events TO orchestra_app;

-- 구독 주소 토큰 (sha256만 저장). 로그인 없이 읽히므로 토큰으로 회사를 찾는 함수만 열어 둔다
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS calendar_token_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS tenants_calendar_token_idx ON tenants (calendar_token_hash) WHERE calendar_token_hash IS NOT NULL;
CREATE OR REPLACE FUNCTION tenant_by_calendar_token(h text) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT id FROM tenants WHERE calendar_token_hash = h LIMIT 1 $$;
REVOKE ALL ON FUNCTION tenant_by_calendar_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tenant_by_calendar_token(text) TO orchestra_app;
