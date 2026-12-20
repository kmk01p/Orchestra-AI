-- 005: 무료 AI 연결 (사용자가 직접 받은 무료 API 키로 일하기)
-- 비영리·무료 구조: 회사(테넌트)마다 제미나이·Groq·OpenRouter 같은 AI의 '자기 키'를 연결한다.
-- 키는 서버에서 AES-256-GCM으로 잠가 저장하고, 화면에는 끝 4자리만 보여 준다.

CREATE TABLE ai_connections (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  provider    text NOT NULL CHECK (provider IN ('gemini', 'groq', 'openrouter', 'anthropic', 'custom')),
  base_url    text,                                  -- custom 일 때만 (예: 내 컴퓨터의 Ollama)
  key_enc     text NOT NULL,                         -- 잠근 키 (iv.tag.data, base64)
  key_hint    text NOT NULL,                         -- 끝 4자리
  models      jsonb NOT NULL DEFAULT '{}'::jsonb,    -- {"reasoning":[..],"coding":[..],"light":[..]}
  priority    int NOT NULL DEFAULT 0,                -- 작을수록 먼저 사용
  enabled     boolean NOT NULL DEFAULT true,
  last_error  text,
  last_ok_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, provider)
);
ALTER TABLE ai_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON ai_connections USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON ai_connections TO orchestra_app;

-- 무료 AI 호출(원가 0)은 코인을 차감하지 않는다. (예전에는 최소 1코인)
CREATE OR REPLACE FUNCTION record_usage(
  p_source text, p_model text, p_input int, p_output int, p_cache_read int,
  p_cost_usd_micros bigint, p_worker_session_id uuid DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  tid uuid := current_tenant_id();
  credits bigint := CASE WHEN p_cost_usd_micros <= 0 THEN 0 ELSE GREATEST(1, ceil(p_cost_usd_micros / 1000.0)::bigint) END;
  ok boolean;
  ev bigint;
BEGIN
  IF tid IS NULL THEN RAISE EXCEPTION 'NO_TENANT'; END IF;
  IF credits > 0 THEN
    UPDATE credit_wallets SET balance_credits = balance_credits - credits, updated_at = now()
     WHERE tenant_id = tid AND balance_credits >= credits;
    ok := FOUND;
  ELSE
    ok := true;
  END IF;
  INSERT INTO usage_events (tenant_id, worker_session_id, source, model, input_tokens, output_tokens,
                            cache_read_tokens, cost_usd_micros, credits_charged)
  VALUES (tid, p_worker_session_id, p_source, p_model, p_input, p_output, p_cache_read,
          p_cost_usd_micros, CASE WHEN ok THEN credits ELSE 0 END)
  RETURNING id INTO ev;
  IF ok AND credits > 0 THEN
    INSERT INTO credit_ledger (tenant_id, delta, reason, usage_event_id) VALUES (tid, -credits, 'usage', ev);
  END IF;
  IF p_worker_session_id IS NOT NULL THEN
    UPDATE worker_sessions SET tokens_used = tokens_used + p_input + p_output
     WHERE id = p_worker_session_id AND tenant_id = tid;
  END IF;
  RETURN ok;
END $$;
