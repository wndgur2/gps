#!/bin/bash
# 서버에서 실행된다. 받아 둔 /opt/gps/src.new를 빌드하고 다시 띄운다. 실패하면 이전 이미지로 되돌린다.
set -euo pipefail
cd /opt/gps
# 새 버전이 데이터 형식을 바꿀 수 있어서, 띄우기 전에 지금 DB를 backups에 남긴다. 실패하면 배포하지 않는다.
if [ -n "$(docker ps -q -f name='^gps-app-1$')" ]; then docker exec -i gps-app-1 node --input-type=module - < src.new/deploy/backup.mjs; fi
rm -rf src.old; if [ -d src ]; then mv src src.old; fi; mv src.new src; cp src/deploy/docker-compose.yml .
if docker image inspect gps:latest >/dev/null 2>&1; then docker tag gps:latest gps:previous; fi
docker compose build -q; docker compose up -d
for i in $(seq 30); do curl -fs http://127.0.0.1:8089/healthz >/dev/null && echo "배포 완료" && exit 0; sleep 1; done
echo "응답이 없어 이전 버전으로 되돌립니다"; docker tag gps:previous gps:latest && docker compose up -d --no-build; exit 1
