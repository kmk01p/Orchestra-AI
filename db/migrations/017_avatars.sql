-- =====================================================================
-- 017 — 팀원 사진 (v1.4)
-- 모습(옷·머리·피부·소품)은 manager_bots.avatar 숫자에 담고(1000 이상), 사진은 여기에 둔다.
-- 사진을 쓰는 팀원은 avatar = -(사진 번호). 사진 번호는 이 표의 id.
-- =====================================================================
CREATE TABLE IF NOT EXISTS bot_photos (
  id          serial PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  bot_id      uuid NOT NULL REFERENCES manager_bots(id) ON DELETE CASCADE,
  mime        text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  data        bytea NOT NULL CHECK (octet_length(data) <= 400000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bot_photos_bot_idx ON bot_photos (tenant_id, bot_id);
ALTER TABLE bot_photos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON bot_photos;
CREATE POLICY tenant_isolation ON bot_photos
  USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON bot_photos TO orchestra_app;
GRANT USAGE, SELECT ON SEQUENCE bot_photos_id_seq TO orchestra_app;
