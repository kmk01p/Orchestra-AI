// 테넌트 격리 검증 스크립트: "A 회사는 B 회사 데이터를 절대 볼 수 없다"를 실제로 확인한다.
// 앱과 똑같은 권한 낮은 계정(DATABASE_URL)으로 접속해서 시험한다.
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = join(root, ".env");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`${ok ? "✅" : "❌"} ${name}${detail ? "  — " + detail : ""}`);
};
async function asTenant(tid, fn) {
  await db.query("BEGIN");
  try {
    await db.query("SELECT set_config('app.tenant_id', $1, true)", [tid ?? ""]);
    return await fn();
  } finally {
    await db.query("ROLLBACK"); // 시험 데이터는 남기지 않는다 (지갑/테넌트는 아래에서 별도 커밋)
  }
}
const stamp = Date.now();
// 회원가입 → 로그인 세션 → 워크스페이스 생성 (실제 앱과 같은 경로)
const mk = async (name) => {
  const uid = (await db.query("SELECT auth_signup($1,'x',$2) AS id", [`${name}-${stamp}@test.local`, name])).rows[0].id;
  const tok = `tok-${name}-${stamp}`;
  await db.query("SELECT auth_create_session($1,$2,1)", [tok, uid]);
  const id = (await db.query("SELECT create_workspace($1,$2,'company') AS id", [tok, name])).rows[0].id;
  // 테스트용: 요금제를 Starter(팀장 최대 6명)로 바꾼다 (관리자 권한이 필요 없는 범위에서)
  return id;
};

const A = await mk("rls-test-A");
const B = await mk("rls-test-B");

await asTenant(A, async () => {
  await db.query(
    `INSERT INTO manager_bots (tenant_id, name, title, model_tier, soul_md) VALUES ($1,'노바','개발 팀장','coding','# SOUL')`, [A]);
  const own = await db.query("SELECT count(*)::int n FROM manager_bots");
  check("A는 자기 봇을 볼 수 있다", own.rows[0].n === 1);

  const tenants = await db.query("SELECT id FROM tenants");
  check("A에게는 tenants 테이블에 자기 회사 1행만 보인다", tenants.rows.length === 1 && tenants.rows[0].id === A);

  try {
    await db.query(`INSERT INTO manager_bots (tenant_id, name, title, model_tier, soul_md) VALUES ($1,'침입자','x','light','x')`, [B]);
    check("A가 B 회사 이름으로 봇을 만들 수 없다", false, "INSERT가 통과해버림");
  } catch (e) {
    check("A가 B 회사 이름으로 봇을 만들 수 없다", /row-level security/.test(e.message), e.message);
  }
});

await asTenant(B, async () => {
  const seen = await db.query("SELECT count(*)::int n FROM manager_bots");
  check("B에게는 A의 봇이 보이지 않는다", seen.rows[0].n === 0);
  const w = await db.query("SELECT tenant_id FROM credit_wallets");
  check("B는 자기 지갑만 본다", w.rows.length === 1 && w.rows[0].tenant_id === B);
  try {
    await db.query("UPDATE credit_wallets SET balance_credits = 99999999");
    check("앱 계정은 크레딧 잔액을 직접 수정할 수 없다", false);
  } catch (e) {
    check("앱 계정은 크레딧 잔액을 직접 수정할 수 없다", /permission denied/.test(e.message));
  }
});

await asTenant(null, async () => {
  const n = await db.query("SELECT count(*)::int n FROM manager_bots");
  check("테넌트 설정이 없으면 아무 데이터도 안 보인다", n.rows[0].n === 0);
});

await asTenant(A, async () => {
  // 플랜 한도: 무료 요금제는 팀원 8명까지 (9번째는 거부). 팀장·인사팀은 세지 않는다.
  await db.query("SAVEPOINT lim");
  try {
    for (let i = 1; i <= 9; i++)
      await db.query(`INSERT INTO manager_bots (tenant_id, name, title, model_tier, soul_md, role) VALUES ($1,$2,'팀원','light','x','member')`, [A, `봇${i}`]);
    check("무료 요금제는 팀원 9번째 채용이 막힌다", false);
  } catch (e) {
    check("무료 요금제는 팀원 9번째 채용이 막힌다", /PLAN_LIMIT/.test(e.message));
  }
  await db.query("ROLLBACK TO SAVEPOINT lim");
  // 일하는 팀장은 한 명뿐
  try {
    await db.query(`INSERT INTO manager_bots (tenant_id, name, title, model_tier, soul_md, role) VALUES ($1,'팀장1','팀장','light','x','lead')`, [A]);
    await db.query(`INSERT INTO manager_bots (tenant_id, name, title, model_tier, soul_md, role) VALUES ($1,'팀장2','팀장','light','x','lead')`, [A]);
    check("일하는 팀장은 한 회사에 한 명뿐", false);
  } catch (e) {
    check("일하는 팀장은 한 회사에 한 명뿐", /one_active_lead|duplicate key/.test(e.message));
  }
});

await asTenant(A, async () => {
  // 세션 레이블 형식 + 작성자-검수자 분리
  const bot = async (n, t) => (await db.query(
    `INSERT INTO manager_bots (tenant_id,name,title,model_tier,soul_md) VALUES ($1,$2,$3,'coding','x') RETURNING id`, [A, n, t])).rows[0].id;
  const dev = await bot("노바", "개발 팀장");
  const qa = await bot("베리", "QA 팀장");
  const proj = (await db.query(`INSERT INTO projects (tenant_id,name) VALUES ($1,'쇼핑몰') RETURNING id`, [A])).rows[0].id;
  const task = (await db.query(`INSERT INTO tasks (tenant_id,project_id,owner_bot_id,title) VALUES ($1,$2,$3,'결제 페이지') RETURNING id`, [A, proj, dev])).rows[0].id;
  const ins = (label, botId, purpose, reviews) => db.query(
    `INSERT INTO worker_sessions (tenant_id,task_id,manager_bot_id,label,purpose,reviews_session_id,model,token_budget)
     VALUES ($1,$2,$3,$4,$5,$6,'claude-sonnet-5-5',100000) RETURNING id`, [A, task, botId, label, purpose, reviews]);

  await db.query("SAVEPOINT s1");
  try { await ins("결제 페이지 작업", dev, "author", null); check("레이블 형식이 틀리면 세션 생성 거부", false); }
  catch (e) { check("레이블 형식이 틀리면 세션 생성 거부", /check constraint/.test(e.message)); await db.query("ROLLBACK TO SAVEPOINT s1"); }

  const author = (await ins("[노바 - 쇼핑몰 - 결제 페이지]", dev, "author", null)).rows[0].id;
  check("올바른 레이블 [팀장 - 프로젝트 - 주제] 은 통과", !!author);

  await db.query("SAVEPOINT s2");
  try { await ins("[노바 - 쇼핑몰 - 셀프리뷰]", dev, "review", author); check("작성한 팀장이 스스로 리뷰 불가", false); }
  catch (e) { check("작성한 팀장이 스스로 리뷰 불가", /REVIEW_RULE/.test(e.message)); await db.query("ROLLBACK TO SAVEPOINT s2"); }

  const review = (await ins("[베리 - 쇼핑몰 - 결제 페이지 리뷰]", qa, "review", author)).rows[0].id;
  check("다른 팀장(QA)의 별도 세션 리뷰는 통과", !!review);

  // 무한 루프 방어: 조직 규칙 max_round_trips=3
  await db.query(`INSERT INTO org_rules (tenant_id,version,rules_md,max_round_trips) VALUES ($1,1,'rules',3)`, [A]);
  await db.query(`UPDATE tasks SET round_trips = 3 WHERE id=$1`, [task]);
  try { await db.query(`UPDATE tasks SET round_trips = 4 WHERE id=$1`, [task]); check("왕복 4회째는 차단 (상한 3회)", false); }
  catch (e) { check("왕복 4회째는 차단 (상한 3회)", /LOOP_LIMIT/.test(e.message)); }
});

await asTenant(A, async () => {
  const before = (await db.query("SELECT balance_credits b FROM credit_wallets")).rows[0].b;
  const ok = (await db.query("SELECT record_usage('atlas','claude-haiku-5-5',1000,500,0,5000) ok")).rows[0].ok;
  const after = (await db.query("SELECT balance_credits b FROM credit_wallets")).rows[0].b;
  check("사용량 기록 시 크레딧이 원가만큼 차감된다 ($0.005 → 5 크레딧)", ok && Number(before) - Number(after) === 5);
  const huge = (await db.query("SELECT record_usage('worker','claude-opus-5-5',1,1,0,999999999999) ok")).rows[0].ok;
  check("잔액보다 큰 비용은 차감 거부 (마이너스 잔액 불가)", huge === false);
});

await asTenant(A, async () => {
  try { await db.query("SELECT email FROM users"); check("앱 계정은 전체 사용자 이메일 목록을 읽을 수 없다", false); }
  catch (e) { check("앱 계정은 전체 사용자 이메일 목록을 읽을 수 없다", /permission denied/.test(e.message)); }
});
await asTenant(A, async () => {
  await db.query("SELECT 1"); // A 테넌트에 쪽지 하나 넣고 커밋되지 않게 롤백
  await db.query(`INSERT INTO jobs (tenant_id, type) VALUES ($1, 'test')`, [A]);
  try { await db.query(`INSERT INTO jobs (tenant_id, type) VALUES ($1, 'test')`, [B]); check("A가 B 회사 작업 큐에 쪽지를 넣을 수 없다", false); }
  catch (e) { check("A가 B 회사 작업 큐에 쪽지를 넣을 수 없다", /row-level security/.test(e.message)); }
});
await asTenant(B, async () => {
  const n = (await db.query("SELECT count(*)::int n FROM bot_messages")).rows[0].n
    + (await db.query("SELECT count(*)::int n FROM deliverables")).rows[0].n;
  check("B는 다른 회사의 대화·산출물을 볼 수 없다", n === 0);
});

// 004: 회의·반복 업무도 회사끼리 섞이지 않는다
await asTenant(A, async () => {
  const bot = (await db.query(`INSERT INTO manager_bots (tenant_id, name, title, model_tier, soul_md) VALUES ($1,'루나','운영 팀장','light','# SOUL') RETURNING id`, [A])).rows[0].id;
  await db.query(`INSERT INTO meetings (tenant_id, topic, bot_ids) VALUES ($1,'A회의',$2)`, [A, [bot]]);
  await db.query(`INSERT INTO routines (tenant_id, bot_id, text, at_time, days) VALUES ($1,$2,'A반복','09:00',$3)`, [A, bot, [1,2,3,4,5]]);
  try { await db.query(`INSERT INTO routines (tenant_id, bot_id, text, at_time, days) VALUES ($1,$2,'침입','09:00',$3)`, [B, bot, [1]]); check("A가 B 회사에 반복 업무를 만들 수 없다", false); }
  catch (e) { check("A가 B 회사에 반복 업무를 만들 수 없다", /row-level security/.test(e.message)); }
});
await asTenant(B, async () => {
  const n = (await db.query("SELECT count(*)::int n FROM meetings")).rows[0].n + (await db.query("SELECT count(*)::int n FROM routines")).rows[0].n;
  check("B는 A의 회의·반복 업무를 볼 수 없다", n === 0);
});

// 005: AI 연결(잠근 키)도 회사끼리 섞이지 않는다
await asTenant(A, async () => {
  await db.query(`INSERT INTO ai_connections (tenant_id, provider, key_enc, key_hint) VALUES ($1,'gemini','x.y.z','••••test')`, [A]);
  try { await db.query(`INSERT INTO ai_connections (tenant_id, provider, key_enc, key_hint) VALUES ($1,'groq','x.y.z','••••evil')`, [B]); check("A가 B 회사에 AI 키를 넣을 수 없다", false); }
  catch (e) { check("A가 B 회사에 AI 키를 넣을 수 없다", /row-level security/.test(e.message)); }
});
await asTenant(B, async () => {
  check("B는 다른 회사의 AI 키를 볼 수 없다", (await db.query("SELECT count(*)::int n FROM ai_connections")).rows[0].n === 0);
});

// ───── v1.1: 회사 기억 · 상태 머신 · 넘기기 · 예산 · 샌드박스 기록 ─────
async function expectErr(name, sql, params, re) {
  await db.query("SAVEPOINT x");
  try { await db.query(sql, params); await db.query("RELEASE SAVEPOINT x"); check(name, false, "통과해버림"); }
  catch (e) { await db.query("ROLLBACK TO SAVEPOINT x"); check(name, re.test(e.message), e.message.split("\n")[0]); }
}
await asTenant(A, async () => {
  await db.query(`INSERT INTO tenant_memories (tenant_id, content, kind) VALUES ($1,'A의 비밀 기억','fact')`, [A]);
  await expectErr("A가 B 회사에 기억을 넣을 수 없다", `INSERT INTO tenant_memories (tenant_id, content) VALUES ($1,'침입')`, [B], /row-level security/);
  for (let i = 0; i < 20; i++) await db.query(`INSERT INTO tenant_memories (tenant_id, content, pinned) VALUES ($1,$2,true)`, [A, `고정 ${i}`]);
  await expectErr("고정 기억은 20개까지", `INSERT INTO tenant_memories (tenant_id, content, pinned) VALUES ($1,'고정 21',true)`, [A], /MEMORY_LIMIT/);
  await expectErr("종류가 틀린 기억은 거절", `INSERT INTO tenant_memories (tenant_id, content, kind) VALUES ($1,'x','secret')`, [A], /check/);
});
await asTenant(B, async () => {
  check("B는 A의 기억을 볼 수 없다", (await db.query("SELECT count(*)::int n FROM tenant_memories")).rows[0].n === 0);
});

await asTenant(A, async () => {
  const bot = async (name, role = "member") => (await db.query(
    `INSERT INTO manager_bots (tenant_id, name, title, model_tier, soul_md, role) VALUES ($1,$2,'t','light','# S',$3) RETURNING id`, [A, name, role])).rows[0].id;
  const m1 = await bot("상태1"), m2 = await bot("상태2"), m3 = await bot("상태3"), ld = await bot("상태팀장", "lead");
  const pr = (await db.query(`INSERT INTO projects (tenant_id, name) VALUES ($1,'상태시험') RETURNING id`, [A])).rows[0].id;
  const task = async () => (await db.query(`INSERT INTO tasks (tenant_id, project_id, owner_bot_id, title) VALUES ($1,$2,$3,'시험') RETURNING id`, [A, pr, m1])).rows[0].id;
  const t = await task();
  const set = (st) => `UPDATE tasks SET status = '${st}' WHERE id = $1`;
  await expectErr("상태 머신: 대기 → 끝 바로 가기 금지", set("done"), [t], /STATE_RULE/);
  await db.query(set("in_progress"), [t]); await db.query(set("in_review"), [t]);
  await expectErr("검수자 없이 끝낼 수 없다", set("done"), [t], /REVIEW_RULE/);
  await db.query(`UPDATE tasks SET reviewer_bot_id = $2 WHERE id = $1`, [t, m1]);
  await expectErr("만든 사람이 검수자면 끝낼 수 없다", set("done"), [t], /REVIEW_RULE/);
  await db.query(`UPDATE tasks SET reviewer_bot_id = $2 WHERE id = $1`, [t, m2]);
  await db.query(set("awaiting_approval"), [t]);
  await expectErr("결재 없이 실행(끝) 금지", set("done"), [t], /APPROVAL_RULE/);
  await db.query(`INSERT INTO approval_requests (tenant_id, task_id, requested_by, kind, summary, status) VALUES ($1,$2,$3,'production_deploy','배포','approved')`, [A, t, ld]);
  await db.query(set("done"), [t]);
  check("승인 뒤에는 끝낼 수 있다", (await db.query(`SELECT status FROM tasks WHERE id = $1`, [t])).rows[0].status === "done");
  await expectErr("끝난 일은 되돌릴 수 없다", set("queued"), [t], /STATE_RULE/);
  const ev = (await db.query(`SELECT to_status FROM task_events WHERE task_id = $1 ORDER BY id`, [t])).rows.map((r) => r.to_status).join(">");
  check(`상태 기록: ${ev}`, ev === "queued>in_progress>in_review>awaiting_approval>done");

  const t2 = await task();
  const ho = `INSERT INTO handoffs (tenant_id, task_id, from_bot_id, to_bot_id, reason) VALUES ($1,$2,$3,$4,'분야')`;
  await expectErr("팀장에게는 넘길 수 없다 (팀원끼리만)", ho, [A, t2, m1, ld], /HANDOFF_RULE/);
  await db.query(ho, [A, t2, m1, m2]); await db.query(ho, [A, t2, m2, m3]);
  await expectErr("넘기기는 한 작업에 2번까지", ho, [A, t2, m3, m1], /HANDOFF_LIMIT/);

  const sess = `INSERT INTO worker_sessions (tenant_id, task_id, manager_bot_id, label, purpose, model, token_budget, status) VALUES ($1,$2,$3,'[가 - 나 - 다]','author','m',100,'running') RETURNING id`;
  const w = (await db.query(sess, [A, t2, m1])).rows[0].id;
  await db.query(`UPDATE worker_sessions SET tokens_used = 500, status = 'completed' WHERE id = $1`, [w]);
  check("예산을 넘긴 세션은 '예산 초과 종료'로 바뀜", (await db.query(`SELECT status FROM worker_sessions WHERE id = $1`, [w])).rows[0].status === "killed_budget");
  for (let i = 0; i < 5; i++) await db.query(sess, [A, t2, m1]);
  await expectErr("한 작업의 작성 세션 수 상한 (무한 반복 이중 방어)", sess, [A, t2, m1], /LOOP_LIMIT/);

  await db.query(`INSERT INTO sandbox_runs (tenant_id, task_id, command, exit_code) VALUES ($1,$2,'node t.js',0)`, [A, t2]);
  await expectErr("A가 B 회사에 실행 기록을 넣을 수 없다", `INSERT INTO sandbox_runs (tenant_id, task_id, command) VALUES ($1,$2,'x')`, [B, t2], /row-level security|foreign key/);
});
await asTenant(B, async () => {
  const n = (await db.query("SELECT count(*)::int n FROM sandbox_runs")).rows[0].n + (await db.query("SELECT count(*)::int n FROM task_events")).rows[0].n;
  check("B는 A의 실행 기록·상태 기록을 볼 수 없다", n === 0);
});

await db.end();
console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
process.exit(fail ? 1 : 0);
