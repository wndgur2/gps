#!/bin/bash
# GPS_HOST=<ssh 호스트> deploy/deploy.sh. 저장소 밖 .env.deploy에 적어 두어도 된다.
# 소스를 서버로 보내 빌드하고 다시 띄운다. 실패하면 이전 이미지로 되돌린다.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env.deploy ] && . ./.env.deploy
: "${GPS_HOST:?GPS_HOST에 ssh 호스트를 적어 주세요}"
tar cz --no-xattrs --exclude node_modules --exclude dist --exclude .claude --exclude .git --exclude '.env*' --exclude ./data --exclude ./android --exclude server/.call.mjs . | ssh "$GPS_HOST" 'set -e
cd /opt/gps; rm -rf src.new; mkdir src.new; tar xz -C src.new; rm -rf src.old; [ -d src ] && mv src src.old; mv src.new src; cp src/deploy/docker-compose.yml .
docker image inspect gps:latest >/dev/null 2>&1 && docker tag gps:latest gps:previous || true
docker compose build -q; docker compose up -d
for i in $(seq 30); do curl -fs http://127.0.0.1:8089/healthz >/dev/null && echo "배포 완료" && exit 0; sleep 1; done
echo "응답이 없어 이전 버전으로 되돌립니다"; docker tag gps:previous gps:latest && docker compose up -d --no-build; exit 1'
