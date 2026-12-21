# 06. 돈 안 들이고 올리기 (무료 배포 안내)

오케스트라는 세 부분으로 나뉘어요. 각각 무료로 둘 수 있는 곳이 달라요.

| 부분 | 비유 | 하는 일 | 무료로 둘 곳 |
|---|---|---|---|
| 체험판·소개 화면 | 가게 앞 진열장 | 누구나 눌러 보는 화면 (서버 없음) | **Cloudflare Pages** 또는 GitHub Pages |
| DB | 서류 보관함 | 회사·팀원·대화·결과물 저장 | **Supabase** 무료 Postgres |
| 일 처리 서버 | 사무실 | 팀장·팀원이 실제로 일하는 곳 (몇 분씩 쉬지 않고 돌아요) | **내 맥** 또는 **Oracle 무료 서버** |

> 왜 Cloudflare Pages 하나로 다 안 되나요?
> Pages는 '진열장'이라 화면만 보여 줄 수 있어요. 팀원들이 일하려면 늘 켜져 있는 사무실(서버)이 있어야 해요.
> Cloudflare Workers + D1으로 옮기려면 거의 새로 만들어야 하고(실행 시간 제한, SQLite, Docker 없음), Render 무료는 15분 쉬면 잠들어서 팀원이 일하다 멈춰요.

---

## 1. 체험판을 Cloudflare Pages에 올리기 (5분)

체험판은 HTML 파일 하나(`demo/dist/index.html`)라서 그대로 올리면 돼요.

1. 이 폴더에서 `node demo/build.mjs` → `demo/dist/index.html` 이 만들어져요.
2. https://dash.cloudflare.com 가입 › **Workers & Pages** › **Create** › **Pages** › **Upload assets**
3. 프로젝트 이름(예: `orchestra-demo`)을 정하고 `demo/dist` 폴더를 끌어다 놓기 › **Deploy**
4. `https://orchestra-demo.pages.dev` 같은 주소가 생겨요. 다시 올리면 새 버전으로 바뀌어요.

GitHub Pages를 쓰려면 저장소 설정 › Pages에서 `demo/dist` 내용을 올린 브랜치를 고르면 돼요.

---

## 2. DB를 Supabase에 두기

1. https://supabase.com 가입 › **New project**
   - 이름: `orchestra`, 지역: **Northeast Asia (Seoul)**, DB 비밀번호: 길게 만들어 따로 적어 두기
2. 프로젝트 화면 위쪽 **Connect** › **Session pooler** 주소를 복사해요. 모양:
   `postgresql://postgres.abcdxyz:[비밀번호]@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres`
   - **Transaction pooler(6543)는 쓰지 마세요.** 일 처리 엔진이 맞지 않아요.
   - Direct connection은 IPv6만 돼서 집 인터넷에서는 안 될 수 있어요. Session pooler가 무난해요.
3. 내 컴퓨터(또는 서버)의 오케스트라 폴더에 `.env.supabase` 파일을 만들어요:

```
SUPABASE_ADMIN_URL=postgresql://postgres.abcdxyz:DB비밀번호@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres
APP_DB_PASSWORD=새로-만든-긴-비밀번호
SUPABASE_APP_URL=postgresql://orchestra_app.abcdxyz:새로-만든-긴-비밀번호@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres
APP_SECRET=openssl rand -hex 32 로 만든 값 (한 번 정하면 절대 바꾸지 않기)
APP_URL=http://localhost:3000
SANDBOX_TOKEN=openssl rand -hex 24 로 만든 값 (비우면 코드 실행 없이 글로만 검수)
```

   - `SUPABASE_APP_URL`은 관리자 주소에서 **사용자 이름만** `orchestra_app.프로젝트ID`로, **비밀번호만** `APP_DB_PASSWORD`로 바꾼 것이에요.
   - 앱은 RLS(회사끼리 서류가 섞이지 않게 막는 칸막이)를 우회할 수 없는 `orchestra_app` 계정으로만 붙어요.
4. 켜기:

```
docker compose -f docker-compose.supabase.yml --env-file .env.supabase up -d --build
```

   처음 켤 때 테이블을 자동으로 만들어요(`scripts/migrate.mjs`). 그다음 http://localhost:3000 으로 들어가요.

암호화 연결: 주소에 `supabase`가 들어 있으면 자동으로 켜져요. 서버 인증서까지 확인하려면 Supabase 화면의 **Database › SSL Configuration**에서 인증서를 받아 `DATABASE_CA_FILE=/경로/prod-ca-2021.crt`로 알려 주세요.

무료 요금제 주의: 7일 동안 아무도 안 쓰면 프로젝트가 '일시 정지'돼요. Supabase 화면에서 **Restore**를 누르면 다시 켜져요. 용량은 500MB까지예요.

---

## 3. 일 처리 서버: 맥 또는 Oracle

- **맥에서**: 위 2-4처럼 켜면 돼요. 맥이 꺼져 있으면 팀도 쉬어요. 휴대폰에서 쓰려면 같은 와이파이에서 맥 주소로 들어가거나, Cloudflare Tunnel 같은 도구가 필요해요.
- **Oracle 무료 서버에서**: `sudo bash deploy/install.sh`(05-deploy.md)를 쓰면 DB까지 서버 안에 둬요. Supabase를 쓰고 싶으면 `.env.supabase`를 서버에 두고 `--profile https`를 붙여 켜고, `DOMAIN`과 `APP_URL=https://도메인`을 정하세요.

---

## 4. 외부 앱 연동을 쓸 때

- 카카오톡 연결은 카카오 개발자 콘솔의 Redirect URI에 `APP_URL/api/integrations/kakao/callback`을 그대로 넣어야 해요. 주소가 바뀌면 다시 넣어 주세요.
- 메일은 '앱 비밀번호'만 써요. 일반 로그인 비밀번호는 넣지 마세요.
- 캘린더 구독 주소는 아는 사람 누구나 일정을 볼 수 있어요. 새로 만들면 예전 주소는 막혀요.

## 아직 직접 확인하지 못한 것

- 실제 Supabase 프로젝트에 붙여 보기 (이 개발 환경에서는 Supabase에 접속할 수 없었어요). 막히는 곳이 있으면 알려 주세요.
