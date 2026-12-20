# 배포 안내서 (서버 한 대, Docker)

준비물 세 가지만 있으면 돼요.

1. **리눅스 서버 1대**: 메모리 2GB 이상 (예: Hetzner CX22, DigitalOcean, AWS Lightsail, Oracle Cloud 무료 서버). 월 0~6달러.
2. **도메인 1개**: 예) `orchestra.example.org`. 무료 하위 도메인(DuckDNS 등)도 돼요.
3. 이 폴더(압축 파일을 풀거나 Git 저장소).

한 대에 **DB(Postgres + pgvector) + 웹(일 처리 엔진 포함) + HTTPS(Caddy) + 코드 실행 샌드박스(선택)** 가 같이 떠요. 인증서는 Caddy가 자동으로 받고 갱신해요.

## 가장 쉬운 방법: 명령 한 줄 (Oracle 무료 서버 포함)

Ubuntu 서버에 이 폴더를 올린 뒤, 폴더 안에서:
```bash
sudo bash deploy/install.sh                                  # 도메인 없이 (IP로 만든 무료 https 주소)
sudo DOMAIN=orchestra.example.org bash deploy/install.sh     # 내 도메인이 있으면
```
Docker 설치, 포트 열기(Oracle 우분투의 iptables 규칙 포함), gVisor 설치(실패하면 샌드박스를 끄고 계속),
비밀값이 든 `.env.prod` 생성, 빌드·실행, 매일 03:00 백업(14일 보관)까지 한 번에 해요. 다시 실행해도 안전해요(코드 업데이트할 때도 같은 명령).

**Oracle 무료 서버 메모 (2026-12 기준)**: Always Free Ampere A1은 2 OCPU · 12GB예요. 콘솔의 Security List(또는 NSG)에서 TCP 80, 443을 열어야 해요.
7일 동안 CPU·네트워크·메모리 사용이 모두 20% 아래면 회수될 수 있어요. 계정을 Pay As You Go로 올리면 회수 대상에서 빠지지만, 무료 한도를 넘기면 요금이 나가니 한도 알림을 켜 두세요.

아래는 같은 일을 손으로 하는 방법이에요.

## 1. 서버 준비
```bash
# Ubuntu 기준: Docker 설치
curl -fsSL https://get.docker.com | sh
# 방화벽: 22(SSH), 80, 443만 열기
ufw allow 22 && ufw allow 80 && ufw allow 443 && ufw enable
```

## 2. 도메인 연결
도메인 관리 화면에서 **A 레코드**를 서버 IP로 지정해요. (`ping 내도메인` 이 서버 IP를 가리키면 준비 끝)

## 3. 설정 파일
```bash
cp .env.prod.example .env.prod
openssl rand -hex 32   # 네 번 실행해서 아래 네 칸에 하나씩 (샌드박스를 안 쓰면 세 번)
nano .env.prod
```
| 이름 | 뜻 |
|---|---|
| `DOMAIN` | 접속 주소 (예: orchestra.example.org) |
| `POSTGRES_PASSWORD` | DB 관리자 비밀번호 |
| `APP_DB_PASSWORD` | 앱 전용 DB 계정 비밀번호 (시작할 때 자동으로 바뀜) |
| `APP_SECRET` | 사용자 AI 키를 잠그는 열쇠. **한 번 정하면 절대 바꾸지 마세요** (바꾸면 저장된 키를 못 풀어요). 따로 안전한 곳에 적어 두세요 |
| `ANTHROPIC_API_KEY` | 비워 두세요(권장). 채우면 AI를 연결하지 않은 회사도 이 키로 돌아가 비용이 나가요 |
| `SIGNUPS_PER_HOUR` | 같은 IP에서 한 시간에 가입할 수 있는 수 (기본 10) |
| `SANDBOX_TOKEN` | (선택) 코드 실행 샌드박스 열쇠, 16자 이상. **비우면 샌드박스를 끄고** 코드는 글로만 검수해요 |
| `SANDBOX_MAX` | (선택) 동시에 돌릴 1회용 컨테이너 수 (기본 2). 메모리 2GB 서버면 2가 알맞아요 |
| `SANDBOX_RUNTIME` | (선택) 더 강한 격리. gVisor를 설치했다면 `runsc` |

`.env.prod`는 절대 공개 저장소에 올리지 마세요(`.gitignore`에 들어 있어요).

## 4. 실행
```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml ps        # web 이 healthy 가 되면 성공
```
`https://내도메인` 접속 → 가입 → AI 연결 → 팀 만들기.
웹이 시작할 때마다 DB 테이블을 자동으로 최신으로 맞춰요(마이그레이션 001~015).

## 4-1. 코드 실행 샌드박스 (선택)
개발 팀원이 만든 코드와 테스트를 **작업마다 새로 만든 1회용 컨테이너**에서 실제로 실행하고, 실패하면 검수에서 고치게 해요.
- `sandbox-image`: 컨테이너의 바탕(Node 22 + Python 3)을 만들고 바로 끝나요. `docker compose ps -a` 에서 `Exited (0)` 이면 정상.
- `sandbox`: 실행기. **Docker에 접근하는 유일한 서비스**예요. 웹 서버는 Docker에 손대지 않고 `http://sandbox:4600` 에 열쇠(`SANDBOX_TOKEN`)를 붙여 부탁만 해요.
- 컨테이너 규칙: 인터넷 없음 · 읽기 전용 · root 아님 · 권한 전부 제거 · 메모리 512MB · CPU 1 · 프로세스 128개 · 20초 · 끝나면 삭제.
- 확인: `curl https://내도메인/api/health` 의 `"sandbox":"ok"`. `"off"` 면 `SANDBOX_TOKEN` 이 비어 있고, `"down"` 이면 `docker compose ... logs sandbox`.

**주의 (꼭 읽기)**: 실행기는 `/var/run/docker.sock` 을 가져요. 이건 서버 전체 권한과 같아서, 실행기에 구멍이 생기면 서버가 위험해요.
그래서 실행기는 포트를 밖으로 열지 않고(compose의 `expose` 만), 열쇠 없는 요청은 거절해요.
모르는 사람도 가입하는 공개 서버라면 **gVisor**(`runsc`)를 설치하고 `SANDBOX_RUNTIME=runsc` 로 두기를 권장해요. 컨테이너가 서버 커널에 직접 닿지 않게 한 겹 더 막아 줘요.
더 강하게 나누고 싶으면 샌드박스만 다른 작은 서버에 띄우고 `SANDBOX_URL` 을 그 주소로 바꾸면 돼요(사이에 방화벽 + HTTPS).

## 5. 백업 (꼭 하세요)
```bash
# 매일 새벽 3시 백업 (crontab -e 에 한 줄)
0 3 * * * cd /srv/orchestra && docker compose -f docker-compose.prod.yml exec -T db pg_dump -U postgres orchestra | gzip > backup/$(date +\%F).sql.gz
```
되살리기: `gunzip -c backup/날짜.sql.gz | docker compose -f docker-compose.prod.yml exec -T db psql -U postgres orchestra`
`APP_SECRET`도 함께 보관해야 AI 키를 되살릴 수 있어요.

## 6. 업데이트
```bash
# 새 버전 파일로 바꾼 뒤
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```
DB 데이터는 `orchestra-prod-db` 볼륨에 남아 있어요. 업데이트 전에 백업을 한 번 떠 두세요.

## 7. 확인과 문제 해결
| 증상 | 확인 |
|---|---|
| 접속이 안 됨 | `docker compose -f docker-compose.prod.yml logs caddy` → DNS가 서버를 가리키는지, 80/443이 열렸는지 |
| web 이 unhealthy | `docker compose ... logs web` → "환경 변수를 정해 주세요"면 `.env.prod` 확인 |
| 상태 보기 | `curl https://내도메인/api/health` → `{"ok":true,"db":true,...}` |
| 코드 실행이 안 됨 | health 의 `sandbox` 값 확인 → `logs sandbox`. "image" 오류면 `docker compose ... up sandbox-image` 다시 |
| 일이 멈춘 것 같음 | health의 `stuck_jobs` 가 계속 늘면 `docker compose ... restart web` |

## 다른 방법
- **Render / Railway / Fly.io**: Postgres를 하나 만들고 이 폴더의 `Dockerfile`로 배포. 환경 변수 `DATABASE_ADMIN_URL`(관리자 주소), `DATABASE_URL`(orchestra_app 계정 주소), `APP_DB_PASSWORD`, `APP_SECRET` 를 넣으면 돼요. HTTPS는 서비스가 해 줘요. 앞에 프록시가 있으니 IP 제한이 맞게 동작해요.
- **Vercel 같은 서버리스**: 일 처리 엔진이 계속 돌아야 해서 그대로는 맞지 않아요. 쓰려면 `ENGINE_INLINE=false` 로 두고 다른 서버에서 `npm run worker` 를 돌리세요.
- **혼자 쓰는 설치형(내 컴퓨터 + Ollama)**: `.env`에 `ALLOW_PRIVATE_AI_URLS=1` 을 넣으면 `http://localhost:11434/v1` 같은 내 컴퓨터 AI를 연결할 수 있어요. 여러 사람이 쓰는 서버에서는 켜지 마세요.

## 운영 체크리스트
- [ ] `APP_SECRET` 을 안전한 곳에 따로 보관
- [ ] 매일 백업 cron 등록, 한 번 되살리기 연습
- [ ] `https://내도메인/api/health` 를 무료 감시 서비스(UptimeRobot 등)에 등록
- [ ] 공개 전에 `LICENSE` 파일 추가 (MIT 또는 AGPL 중 선택)
- [ ] 이용약관·개인정보 처리방침 페이지 (가입 화면에 링크)
