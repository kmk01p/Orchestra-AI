-- 006: 인사팀(아틀라스) 비용 관리
--  · 일이 없는 팀장은 N분 뒤 자동 퇴근 (AI 호출이 생길 틈을 없앤다)
--  · 하루 AI 호출 한도 (무료 AI 한도·폭주 방지) + 한도의 일정 비율을 넘으면 '알뜰 모드'(가벼운 모델로)
ALTER TABLE org_rules
  ADD COLUMN auto_offduty_minutes int DEFAULT 20 CHECK (auto_offduty_minutes IS NULL OR auto_offduty_minutes BETWEEN 5 AND 480),
  ADD COLUMN daily_call_cap int DEFAULT 300 CHECK (daily_call_cap IS NULL OR daily_call_cap BETWEEN 10 AND 100000),
  ADD COLUMN saver_at_pct int NOT NULL DEFAULT 80 CHECK (saver_at_pct BETWEEN 10 AND 100);
ALTER TABLE tenants ADD COLUMN hr_flags jsonb NOT NULL DEFAULT '{}'::jsonb; -- 하루 한 번만 알리기용 표시

CREATE OR REPLACE VIEW usage_today WITH (security_invoker = true) AS
  SELECT COALESCE(SUM(credits_charged), 0)::int AS credits, COUNT(*)::int AS calls FROM usage_events
   WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul';
GRANT SELECT ON usage_today TO orchestra_app;

-- 자동 퇴근: 엔진이 30초마다 부른다. 여러 회사를 한 번에 봐야 해서 SECURITY DEFINER, 하는 일은 '쉬는 팀장 퇴근'뿐.
-- 맡은 일(진행·검수·결재 대기·시작된 대기 카드)이 있거나 회의 중이면 건드리지 않는다.
CREATE OR REPLACE FUNCTION hr_auto_offduty() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  WITH idle AS (
    SELECT b.id, b.tenant_id, b.name FROM manager_bots b
      JOIN org_rules r ON r.tenant_id = b.tenant_id AND r.is_active
     WHERE r.auto_offduty_minutes IS NOT NULL AND b.status = 'active' AND NOT b.is_system AND b.activity = 'idle'
       AND b.activity_at < now() - make_interval(mins => r.auto_offduty_minutes)
       AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.owner_bot_id = b.id
                         AND (t.status IN ('in_progress', 'in_review', 'awaiting_approval') OR (t.status = 'queued' AND t.dispatched)))
       AND NOT EXISTS (SELECT 1 FROM meetings m WHERE m.tenant_id = b.tenant_id AND m.status IN ('running', 'paused', 'summarizing') AND b.id = ANY (m.bot_ids))
     FOR UPDATE OF b SKIP LOCKED
  ), upd AS (
    UPDATE manager_bots b SET activity = 'leaving', activity_label = '인사팀: 일이 없어 퇴근', activity_target = NULL, activity_at = now()
      FROM idle WHERE b.id = idle.id RETURNING idle.id, idle.tenant_id, idle.name
  ), settle AS (
    INSERT INTO jobs (tenant_id, type, payload, run_at)
    SELECT tenant_id, 'bot.settle', jsonb_build_object('botId', id, 'expect', 'leaving'), now() + interval '6 seconds' FROM upd
  ), per AS (
    SELECT tenant_id, string_agg(name, ', ') AS names, count(*) AS c FROM upd GROUP BY tenant_id
  ), logged AS (
    INSERT INTO activity_log (tenant_id, text)
    SELECT tenant_id, '인사팀: 일이 없는 ' || names || ' 퇴근 (AI 사용 절약)' FROM per
  )
  INSERT INTO bot_messages (tenant_id, bot_id, author, content)
  SELECT per.tenant_id, a.id, 'bot', '일이 없는 ' || per.names || '을(를) 퇴근시켰어요. 쉬는 동안에는 AI를 쓰지 않아요. 말을 걸면 바로 다시 출근해요.'
    FROM per JOIN manager_bots a ON a.tenant_id = per.tenant_id AND a.is_system AND a.status = 'active';
  SELECT count(*) INTO n FROM manager_bots WHERE false; -- (위 CTE가 모두 실행됨)
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION hr_auto_offduty() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hr_auto_offduty() TO orchestra_app;
