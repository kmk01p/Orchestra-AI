-- =====================================================================
-- 018 — 팀원 문서 양식 (v1.4)
-- 보고서를 쓰는 팀원에게 양식을 정해 두면, 결과물을 그 양식의 순서·항목·표 모양대로 쓴다.
-- 양식은 글(doc_template)로 쓰거나, 올린 참고 파일 하나(template_file_id)를 고른다. 파일이 지워지면 양식도 풀린다.
-- =====================================================================
ALTER TABLE manager_bots ADD COLUMN IF NOT EXISTS doc_template text CHECK (doc_template IS NULL OR length(doc_template) <= 8000);
ALTER TABLE manager_bots ADD COLUMN IF NOT EXISTS template_file_id uuid REFERENCES tenant_files(id) ON DELETE SET NULL;
