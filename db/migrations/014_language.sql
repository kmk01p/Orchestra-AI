-- v1.2 언어: 회사마다 쓰는 언어 + AI로 번역해 둔 화면 사전
-- 회사 언어 (화면 기본값이자, AI 팀이 답하고 결과물을 쓰는 언어)
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'ko';
DO $$ BEGIN
  ALTER TABLE tenants ADD CONSTRAINT tenants_language_check CHECK (language ~ '^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 연결한 AI로 번역한 화면 사전 (회사마다 따로: 다른 회사의 AI가 쓴 글이 내 화면에 나오지 않게)
CREATE TABLE IF NOT EXISTS ui_translations (
  tenant_id  uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  lang       text NOT NULL CHECK (lang ~ '^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$'),
  dict       jsonb NOT NULL DEFAULT '{}'::jsonb,
  keys       int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, lang)
);
ALTER TABLE ui_translations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON ui_translations;
CREATE POLICY tenant_isolation ON ui_translations
  USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON ui_translations TO orchestra_app;
