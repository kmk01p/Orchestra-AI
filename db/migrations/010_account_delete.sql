-- v1.0 배포 준비: 계정 삭제 (내 정보 → 계정 지우기)
-- 내가 '주인'인 회사(다른 사람이 없을 때)와 그 안의 모든 데이터(봇·대화·결과물·AI 키)를 지우고, 계정도 지운다.
ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_decided_by_fkey;
ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION auth_delete_account(p_user uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  WITH mine AS (
    SELECT m.tenant_id FROM memberships m
     WHERE m.user_id = p_user AND m.role = 'owner'
       AND NOT EXISTS (SELECT 1 FROM memberships o WHERE o.tenant_id = m.tenant_id AND o.user_id <> p_user)
  ), gone AS (DELETE FROM tenants t USING mine WHERE t.id = mine.tenant_id RETURNING t.id)
  SELECT count(*) INTO n FROM gone;
  DELETE FROM users WHERE id = p_user;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION auth_delete_account(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_delete_account(uuid) TO orchestra_app;

-- 오래된 로그인 시도 기록 정리용 (하루 지난 것)
CREATE OR REPLACE FUNCTION auth_attempts_gc() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$ DELETE FROM auth_attempts WHERE created_at < now() - interval '1 day' $$;
REVOKE ALL ON FUNCTION auth_attempts_gc() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_attempts_gc() TO orchestra_app;
