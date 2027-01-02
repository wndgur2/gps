#!/bin/bash
# GPS_HOST=<ssh 호스트> deploy/deploy.sh. 저장소 밖 .env.deploy에 적어 두어도 된다.
# 지금 폴더의 소스를 서버로 보내 배포한다. main에 병합하면 자동으로 배포되므로 급할 때만 쓴다.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env.deploy ] && . ./.env.deploy
: "${GPS_HOST:?GPS_HOST에 ssh 호스트를 적어 주세요}"
tar cz --no-xattrs --exclude node_modules --exclude dist --exclude .claude --exclude .git --exclude '.env*' --exclude ./data --exclude ./android --exclude server/.call.mjs . | ssh "$GPS_HOST" 'set -e
cd /opt/gps; exec 9>deploy.lock; flock -w 900 9; rm -rf src.new deployed; mkdir src.new; tar xz -C src.new; bash src.new/deploy/server.sh </dev/null'
