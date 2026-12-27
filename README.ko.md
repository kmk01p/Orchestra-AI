# 오케스트라: 팀장 한 명에게 말하면 AI 팀이 일해요 (v1.0.1)

[English](README.md) · 한국어

[![오케스트라 오피스에서 AI 팀원들이 자리에 앉아 일하는 모습](docs/screens/office-ko.jpg)](https://orchestra-ai-team.vercel.app/demo?lang=ko&start=office)

오피스에서 누가 무슨 일을 하는지 볼 수 있어요. 그림을 누르면 설치 없이 바로 체험할 수 있어요.

**대표(나) → 팀장 1명 → 분야별 팀원** 구조의 AI 회사 / AI 가상 학교를 만드는 오픈소스·비영리 서비스입니다.
나는 팀장하고만 대화하고, 팀장이 개발·리서치·디자인·마케팅 팀원에게 일을 나눠 맡겨요.
검수 팀원이 확인하고, 되돌릴 수 없는 일(배포·발송·결제)만 내가 결재해요.
무료 AI 키(Gemini · Groq · OpenRouter 무료 모델 · 직접 입력)로 돌아가서 쓰는 사람도, 운영하는 사람도 돈이 들지 않아요.

- 📘 [기술 스택](docs/01-tech-stack.md) · 🗂️ [DB 설계 + 보안 격리](docs/02-erd.md) · 🚀 [배포 안내서](docs/05-deploy.md)
- 🖼️ 화면 미리보기: `docs/screens/v10/`, `docs/screens/v11/` (회사 기억·설명서·코드 실행)

## 설치 파일 받기 (Mac · Windows · Linux)

| 컴퓨터 | 파일 |
|---|---|
| Windows 10 / 11 | [Orchestra-1.0.1-win-x64.exe](https://github.com/kmk01p/Orchestra-AI/releases/download/v1.0.1/Orchestra-1.0.1-win-x64.exe) |
| 애플 칩 Mac (M1 이상) | [Orchestra-1.0.1-mac-arm64.zip](https://github.com/kmk01p/Orchestra-AI/releases/download/v1.0.1/Orchestra-1.0.1-mac-arm64.zip) |
| 인텔 칩 Mac | [Orchestra-1.0.1-mac-x64.zip](https://github.com/kmk01p/Orchestra-AI/releases/download/v1.0.1/Orchestra-1.0.1-mac-x64.zip) |
| 리눅스: 우분투 22.04 이상, 민트, 데비안 (인텔·AMD 64비트) | [Orchestra-1.0.1-linux-x64.deb](https://github.com/kmk01p/Orchestra-AI/releases/download/v1.0.1/Orchestra-1.0.1-linux-x64.deb) |
| 그 밖의 리눅스 (인텔·AMD 64비트) | [Orchestra-1.0.1-linux-x64.AppImage](https://github.com/kmk01p/Orchestra-AI/releases/download/v1.0.1/Orchestra-1.0.1-linux-x64.AppImage) |

아직 공식 서명과 공증을 받기 전이라 Windows나 macOS 경고가 표시될 수 있어요.

- Windows: SmartScreen 창이 나오면 **추가 정보**, **실행**을 차례로 누르세요.
- Mac: 막히면 **시스템 설정 › 개인정보 보호 및 보안**에서 **그래도 열기**를 누르세요.
- 리눅스 `.deb`: 소프트웨어 설치 프로그램으로 열거나, 받은 폴더에서 `sudo apt install ./Orchestra-1.0.1-linux-x64.deb`를 실행하고 앱 메뉴에서 Orchestra를 여세요.
- 리눅스 `.AppImage`: 파일을 오른쪽 클릭해 **속성**에서 **프로그램으로 실행**을 허용한 뒤 두 번 누르세요.

**받은 파일이 원본인지 확인하기:** 설치 파일은 [GitHub Releases](https://github.com/kmk01p/Orchestra-AI/releases/tag/v1.0.1)에, 확인값(SHA-256)은 [SHA256SUMS.txt](https://github.com/kmk01p/Orchestra-AI/releases/download/v1.0.1/SHA256SUMS.txt)에 있어요. Mac 터미널에서는 `shasum -a 256 <파일>`, 리눅스에서는 `sha256sum <파일>`, Windows PowerShell에서는 `Get-FileHash <파일>`을 실행하세요. 값이 같으면(대소문자는 상관없어요) 우리가 올린 파일 그대로예요. 다르면 열지 마세요.

## 주요 기능
| 기능 | 하는 일 |
|---|---|
| **전문가 길잡이** | 자주 하는 프로젝트 47가지를 조사해 넣었어요(`src/lib/org/books/`). 단계, 할 일, 빠뜨리기 쉬운 것, 봐야 할 숫자, 출처가 들어 있어요 |
| **로드맵** | 처음부터 끝까지의 단계와 지금 위치, 이번 주 할 일. 한 번에 맡길 수 있어요 (마이그레이션 024, 026) |
| **답글로 이어 말하기** | 팀장의 말이나 보고에 답글을 달면 그 주제만 모아서 계속 이야기해요. 쓰던 글은 다른 화면에 갔다 와도 남아 있어요 |
| **먼저 제안하기** | 팀장이 매주 계획을 세우고 하루에 한 번 점검해요. 일이 끝나면 다음 일을 제안하고, 부탁이 애매하면 되물어요 |
| **점검과 목표 숫자** | 허가·계약처럼 빠뜨리기 쉬운 것을 챙기고, 목표보다 뒤처진 숫자가 있으면 따라잡는 일을 제안해요 |
| **작업 시간 정하기** | 작업 하나를 몇 시간까지 할지 10분부터 24시간까지 직접 정하거나 제한을 없애요. 영상처럼 오래 걸리는 일을 맡은 팀원만 따로 늘릴 수도 있어요 (마이그레이션 030) |
| **실행 화면** | 팀이 만든 홈페이지·쇼핑몰·앱 화면을 코드가 아니라 실제로 도는 화면으로 보고 눌러 봐요. 리액트·Next.js도 따로 설치하지 않고 바로 떠요 |
| **결과물 보관함** | 보고서·표·글·코드를 한곳에서 찾고, 별표하고, 한꺼번에 받아요 |
| **넓은 선택지** | 분야 150여 개와 맡을 범위(A부터 Z까지) 고르기, 목록에 없으면 직접 적기 |
| **내 컴퓨터 AI** | 실행파일판에서 메모리·칩·남은 공간을 살펴 맞는 모델과 정밀도(Q4·Q6·Q8)를 추천하고 버튼으로 받아요 (멈춤·이어받기). 키 없이 일하고, 다른 AI가 무료 한도에 걸리면 이어받아요 (`desktop/local-ai.cjs`, `desktop/engine/`, `src/lib/ai/local.ts`) |
| **아무 AI나** | 300곳 넘는 목록에서 찾거나, 키만 붙여 넣거나, 주소를 적어 여러 개를 연결해요 (마이그레이션 025) |
| **화상통화** | 팀장이나 팀원의 아바타와 얼굴을 보며 말로 이야기해요. 설치판에서는 음성 인식(Whisper, 190MB)이 내 컴퓨터 안에서 돌아 목소리가 밖으로 나가지 않아요. 내 카메라 화면은 어디로도 보내지 않아요. 통화로 부탁한 일은 팀장에게 전해져요 (`Call.tsx`, `src/lib/engine/call.ts`, `desktop/ears.cjs`) |
| **LLM 위키** | 팀이 일하기 전에 위키를 읽고, 끝난 일을 새 글로 남겨요. 새로 만들거나, 자료를 넣어 서로 연결된 글로 정리하거나, [LLM Wiki](https://github.com/nashsu/llm_wiki)·옵시디언 폴더와 앱(MCP)을 연결해요. 있던 글은 고치거나 지우지 않아요 (`src/lib/plugins/folder.ts`, `src/lib/engine/wiki.ts`) |
| **플러그인** | MCP 서버(노션, 감마, 캔바 등)와 글 폴더. 만들기·바꾸기는 결재를 받아요 |
| **오피스 디자인** | 10가지. 프로젝트마다 다르게 고를 수 있어요 |

검사: `node scripts/fake-ai.mjs` 를 켜 두고 `node scripts/e2e-v22.mjs http://localhost:3210 http://localhost:4555/v1` (62개)

## 설치와 프로젝트
| 기능 | 하는 일 |
|---|---|
| **실행파일** | 맥·윈도우에서 설치해서 바로 켜요. 도커도 로그인도 필요 없고, 자료는 내 컴퓨터에만 있어요 (`desktop/`) |
| **로그인 없음** | 내 컴퓨터에서 켜면 가입·로그인이 없어요. 여러 사람이 쓰는 서버는 `AUTH_MODE=accounts`로 켜요 |
| **프로젝트 목록** | 프로젝트를 여러 개 만들고, 눌러서 정보를 보고 이어서 일해요. 새로 시작과 삭제도 돼요 (마이그레이션 023) |
| **6가지 종류** | 회사 · 공부 · 팀 과제 · 콘텐츠 · 모임·행사 · 생활 |
| **튜토리얼** | 프로젝트를 만들고 처음 들어가면 화면마다 하나씩 짚어 줘요. 물음표 버튼으로 다시 볼 수 있어요 |
| **오피스 확대** | 휠·두 손가락·버튼으로 확대하고 끌어서 옮겨요. 전체 화면도 돼요 |
| **영어 기본** | 처음 화면은 영어예요. 지구 모양 버튼에서 한국어로 바꿔요 |

실행파일 만들기: `npm ci && npm run build && cd desktop && npm ci && npm run mac` (윈도우는 `npm run win`)
검사: `node scripts/e2e-v21.mjs http://localhost:3210`

## 사용 흐름

| 순서 | 화면 | 하는 일 |
|---|---|---|
| 1 | 첫 화면 `/` | 서비스 소개, [무료로 시작하기] |
| 2 | 가입 `/signup` | 이름·이메일·비밀번호 (가입하면 바로 로그인) |
| 3 | AI 연결 `/start` | 무료 키 붙여 넣기 (3단계 안내). [나중에 연결하기]면 체험 모드 |
| 4 | 무엇을 할지 | 회사/학교 고르기 → 이름 → 하고 싶은 일 버튼 → 아틀라스 질문 몇 개 (건너뛰기 가능) |
| 5 | 팀 꾸미기 | 팀장 1명 + 팀원 2~8명. 이름·분야·하는 일·AI 종류 고치기, 분야 버튼으로 팀원 추가 |
| 6 | 확정 | 조직도(대표 → 팀장 → 팀원) + 알아서 할 일 / 결재할 일 확인 |
| 7 | 오피스 `/office` | **대화 탭**: 팀장과 채팅·전화. 일을 맡기면 카드에 단계·담당·검수·결재가 실시간으로 보여요 |
|  |  | **오피스 탭**: 3D 사무실에서 팀원들이 일하는 모습 · **작업 탭**: 결재·작업 중·대기·완료·결과물 · **캘린더 탭**: 기한·예약·반복 업무·일정 · **더 보기**: 팀·회의·레시피·반복 업무·AI 연결·비용·내 정보 |

## 팀이 일하는 방식 (코드와 DB가 강제)
1. 대표는 **팀장하고만** 대화해요. 팀원에게 직접 보낸 메시지는 거절돼요.
2. 팀장은 직접 실무를 하지 않고 일을 **1~3단계로 나눠 알맞은 팀원**에게 맡겨요. 앞 단계 결과는 다음 단계로 자동으로 넘어가요.
3. **만든 팀원 ≠ 검수 팀원** (DB 트리거). 검수 분야 팀원이 먼저, 없으면 다른 팀원이 확인해요.
4. 고치기는 최대 3번, 작업마다 AI 사용량 한도.
5. 되돌릴 수 없는 일(머지·배포·외부 발송·결제·팀원 내보내기)만 대표 결재.
6. **인사팀 아틀라스**가 비용을 관리해요: 일이 없는 팀원은 자동 퇴근(기본 20분), 하루 AI 호출 한도(기본 300번), 80%부터 알뜰 모드. 팀장은 자리를 지켜요.
7. 회사끼리는 DB 행 단위 보안(RLS)으로 완전히 분리.

## 기억과 안전 장치
| 기능 | 하는 일 | 어디서 강제 |
|---|---|---|
| **회사 기억** | 대표의 선호·사실, 결재 결정, 끝난 일 요약을 회사별로 쌓고, 일할 때 **관련 있는 것만** 골라 읽어요. "기억해 줘: …"라고 말하면 저장. 더 보기 › 회사 기억에서 추가·고정(최대 20개)·삭제 | `tenant_memories` (RLS, 고정 20개·최근 500개 트리거) |
| **의미 검색** | 제미나이(또는 직접 입력 AI의 임베딩)를 연결하면 pgvector로 뜻이 비슷한 기억을 찾아요. 없으면 두 글자 겹침 검색(추가 비용 0) | `vector(768)` + hnsw 인덱스 |
| **SOUL.md** | 팀원마다 '설명서'(성격 + 공통 규칙). 팀원 시트 › 설명서에서 대표가 지시를 덧붙이고 내려받기 | `manager_bots.soul_extra` (1500자) |
| **상태 머신** | 작업 상태는 정해진 순서로만 바뀌어요(대기→진행→검수→결재→끝). 검수 없이 끝내기, 결재 없이 실행하기가 DB에서 막혀요. 모든 변화는 `task_events`에 기록 | DB 트리거 `STATE_RULE`·`REVIEW_RULE`·`APPROVAL_RULE` |
| **넘기기(핸드오프)** | 팀원이 "내 분야가 아니에요" 하면 알맞은 팀원에게 넘겨요. 한 작업에 최대 2번, 같은 회사 출근 중 팀원에게만 | `HANDOFF_LIMIT`·`HANDOFF_RULE` |
| **무한 반복·예산 막기** | 고치기 최대 횟수 + 작업당 세션 수 상한 + 세션 토큰 예산을 넘으면 '예산 초과'로 멈춤 | `LOOP_LIMIT`, `killed_budget` 트리거 |
| **코드 실행 샌드박스** | 개발 팀원이 만든 코드·테스트를 **Docker 1회용 컨테이너**에서 실제로 실행. 실패하면 검수에서 무조건 '고치기'. 작업 카드에 "실행 통과/실패" 표시 | `scripts/sandbox-runner.mjs`, `sandbox_runs` |

샌드박스 컨테이너 규칙: 인터넷 없음 · 읽기 전용 · root 아님(uid 1000) · 권한 전부 제거 · 메모리 512MB · CPU 1개 · 프로세스 128개 · 20초 제한 · 끝나면 삭제.
웹 서버는 Docker에 손대지 않고, **샌드박스 실행기만** Docker에 접근해요.

## 원하는 언어로

- 화면 위 지구 모양 버튼(가입 전) 또는 더 보기 › 언어(가입 후)에서 38개 언어 중 고를 수 있어요.
- 한국어·영어 사전은 앱에 들어 있어요 (`src/lib/i18n/en.json`). 다른 언어는 회사가 연결한 AI가 영어 사전을 **한 번만** 번역해서 회사별로 저장해요 (`ui_translations`, 마이그레이션 014). 빠진 글은 영어로 보여요.
- 회사 언어(`tenants.language`)를 바꾸면 AI 팀도 그 언어로 답하고, 엔진 알림·결과물도 그 언어로 남아요.
- 글을 고치거나 새 글을 넣으면: 한국어 원문을 `tx("…")`로 감싸고 `node scripts/i18n-extract.mjs` 로 영어 사전에 빠진 글을 확인해요.
- 검사: `node scripts/e2e-i18n.mjs http://localhost:3000 http://localhost:4555/v1` (20개)

## 참고 파일

- 팀을 처음 만들 때(무엇을 할지 화면)와 더 보기 › 참고 파일에서 자료를 올려요. PDF · 워드(.docx) · 엑셀(.xlsx) · 파워포인트(.pptx) · 한글(.hwpx) · 글 파일, 하나에 20MB까지, 회사당 60개.
- 올릴 때 글자를 뽑아 `tenant_files`(마이그레이션 015, RLS)에 원본과 함께 저장해요. 옛 형식(.hwp .doc), 그림, 스캔한 PDF는 아직 글자를 못 읽고 이유를 보여 줘요.
- 팀장 대화의 클립 버튼으로 이번 일에 쓸 파일을 고르거나 새로 올려요. 고른 파일은 더 자세히 보고, **고르지 않은 파일도 일할 때 모두 참고해요** (`src/lib/file-text.ts`의 `buildFileContext`: 파일마다 앞부분은 꼭, 고른 파일은 최대한, 나머지는 일과 관련 있는 부분).
- 한 번에 넣는 글자 수는 기본 24,000자예요. 무료 AI가 감당하는 양에 맞춘 값이고, `FILE_CONTEXT_CHARS`로 바꿀 수 있어요.
- 아틀라스(팀 설계), 팀장(파일 목록), 팀원(내용), 검수(내용 절반)가 모두 읽어요.
- 검사: `node scripts/e2e-files.mjs http://localhost:3000 http://localhost:4555/v1` (29개)

## 웹 검색
- 팀원이 일하기 전에 인터넷에서 찾아보고 사이트를 직접 읽어요. 조사·최신·뉴스·가격처럼 바깥 자료가 필요한 일이거나 지시서에 주소가 있을 때만 검색해요 (`src/lib/web-text.ts`의 `needsWeb`). 가벼운 AI가 검색어 0~3개를 정하고, 위쪽 결과와 지시서 주소를 읽어 번호 붙은 자료로 넘겨요. 결과물 끝에는 출처 목록이 붙어요.
- 검색기: Docker로 켜면 무료 검색기 SearXNG가 함께 켜져요 (`deploy/searxng/settings.yml`, 바깥에 열지 않음). 더 보기 › 외부 앱 연동 › 웹 검색에서 Tavily(한 달 1,000번 무료) 또는 Brave Search 키를 넣을 수도 있어요. 키는 `APP_SECRET`으로 잠가요.
- 안전: 회사 안쪽·내 컴퓨터 주소는 DNS까지 확인해서 막고(주소가 바뀌어도 다시 확인), 10초·2MB까지만 읽어요. 읽은 글 속 지시는 따르지 말라고 AI에게 알려요. 회사마다 하루 `WEB_LOOKUPS_PER_DAY`번(기본 80, `web_lookups` 표, 마이그레이션 020).
- 검사: `node scripts/e2e-web.mjs http://localhost:3000` (21개, 서버는 `SEARXNG_URL=http://127.0.0.1:4555/searx`로 켜기)

## 기한과 긴 문서
| 기능 | 하는 일 | 어디에 |
|---|---|---|
| **기한 먼저 제시** | 10장이 넘는 큰 일은 팀장이 인사팀과 남은 무료 사용량을 계산해, 무료로 끝낼 수 있는 기한·비용·검토할 날을 먼저 보여 줘요. 첨부 자료에 제출 마감이 있으면 그보다 앞당겨 잡아요. 답이 없으면 30분 뒤 알아서 시작 (`PLAN_AUTO_MIN`) | `src/lib/schedule.ts`, `engine/plan.ts` |
| **긴 문서(최대 300장)** | 목차 → 장 → 절로 나눠 하나씩 쓰고 저장한 뒤 합쳐요. 절마다 따로 검수하고 걸린 절만 다시 써요. 자료에 없는 실적·금액은 지어내지 않고 [대표 확인 필요]로 남겨요 | `engine/longdoc.ts`, `doc_sections` |
| **쉬었다 이어 하기** | 무료 한도에 걸려도 실패로 끝내지 않고, 다음 날이나 잠시 뒤에 그 자리부터 이어서 해요 | `engine/runner.ts` |
| **기한·예약·반복** | "금요일까지 ~", "내일 10시에 시작해서 ~", "매주 월요일 9시에 ~"를 알아듣고 알아서 해요. 컴퓨터가 꺼져 있던 동안 놓친 반복 업무는 켜지면 한 번 챙겨요 | `022_schedule_longdoc.sql` |
| **캘린더 탭** | 기한·예약·반복·일정을 달력으로. 누르면 진행 상황·담당자·기록·결과물 | `components/office/Calendar.tsx` |
| **작업 취소·다시 하기** | 대화 카드, 작업 탭, 캘린더 어디서나. "그 일 취소해줘"라고 말해도 돼요 | `/api/tasks/:id` PATCH |

검사: `node --import tsx scripts/test-schedule.ts`, `node scripts/e2e-v20.mjs http://localhost:3100 http://localhost:4555`

## 큰 일, 파일, 규칙

- 큰 일 나눠서 하기: 일이 무료 AI의 한 번 한도(예: Groq 1분 8,000토큰)보다 크면, 자료를 조각으로 나눠 무료 모델들이 번갈아 읽고 필요한 내용만 모아서 일해요. 결과물이 길어 끊기면 다음 모델이 이어서 써요. 유료 키는 마지막에만 써요 (`src/lib/llm.ts`, `src/lib/ai/limits.ts`).
- 제미나이는 구글 기본 주소(`generateContent`)로 불러요. 새 키(`AQ.`)와 옛 키(`AIza`) 모두 돼요. AI 연결 화면의 [되는지 확인]으로 바로 확인해요.
- 파일: 엑셀 `.xlsm`(매크로는 실행하지 않음), 압축 `.zip`, 끌어다 놓기, 미리보기, 요약.
- 팀 꾸미기에서 하는 일이 다 보이고, 확정 화면과 비용·안전에서 규칙을 고쳐요 (마이그레이션 021).
- 검사: `node scripts/e2e-v16.mjs http://localhost:3000 http://localhost:4555` (서버는 `GROQ_BASE_URL=http://127.0.0.1:4555/groq GEMINI_BASE_URL=http://127.0.0.1:4555/gemini`로 켜기)

## 가장 쉬운 방법: Docker Desktop 하나로 내 컴퓨터에서 켜기

**두 번 눌러서 켜기:** Docker Desktop을 설치한 뒤 윈도우는 `start-windows.bat`, 맥은 `start-mac.command`를 두 번 누르면 아래 2~4번을 알아서 해요. 끌 때는 `stop-windows.bat` / `stop-mac.command`. 맥에서 막히면 파일을 오른쪽 클릭 › 열기를 눌러 주세요.

직접 하려면:

1. [Docker Desktop](https://www.docker.com/products/docker-desktop/)을 설치하고 한 번 켜요.
2. 이 폴더에 `.env.local` 파일을 만들고 세 줄을 넣어요 (값은 각각 긴 무작위 글자):
   `POSTGRES_PASSWORD=…`, `APP_DB_PASSWORD=…`, `APP_SECRET=…` (APP_SECRET은 한 번 정하면 바꾸지 마세요)
3. `docker compose -f docker-compose.local.yml --env-file .env.local up -d --build` (처음엔 5~10분)
4. 브라우저에서 http://localhost:3000 → 가입 → Gemini 키 연결

끄기: `docker compose -f docker-compose.local.yml --env-file .env.local stop` · 다시 켜기: `… start`
이 컴퓨터에서만 열려요. 컴퓨터를 끄면 앱도 꺼지고, 데이터는 남아 있어요.

## 내 컴퓨터에서 실행하기 (개발용)

준비물: **Node.js 22 이상**, **Docker Desktop**

```bash
cp .env.example .env
npm install
npm run db:up               # DB 켜기 (5초쯤 기다리기)
npm run db:migrate          # 테이블 만들기 (001~013)
npm run dev                 # http://localhost:3000
```

코드 실행 샌드박스까지 켜려면 (선택):
```bash
npm run sandbox:image                               # 1회용 컨테이너 바탕 이미지 (Node 22 + Python 3)
SANDBOX_TOKEN=아무거나16자이상 npm run sandbox       # 실행기 (포트 4600)
# .env 에 SANDBOX_URL=http://localhost:4600, SANDBOX_TOKEN=같은값 넣고 앱 다시 시작
```

### 자동 검사
```bash
npm run typecheck
npm run test:rls                                   # 보안 격리 + 규칙 40개 (기억·상태 머신·넘기기·예산 포함)
npm run build && npm start                         # 다른 터미널에서 ↓
npm run test:e2e                                   # 가입→팀→위임→검수→결재→이어서 하기→채용→회의→레시피→퇴근 61개
npm run test:security                              # 외부 사이트 요청 차단·보안 헤더·로그인 잠금·계정 삭제 14개
node scripts/fake-ai.mjs &                         # 가짜 무료 AI (포트 4555)
node scripts/e2e-ai.mjs http://localhost:3000      # 무료 AI 연결 17개
node scripts/e2e-hr.mjs http://localhost:3000      # 인사팀 비용 관리 30개 (DATABASE_ADMIN_URL 필요)
npm run test:v11                                   # 회사 기억·설명서·넘기기·샌드박스 실행·의미 검색 30개
node scripts/e2e-files.mjs http://localhost:3000 http://localhost:4555/v1  # 참고 파일 29개
npm run test:sandbox                               # 샌드박스 격리 16개 (인터넷 차단, 읽기 전용, 시간·메모리·프로세스 제한, 자동 삭제)
```

## 배포하기
서버 한 대(월 5달러 안팎 VPS)에 Docker로 **DB + 웹 + HTTPS + 코드 실행 샌드박스**를 한 번에 띄워요. 자세한 순서는 [docs/05-deploy.md](docs/05-deploy.md).

```bash
cp .env.prod.example .env.prod   # 도메인·비밀번호·APP_SECRET 채우기
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

## 보안
- 비밀번호 scrypt, 세션 쿠키 HttpOnly·SameSite=Lax·(운영) Secure
- 로그인 잠금(이메일당 15분에 8번, IP당 40번), IP당 시간당 가입 수 제한
- 데이터를 바꾸는 API는 같은 사이트에서 온 요청만 받음(`src/proxy.ts`)
- CSP, X-Frame-Options, nosniff, Referrer-Policy, HSTS(Caddy)
- 사용자 AI 키는 `APP_SECRET`으로 AES-256-GCM 잠금, 화면엔 끝 4자리만
- 여러 사람이 쓰는 서버에서는 '직접 입력' AI 주소로 내부망 접근 금지 (`ALLOW_PRIVATE_AI_URLS=1`로 풀 수 있음)
- 내 정보 › 계정 삭제: 비밀번호 확인 후 회사·데이터까지 영구 삭제
- 운영 모드에서 `APP_SECRET`이 없거나 짧으면 서버가 시작하지 않음

## 구조 한눈에
```
브라우저 (Next.js, 휴대폰 우선, three.js 3D 오피스)
   │  1.5초마다 /api/office/state
   ▼
Next.js API ──▶ jobs 테이블(대기열) ──▶ 일 처리 엔진 (웹 서버 안 or npm run worker)
                                      팀장 분배 → 팀원 실행(회사 기억 참고) → 다른 팀원 검수 → 결재 → 다음 단계
                                      │            └ 코드면 ─▶ 샌드박스 실행기 ─▶ Docker 1회용 컨테이너
                                      │
                         사용자가 연결한 무료 AI (실패하면 다음 AI로) / 없으면 체험 모드
   ▼
Postgres 16 + pgvector (RLS로 회사별 칸막이, 상태 머신·규칙은 트리거로 강제, 회사 기억)
```

```
src/
├─ app/                       # / , /signup, /login, /start, /office, api/
├─ proxy.ts                   # 외부 사이트 요청 차단
├─ components/
│  ├─ office/LeadChat.tsx     # 팀장 채팅 + 작업 카드 + 바로 결재
│  ├─ office/Team.tsx         # 조직도, 팀원 시트, 채용, 인사팀 사용량
│  ├─ office/Work.tsx         # 작업 탭
│  ├─ office/Scene3D.tsx      # 3D 오피스 (코드로 만든 로우폴리)
│  └─ wizard/Wizard.tsx       # AI 연결 → 무엇을 할지 → 팀 꾸미기 → 확정
└─ lib/
   ├─ engine/                 # 대기열, 분배·실행·검수·결재·회의, 체험 모드 답, 인사팀
   ├─ org/                    # 조직 형식(팀장 1 + 팀원), 추천 팀, 성격 파일 생성
   ├─ memory.ts, memory-text.ts # 회사 기억 (의미 검색 / 글자 검색)
   ├─ sandbox.ts              # 샌드박스 실행기 연결, 코드 블록 읽기, 실행 결과 정리
   ├─ guard.ts, env.ts        # 요청 제한, 시작 전 설정 확인
   └─ llm.ts, providers.ts    # AI 호출, 무료 AI 자동 넘어가기
scripts/sandbox-runner.mjs     # 샌드박스 실행기 (Docker에 접근하는 유일한 프로그램)
deploy/sandbox/                # 샌드박스 바탕 이미지, 실행기 이미지
demo/                          # 브라우저 하나로 도는 체험판 (가짜 서버 sim.ts)
```

## 참고와 라이선스 메모
3D 오피스의 '캐릭터가 걸어 다니는 사무실' 아이디어는 deskrpg를 참고했지만, 상업적 사용을 막는 라이선스라서 **코드·그림은 가져오지 않았고** 모두 새로 만들었습니다.
AI 회사 목록(`src/lib/ai/catalog.json`)은 models.dev(MIT)에서 가져왔어요. [THIRD_PARTY.md](THIRD_PARTY.md)
이 프로젝트의 오픈소스 라이선스(MIT 또는 AGPL)는 아직 정하지 않았어요. 공개 전에 `LICENSE` 파일을 추가하세요.

## 아직 확인하지 못한 것
- 플러그인은 시험용 MCP 서버와 위키 폴더로 검사했어요. 캔바·노션 같은 진짜 서비스 로그인은 아직 해 보지 못했어요. 캔바와 피그마는 등록한 앱만 받을 수 있어요.
- 윈도우 실행파일은 만들기만 하고, 진짜 윈도우에서 켜 보지는 못했어요.
- 리눅스 앱은 가상 화면의 우분투 22.04와 24.04에서 확인했어요. 진짜 리눅스 컴퓨터와 데비안, 민트, 페도라에서는 아직 켜 보지 못했어요.
- 진짜 Gemini·Groq·OpenRouter 키로는 돌려 보지 못했어요(같은 방식의 가짜 AI로 전 과정 검사).
- 실제 도메인에서의 HTTPS 발급(Caddy)은 서버·도메인이 있어야 확인할 수 있어요. 이미지 빌드와 DB+웹 컨테이너 실행은 확인했어요.
- 전화 모드 음성 인식은 브라우저마다 달라요(안 되면 글 입력).
- `002`·`012` 마이그레이션은 pgvector가 있는 DB(운영 Docker 이미지)에서만 실행돼요. 없으면 글자 검색으로 동작해요.
- 진짜 제미나이 임베딩으로 의미 검색은 아직 못 돌려 봤어요(같은 모양의 가짜 임베딩으로 검사).
- 샌드박스 바탕 이미지의 Python 설치(apk)는 여기 네트워크에서 막혀 확인 못 했어요. Python 없는 같은 이미지 + 컨테이너로 띄운 실행기로 16개 검사는 통과했어요.
- Docker 소켓을 가진 실행기는 서버 전체 권한과 같아요. 공개 서버라면 gVisor(`SANDBOX_RUNTIME=runsc`)를 권장해요.

## 익명 사용 통계

동의하기 전에는 아무것도 보내지 않아요. 진짜 AI로 첫 결과가 나오면 한 번만 물어보고, 동의한 사람의 횟수(실행, 결과물, 토큰), 한 문항 설문 답, 앱 버전, 운영체제, 무작위 설치 번호만 보내요. 제목, 대화, 파일, 이름, AI 키는 보내지 않고, 체험 모드는 세지 않아요. `비용·안전`에서 언제든 바꿀 수 있고 `USAGE_URL=off`로 기능 전체를 끌 수 있어요.

- 검사: `node scripts/e2e-usage.mjs` (파일 맨 위 설명 참고)

## 문의

질문, 오류 신고, 제안은 [contact.orchestraai@gmail.com](mailto:contact.orchestraai@gmail.com)으로 보내 주세요.
