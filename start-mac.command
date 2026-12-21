#!/bin/bash
# 오케스트라 켜기 (맥). 두 번 누르면 실행돼요.
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin:/Applications/Docker.app/Contents/Resources/bin"
stop_with() { echo; echo "$1"; exit 1; }
echo "오케스트라를 켜는 중이에요."
if ! command -v docker >/dev/null; then
  open "https://www.docker.com/products/docker-desktop/"
  stop_with "Docker Desktop이 필요해요. 열린 페이지에서 설치하고 한 번 켠 다음, 이 파일을 다시 눌러 주세요."
fi
if ! docker info >/dev/null 2>&1; then
  echo "Docker를 켜고 있어요. 1~2분 걸릴 수 있어요."
  if [ -d /Applications/Docker.app ]; then open -a Docker; elif command -v colima >/dev/null; then colima start; fi
  for _ in $(seq 60); do docker info >/dev/null 2>&1 && break; sleep 3; done
  docker info >/dev/null 2>&1 || stop_with "Docker가 아직 켜지지 않았어요. Docker를 켠 뒤 다시 눌러 주세요."
fi
# 처음 한 번만: 비밀 설정 파일을 만든다 (이미 있으면 절대 바꾸지 않는다)
if [ ! -f .env.local ]; then
  [ -n "$(docker volume ls -q --filter name=orchestra-local-db)" ] && stop_with "예전에 쓰던 데이터가 있는데 .env.local 파일이 없어요. 예전 폴더의 .env.local 을 이 폴더로 복사한 뒤 다시 눌러 주세요. (새로 만들면 예전 데이터를 열 수 없어요)"
  (umask 077; { echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)"; echo "APP_DB_PASSWORD=$(openssl rand -hex 32)"; echo "APP_SECRET=$(openssl rand -hex 32)"; } > .env.local)
  echo "비밀 설정 파일(.env.local)을 만들었어요. 지우거나 남에게 보내지 마세요."
fi
echo "앱을 준비하고 있어요. 처음에는 5~10분 걸려요."
docker compose -f docker-compose.local.yml --env-file .env.local up -d --build || stop_with "켜지 못했어요. 위의 글을 찍어서 보내 주시면 도와드릴게요."
for _ in $(seq 60); do
  if curl -fs -m 3 http://localhost:3000/api/health >/dev/null; then
    [ -n "$NO_OPEN" ] || open http://localhost:3000
    echo "다 됐어요! 브라우저에서 http://localhost:3000 이 열려요."
    echo "끌 때는 stop-mac.command 를 눌러 주세요. 데이터는 그대로 남아요."
    exit 0
  fi
  sleep 2
done
stop_with "앱이 아직 준비되지 않았어요. 1분 뒤 브라우저에서 http://localhost:3000 을 열어 보세요."
