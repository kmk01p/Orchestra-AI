-- v1.0: 한 회사에 일하는 팀장은 딱 한 명 (대표의 대화 창구가 둘이 되지 않게)
-- v0.x에서 만든 회사(팀장 여러 명)는 첫 자리 팀장을 팀장으로 두고, 나머지는 그 밑 팀원으로 옮긴다.
WITH ranked AS (
  SELECT id, tenant_id, row_number() OVER (PARTITION BY tenant_id ORDER BY desk, hired_at) AS rn
    FROM manager_bots WHERE role = 'lead' AND status = 'active'
)
UPDATE manager_bots b
   SET role = 'member',
       field = COALESCE(b.field, NULLIF(split_part(b.title, ' ', 1), ''), '일반'),
       parent_id = (SELECT r1.id FROM ranked r1 WHERE r1.tenant_id = b.tenant_id AND r1.rn = 1)
  FROM ranked r
 WHERE r.id = b.id AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS one_active_lead ON manager_bots (tenant_id) WHERE role = 'lead' AND status = 'active';

-- 앞으로 role 없이 넣은 봇은 팀원으로 본다
ALTER TABLE manager_bots ALTER COLUMN role SET DEFAULT 'member';
