-- =====================================================================
-- 028 — 익명 사용 통계 (v2.4). 설치형(혼자 쓰는 앱)에서만 쓴다
-- 동의(consent = 'yes')하기 전에는 아무것도 내보내지 않는다. 내보내는 것은 '횟수'뿐이고 제목·내용·이름은 넣지 않는다.
-- 체험 모드(model = 'mock')의 연습용 답은 세지 않는다.
-- =====================================================================
CREATE TABLE IF NOT EXISTS usage_state (
  one        boolean PRIMARY KEY DEFAULT true CHECK (one),
  consent    text CHECK (consent IN ('yes', 'no')),       -- NULL = 아직 묻지 않음
  install_id uuid,                                        -- 동의할 때 만드는 무작위 번호. 동의를 거두면 지운다
  sent_to    timestamptz,                                 -- 여기까지는 보냈다
  pending    jsonb                                        -- 보내는 중인 묶음 (실패하면 똑같은 것을 다시 보내 두 번 세지 않는다)
);
INSERT INTO usage_state (one) VALUES (true) ON CONFLICT DO NOTHING;

-- 한 문항 설문: "직접 했다면 얼마나 걸렸을까요?" (manual_min NULL = 건너뜀)
CREATE TABLE IF NOT EXISTS usage_answers (
  task_id    uuid PRIMARY KEY,
  manual_min int CHECK (manual_min BETWEEN 1 AND 10000),
  actual_min int NOT NULL CHECK (actual_min >= 1),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON usage_state TO orchestra_app;
GRANT SELECT, INSERT ON usage_answers TO orchestra_app;

-- 진짜 AI로 일한 적이 있는지 (여러 프로젝트를 한 번에 봐야 해서 SECURITY DEFINER)
CREATE OR REPLACE FUNCTION usage_any() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM worker_sessions WHERE status = 'completed' AND model <> 'mock')
$$;

-- 지난번 이후의 횟수를 한 묶음으로 만든다. 동의가 없거나 새로 셀 것이 없으면 NULL
CREATE OR REPLACE FUNCTION usage_collect() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s usage_state; till timestamptz := now(); r record; d int; a jsonb;
BEGIN
  SELECT * INTO s FROM usage_state FOR UPDATE;
  IF s.consent IS DISTINCT FROM 'yes' OR s.install_id IS NULL THEN RETURN NULL; END IF;
  IF s.pending IS NOT NULL THEN RETURN s.pending; END IF;
  SELECT count(*)::int AS runs, COALESCE(sum(tokens_used), 0)::bigint AS tokens, max(ended_at) AS last INTO r
    FROM worker_sessions WHERE status = 'completed' AND model <> 'mock' AND ended_at > s.sent_to AND ended_at <= till;
  SELECT count(*)::int INTO d FROM deliverables v WHERE v.created_at > s.sent_to AND v.created_at <= till
     AND EXISTS (SELECT 1 FROM worker_sessions w WHERE w.task_id = v.task_id AND w.model <> 'mock');
  SELECT COALESCE(jsonb_agg(jsonb_build_object('manual', manual_min, 'actual', actual_min)), '[]') INTO a
    FROM usage_answers WHERE manual_min IS NOT NULL AND created_at > s.sent_to AND created_at <= till;
  IF r.runs = 0 AND d = 0 AND a = '[]'::jsonb THEN RETURN NULL; END IF;
  UPDATE usage_state SET pending = jsonb_build_object('v', 1, 'batch', gen_random_uuid(), 'id', s.install_id, 'till', till,
      'day', to_char(COALESCE(r.last, till) AT TIME ZONE 'UTC', 'YYYY-MM-DD'), 'runs', r.runs, 'docs', d, 'tokens', r.tokens, 'answers', a)
    RETURNING pending INTO a;
  RETURN a;
END $$;

-- 서버가 잘 받았다고 하면 그 묶음을 비운다
CREATE OR REPLACE FUNCTION usage_ack(p_batch text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE usage_state SET sent_to = (pending->>'till')::timestamptz, pending = NULL WHERE pending->>'batch' = p_batch
$$;
REVOKE ALL ON FUNCTION usage_any(), usage_collect(), usage_ack(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION usage_any(), usage_collect(), usage_ack(text) TO orchestra_app;
