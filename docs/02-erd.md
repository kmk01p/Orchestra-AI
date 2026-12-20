# 2. 데이터베이스 설계 (ERD)

실제 SQL: [`001_init.sql`](../db/migrations/001_init.sql), [`002_memory_pgvector.sql`](../db/migrations/002_memory_pgvector.sql), [`003_orchestration.sql`](../db/migrations/003_orchestration.sql)

```mermaid
erDiagram
  plans ||--o{ tenants : "요금제"
  tenants ||--o{ memberships : ""
  users ||--o{ memberships : ""
  tenants ||--|| credit_wallets : "크레딧 지갑"
  tenants ||--o{ credit_ledger : "충전/사용 장부"
  tenants ||--o{ org_rules : "공통 조직 규칙(버전)"
  tenants ||--o{ onboarding_sessions : "아틀라스 인터뷰"
  tenants ||--o{ manager_bots : "팀장 봇(SOUL.md)"
  tenants ||--o{ projects : ""
  projects ||--o{ tasks : "칸반 카드"
  manager_bots ||--o{ tasks : "담당"
  tasks ||--o{ handoffs : "핸드오프"
  tasks ||--o{ worker_sessions : "워커 세션"
  worker_sessions ||--o| worker_sessions : "리뷰 대상(작성 세션)"
  worker_sessions ||--o{ session_events : "세션 로그"
  tasks ||--o{ approval_requests : "승인 인박스"
  worker_sessions ||--o{ usage_events : "토큰 사용량"
  tenants ||--o{ tenant_memories : "pgvector 기억"
  users ||--o{ auth_sessions : "로그인 세션"
  manager_bots ||--o{ team_members : "팀원(워커)"
  team_members ||--o{ worker_sessions : "실행"
  tasks ||--o{ deliverables : "결과물(버전)"
  manager_bots ||--o{ bot_messages : "1:1 대화"
  tenants ||--o{ activity_log : "오피스 소식"
  tenants ||--o{ jobs : "할 일 대기열"
```

## 테이블 한 줄 설명

| 테이블 | 역할 |
|---|---|
| `plans` | 요금제별 한도 (팀장 수, 동시 워커 수, 월 크레딧) |
| `tenants` | 고객 워크스페이스 = 하나의 AI 회사/캠퍼스 |
| `users`, `memberships` | 사람 계정과 워크스페이스 소속·권한 |
| `credit_wallets`, `credit_ledger` | 선불 크레딧 잔액과 모든 입출금 장부 |
| `org_rules` | 공통 조직 규칙(하네스) 본문 + 왕복 상한 + 세션 토큰 예산 (버전 관리) |
| `onboarding_sessions` | 아틀라스 인터뷰 대화 기록과 제안된 조직도 JSON |
| `manager_bots` | 팀장 봇: 이름, 직책, R&R, 핸드오프 기준, 모델 등급, SOUL.md, 정규직/계약직, 퇴사 상태 |
| `projects`, `tasks` | 프로젝트와 칸반 카드 (대기/진행/리뷰/승인대기/완료) |
| `handoffs` | 팀장 간 업무 이관 기록 |
| `worker_sessions` | 실무 세션: `[팀장 - 프로젝트 - 주제]` 레이블, 작성/리뷰 구분, 토큰 예산·사용량, 샌드박스 ID |
| `session_events` | 세션 로그 (메시지, 도구 호출, 산출물) |
| `approval_requests` | 사람 결재가 필요한 되돌릴 수 없는 결정 |
| `usage_events` | LLM 호출 1건당 1행: 모델, 토큰, 실제 원가, 차감 크레딧 |
| `tenant_memories` | 회사별 장기 기억 (pgvector 의미 검색) |
| `auth_sessions` | 로그인 세션 (토큰은 SHA-256 해시만 저장) |
| `team_members` | 팀장 아래 실무 팀원 (워커 세션을 여는 주체) |
| `deliverables` | 작업 결과물, 고칠 때마다 버전 +1 |
| `bot_messages` | 대표 ↔ 팀장 1:1 대화 |
| `activity_log` | 오피스 하단 소식줄 |
| `meetings` | 회의: 주제·목표·참가자·비판 역할·라운드·발언 순서·상태(진행/일시정지/정리 중/끝/취소)·대화 기록·회의록 (004) |
| `routines` | 반복 업무: 담당 팀장·할 말·시각·요일·서울 시간·켜짐/꺼짐·마지막 실행 (004) |
| `jobs` | 엔진이 처리할 할 일 대기열 (팀장 분배, 워커 실행, 검수, 결재 후속, 회의, 출근/퇴사) |

`manager_bots` 에는 3D 오피스용 상태도 있습니다: `activity`(퇴근·출근 중·쉬는 중·일하는 중·동료에게 가는 중·회의 중·결재 대기·퇴근 중), `activity_label`(머리 위 작업 이름), `activity_target`(걸어갈 동료), `desk`(자리 번호).

004에서 더해진 칸: `tenants.owner_profile`(내 정보), `tasks.dispatched`(준비됨=false), `tasks.depends_on`(앞 작업), `tasks.reviewer_bot_id`(지정 검수자), `tasks.source`(chat·meeting·recipe·board·routine), `org_rules.daily_credit_cap`, `org_rules.approval_kinds`(결재 받을 일 목록). 함수 `fire_due_routines()`가 하루 한 번씩만 반복 업무 쪽지를 넣습니다.

## 보안 격리: 3겹 방어

1. **앱 계정 분리** — 앱은 `orchestra_app` 계정으로만 접속. 이 계정은 RLS를 우회할 수 없고(NOBYPASSRLS), 테이블 삭제·생성 권한도 없다.
2. **RLS (행 단위 보안)** — 모든 업무 테이블에 `tenant_id = current_tenant_id()` 정책. 앱은 요청마다 트랜잭션 안에서 `app.tenant_id`를 설정한다(`withTenant`). 설정을 깜빡하면 데이터가 '하나도' 안 보인다 (새는 쪽이 아니라 막히는 쪽으로 실패).
3. **돈 관련 테이블은 함수로만 변경** — 앱 계정은 지갑·장부·사용량을 SELECT만 할 수 있고, 차감은 `record_usage()` 함수가 현재 테넌트 지갑에서만 처리한다. 잔액은 CHECK 제약으로 0 미만 불가.

## 하네스 규칙의 DB 강제

| 규칙 | 강제 방법 |
|---|---|
| 세션 레이블 `[팀장 - 프로젝트 - 주제]` | `worker_sessions.label` 정규식 CHECK |
| 작성자-검수자 분리 | 리뷰 세션은 반드시 다른 작성 세션을 가리키고, 작성 팀장과 다른 팀장이어야 함 (트리거) |
| 무한 루프 방어 | `tasks.round_trips`가 `org_rules.max_round_trips` 초과 시 거부 (트리거) |
| 플랜별 인원 제한 | 활성 팀장 수가 요금제 한도 초과 시 채용 거부 (트리거, 시스템 봇 아틀라스는 제외) |
| 예산 상한 | `worker_sessions.token_budget` + 지갑 잔액 CHECK + 자동 강등 |

모두 `npm run test:rls`로 자동 검증된다 (18개 항목: 위 규칙 + 다른 회사의 대기열·대화·결과물 접근 차단, 사용자 테이블 직접 조회 차단).


### v0.6 ~ v0.7에서 더해진 것
- `ai_connections` (005): 회사별 무료 AI 연결. provider(gemini·groq·openrouter·custom·anthropic), base_url, `key_enc`(AES-256-GCM, APP_SECRET), key_hint(끝 4자리), models(난이도별 모델), priority, enabled, last_error. RLS로 회사끼리 격리. 연결한 AI 호출은 `record_usage`에서 0코인.
- `tenant_files` (015): 회사별 참고 파일. name, mime, size, data(원본 bytea), text(뽑은 글자), note(못 읽은 이유). RLS. `bot_messages.file_ids`·`tasks.file_ids`(uuid[])는 대화에서 고른 파일.
- `org_rules.auto_offduty_minutes`(기본 20) · `daily_call_cap`(기본 300) · `saver_at_pct`(기본 80) (006): 인사팀 비용 관리.
- `tenants.hr_flags` (006): 아틀라스가 '알뜰 모드'·'한도 도달'을 하루 한 번만 알리도록 날짜 기록.
- `usage_today` 뷰에 `calls`(오늘 AI 호출 수) 추가, 함수 `hr_auto_offduty()`: 맡은 일 없고 회의 중이 아닌 쉬는 팀장을 퇴근시키고 아틀라스가 알림.
- 007: 아틀라스 직함을 '인사팀 · 비용 관리'로.

## v1.0 변경: 팀장 1명 + 분야별 팀원 (마이그레이션 008~010)
- `manager_bots.role` (`lead` · `member` · `hr`), `field`(분야: 개발·리서치·디자인·마케팅·검수…), `parent_id`(팀원의 팀장) (008). 기본값은 `member` (009).
- 회사마다 **활동 중인 팀장은 1명만**: `UNIQUE INDEX one_active_lead ON manager_bots (tenant_id) WHERE role='lead' AND status='active'` (009). 예전 여러 팀장 회사는 첫 팀장만 남기고 팀원으로 바꿔요.
- 무료 요금제 이름 '무료', 팀원 최대 8명 (008).
- 대화(`bot_messages`)는 팀장에게만. 팀원 작업 보고·인사팀 알림도 팀장 대화방에 쌓여요(인사팀 알림은 `author='system'`).
- `tasks.owner_bot_id`는 실제로 일한 팀원, `depends_on`으로 1~3단계 이어하기. 검수는 다른 팀원(검수 분야 우선).
- 계정 삭제 (010): `auth_delete_account(user)` 가 그 사람이 혼자 가진 회사와 데이터를 지우고 계정을 삭제. `approval_requests.decided_by` 는 삭제 시 NULL. `auth_attempts_gc()` 로 오래된 로그인 시도 기록 정리.
- `auth_attempts`: 로그인·가입 시도 기록(이메일·IP는 sha256으로만 저장) → 잠금 판단.

## v1.1 변경: 회사 기억 · 상태 머신 · 샌드박스 (마이그레이션 011~013)
- **회사 기억 (011, 012)**: `tenant_memories` 에 `kind`(선호·사실·결정·한 일·메모), `source`(대표·팀장·자동), `pinned`, `uses`, `task_id` 추가. RLS로 회사별 분리.
  - 트리거 `trim_tenant_memories`: 고정 안 된 기억은 회사당 최근 500개만 남김. `limit_pinned_memories`: 고정은 20개까지(`MEMORY_LIMIT`).
  - `embedding vector(768)` + hnsw(cosine) 인덱스 (pgvector가 있을 때만, `@requires-extension vector`).
  - `manager_bots.soul_extra`(1500자): 대표가 SOUL.md 끝에 덧붙이는 지시.
- **상태 머신 (013)**: `enforce_task_transition` 이 허락된 순서만 통과시킴.
  - 대기 → 진행/실패 · 진행 → 검수/대기/실패 · 검수 → 대기/결재 대기/끝/실패 · 결재 대기 → 끝/대기/실패 · 실패 → 대기 · 끝은 마지막.
  - `REVIEW_RULE`: 검수에서 끝/결재로 가려면 만든 사람과 다른 검수자가 있어야 함. `APPROVAL_RULE`: 결재 대기 → 끝은 승인된 결재가 있어야 함.
  - `task_events`: 상태·담당자 변화를 모두 기록(감사 로그).
- **넘기기**: `enforce_handoff_rule` → 한 작업에 2번까지(`HANDOFF_LIMIT`), 같은 회사의 일하는 팀원에게만(`HANDOFF_RULE`).
- **무한 반복·예산**: `enforce_session_count` → 작업당 만들기 세션은 `max_round_trips + 3` 까지(`LOOP_LIMIT`). `enforce_session_budget` → 토큰 예산을 넘으면 세션을 `killed_budget` 으로 바꾸고 엔진이 작업을 멈춤.
- **sandbox_runs**: 코드 실행 기록(명령, 종료 코드, 시간 초과, 걸린 시간, 출력, 만들어진 파일). RLS로 회사별 분리, 앱은 읽기·쓰기만(수정·삭제 불가).

## v1.2 변경: 언어 (마이그레이션 014)
- `tenants.language` (기본 'ko'): 회사 언어. AI 팀 답과 엔진 알림이 이 언어로.
- `ui_translations (tenant_id, lang, dict jsonb, keys)`: 회사 AI로 번역한 화면 사전. RLS로 회사끼리 분리.
