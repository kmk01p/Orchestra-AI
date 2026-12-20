#!/usr/bin/env bash
# 오케스트라 한 번에 설치 (Ubuntu 22.04/24.04, x86 또는 ARM: Oracle 무료 서버 포함)
#
#   이 폴더(압축을 푼 오케스트라)에서:  sudo bash deploy/install.sh
#   도메인이 있으면:                    sudo DOMAIN=orchestra.example.org bash deploy/install.sh
#
# 하는 일
#   1) Docker 설치            2) 80/443 포트 열기 (Oracle 우분투의 기본 방화벽 규칙까지)
#   3) gVisor 설치 (코드 실행 샌드박스를 한 겹 더 가둠. 실패하면 샌드박스는 끄고 계속)
#   4) .env.prod 자동 생성 (비밀값은 이 서버에서만 만들어지고, 어디로도 보내지 않아요)
#   5) 도메인이 없으면 IP로 만든 무료 주소 (예: 1-2-3-4.sslip.io)로 https 인증서 자동 발급
#   6) 실행 + 상태 확인       7) 매일 새벽 3시 DB 백업 (14일치 보관)
# 다시 실행해도 안전해요: 이미 있는 .env.prod 는 건드리지 않고, 코드만 새로 빌드해요.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)
say() { printf '\n\033[1;34m▶ %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m! %s\033[0m\n' "$*"; }
[ "$(id -u)" = 0 ] || { echo "sudo bash deploy/install.sh 로 실행해 주세요."; exit 1; }
[ -f docker-compose.prod.yml ] || { echo "오케스트라 폴더 안에서 실행해 주세요."; exit 1; }

say "1/7 Docker"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker >/dev/null 2>&1 || true
docker compose version >/dev/null

say "2/7 포트 80, 443 열기"
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep "Status: active" >/dev/null; then
  ufw allow 22/tcp >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; ufw allow 443/udp >/dev/null
fi
# Oracle 우분투 이미지는 iptables 에 'SSH 말고 다 거절' 규칙이 들어 있어요. 그 앞에 허용 규칙을 넣어요.
if iptables -S INPUT 2>/dev/null | grep -- "-j REJECT" >/dev/null; then
  for p in 80 443; do
    iptables -C INPUT -p tcp --dport $p -m state --state NEW -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp --dport $p -m state --state NEW -j ACCEPT
  done
  iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p udp --dport 443 -j ACCEPT
  if command -v netfilter-persistent >/dev/null 2>&1; then netfilter-persistent save >/dev/null 2>&1 || true
  else mkdir -p /etc/iptables && iptables-save > /etc/iptables/rules.v4; fi
fi
echo "서버 안쪽 방화벽은 열었어요. Oracle 화면의 Security List 에도 80, 443 이 열려 있어야 해요."

# gVisor 공식 apt 저장소로 설치 (2026-07부터 이 방법을 권장). 하나라도 실패하면 1을 돌려줘요.
install_gvisor() {
  command -v apt-get >/dev/null 2>&1 || return 1
  apt-get update -qq && apt-get install -y -qq ca-certificates curl gnupg >/dev/null || return 1
  curl -fsSL https://gvisor.dev/archive.key | gpg --dearmor --yes -o /usr/share/keyrings/gvisor-archive-keyring.gpg || return 1
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/gvisor-archive-keyring.gpg] https://storage.googleapis.com/gvisor/releases release main" > /etc/apt/sources.list.d/gvisor.list
  apt-get update -qq && apt-get install -y -qq runsc >/dev/null || return 1
  runsc install >/dev/null 2>&1 || true
  systemctl restart docker || return 1
  docker info 2>/dev/null | grep runsc >/dev/null
}

say "3/7 gVisor (샌드박스 격리)"
RUNTIME=""
if docker info 2>/dev/null | grep runsc >/dev/null; then
  RUNTIME=runsc
elif install_gvisor; then
  RUNTIME=runsc
else
  warn "gVisor를 설치하지 못했어요. 안전을 위해 코드 실행 샌드박스는 꺼 둘게요 (코드는 글로만 검수)."
fi
if [ -n "$RUNTIME" ] && ! docker run --rm --runtime=runsc --network none alpine:3 true >/dev/null 2>&1; then
  warn "gVisor 시험 실행이 실패했어요. 샌드박스는 꺼 둘게요."; RUNTIME=""
fi

say "4/7 설정 파일 (.env.prod)"
IP=$(curl -fsS --max-time 10 https://api.ipify.org || curl -fsS --max-time 10 https://ifconfig.me || true)
if [ ! -f .env.prod ]; then
  [ -n "${DOMAIN:-}" ] || { [ -n "$IP" ] || { echo "공인 IP를 못 찾았어요. DOMAIN=주소 를 붙여 다시 실행해 주세요."; exit 1; }; DOMAIN="${IP//./-}.sslip.io"; }
  r() { openssl rand -hex 32; }
  umask 077
  cat > .env.prod <<EOF
# install.sh 가 만든 설정 ($(date +%F)). 절대 공개하지 마세요.
DOMAIN=${DOMAIN}
POSTGRES_PASSWORD=$(r)
APP_DB_PASSWORD=$(r)
# 사용자 AI 키를 잠그는 열쇠: 바꾸면 저장된 키를 못 풀어요. 다른 안전한 곳에도 적어 두세요.
APP_SECRET=$(r)
ANTHROPIC_API_KEY=
ENGINE_CONCURRENCY=4
SIGNUPS_PER_HOUR=10
SANDBOX_TOKEN=$([ -n "$RUNTIME" ] && r || true)
SANDBOX_MAX=2
SANDBOX_RUNTIME=${RUNTIME}
EOF
  echo "새로 만들었어요: $ROOT/.env.prod"
else
  echo "이미 있는 .env.prod 를 그대로 써요."
fi
DOMAIN=$(grep '^DOMAIN=' .env.prod | cut -d= -f2-)

say "5/7 메모리 여유 (빌드용 swap 2GB)"
if [ "$(swapon --show | wc -l)" -le 1 ] && [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

say "6/7 빌드하고 실행 (처음엔 5~15분)"
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
echo -n "웹 서버가 준비될 때까지 기다려요"
st=""; for _ in $(seq 1 90); do
  st=$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose -f docker-compose.prod.yml --env-file .env.prod ps -q web)" 2>/dev/null || true)
  [ "$st" = healthy ] && break; echo -n "."; sleep 5
done; echo
[ "$st" = healthy ] || { warn "웹 서버가 아직 준비되지 않았어요. 로그: docker compose -f docker-compose.prod.yml logs web"; exit 1; }

say "7/7 매일 백업"
mkdir -p "$ROOT/backup"
cat > /etc/cron.d/orchestra-backup <<EOF
0 3 * * * root cd $ROOT && docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T db pg_dump -U postgres orchestra | gzip > backup/\$(date +\\%F).sql.gz && find backup -name '*.sql.gz' -mtime +14 -delete
EOF
chmod 644 /etc/cron.d/orchestra-backup

echo -n "https 인증서 확인 중"
ok=""
for _ in $(seq 1 24); do
  if curl -fsS --max-time 8 "https://${DOMAIN}/api/health" >/dev/null 2>&1; then ok=1; break; fi; echo -n "."; sleep 5
done; echo
printf '\n\033[1;32m완료!\033[0m  주소: https://%s\n' "$DOMAIN"
[ -n "$ok" ] || warn "아직 https로 접속이 안 돼요. Oracle Security List 에 80, 443 이 열렸는지 확인해 주세요. 열고 나면 1~2분 안에 인증서가 붙어요."
echo "샌드박스: $([ -n "$RUNTIME" ] && echo "켜짐 (gVisor로 격리)" || echo "꺼짐")"
echo "백업: 매일 03:00 → $ROOT/backup (14일 보관)"
echo "중요: .env.prod 의 APP_SECRET 을 다른 안전한 곳에도 적어 두세요."
