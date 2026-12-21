#!/bin/bash
# 오케스트라 끄기 (맥). 데이터는 그대로 남아요.
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin:/Applications/Docker.app/Contents/Resources/bin"
docker compose -f docker-compose.local.yml --env-file .env.local stop && echo "껐어요. 데이터는 그대로 남아 있어요."
