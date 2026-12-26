-- 027: 쪽지를 잃어버린 일 되살리기
-- 앱이 도중에 꺼지면 작업은 '대기·하는 중'인데 엔진이 꺼낼 쪽지가 없는 경우가 생긴다. 그대로 두면 영원히 기다리므로 찾아서 다시 넣는다.
CREATE OR REPLACE FUNCTION revive_tasks(p_idle interval DEFAULT interval '10 minutes') RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; n int := 0;
BEGIN
  FOR r IN
    SELECT t.id, t.tenant_id, (SELECT count(*) FROM jobs j WHERE j.tenant_id = t.tenant_id AND j.payload->>'taskId' = t.id::text AND j.payload ? '_revived'
                                 AND j.created_at > now() - interval '1 day') AS tries
      FROM tasks t
     WHERE t.status IN ('queued', 'in_progress', 'in_review') AND t.dispatched AND t.plan_state IS DISTINCT FROM 'proposed'
       AND t.updated_at < now() - p_idle
       AND (t.start_at IS NULL OR t.start_at < now() - p_idle) AND (t.resume_at IS NULL OR t.resume_at < now() - p_idle)
       -- 앞 작업을 기다리는 일은 정상이다
       AND NOT EXISTS (SELECT 1 FROM tasks d WHERE (d.id = t.depends_on OR d.id = ANY(t.after_ids)) AND d.status <> 'done')
       -- 살아 있는 쪽지: 기다리는 것, 또는 1분마다 '하는 중' 표시를 남기고 있는 것
       AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.tenant_id = t.tenant_id AND j.payload->>'taskId' = t.id::text
                         AND (j.status = 'queued' OR (j.status = 'running' AND (j.attempts < 3 OR j.locked_at > now() - interval '5 minutes'))))
     FOR UPDATE OF t SKIP LOCKED
  LOOP
    UPDATE jobs SET status = 'failed', last_error = 'lost' WHERE tenant_id = r.tenant_id AND payload->>'taskId' = r.id::text AND status = 'running';
    UPDATE worker_sessions SET status = 'failed', ended_at = now() WHERE task_id = r.id AND status IN ('running', 'queued');
    IF r.tries >= 3 THEN -- 되살려도 자꾸 사라지면 멈춘 것으로 보여 준다 (AI 사용량을 끝없이 쓰지 않게)
      UPDATE tasks SET status = 'failed', updated_at = now() WHERE id = r.id;
    ELSE
      UPDATE tasks SET status = 'queued', start_at = NULL, resume_at = NULL, updated_at = now() WHERE id = r.id;
      INSERT INTO jobs (tenant_id, type, payload) VALUES (r.tenant_id, 'worker.run', jsonb_build_object('taskId', r.id, '_revived', true));
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION revive_tasks(interval) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION revive_tasks(interval) TO orchestra_app;
