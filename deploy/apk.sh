#!/bin/bash
# deploy/apk.sh <버전 번호> <APK 파일>. 웹의 '안드로이드 앱 받기'로 내려 줄 APK를 서버에 올린다. 웹을 다시 배포하지 않아도 바로 바뀐다.
# 번호는 빌드할 때 쓴 gpsVersionCode와 같아야 한다. GPS_HOST는 deploy.sh처럼 저장소 밖 .env.deploy에 적어도 된다.
set -euo pipefail
V=${1:-}; F=${2:-}; [[ $V =~ ^[1-9][0-9]*$ && -f $F ]] || { echo "쓰는 법: deploy/apk.sh <버전 번호> <APK 파일>"; exit 1; }
F=$(cd "$(dirname "$F")" && pwd)/$(basename "$F"); cd "$(dirname "$0")/.."
[ -f .env.deploy ] && . ./.env.deploy
SIZE=$(($(wc -c < "$F")))
: "${GPS_HOST:?GPS_HOST에 ssh 호스트를 적어 주세요}"
ssh "$GPS_HOST" "set -e
mkdir -p /opt/gps/data/app; cd /opt/gps/data/app; chmod 755 .; exec 9>/opt/gps/apk.lock; flock -w 300 9
last=\$(ls | sed -n 's/^incipit-\([0-9]*\)\.apk\$/\1/p' | sort -n | tail -1)
[ $V -gt \${last:-0} ] || { echo \"이미 \$last 버전이 있습니다. 더 높은 번호로 빌드해 주세요\"; exit 1; }
cat > new.part; [ \$(wc -c < new.part) -eq $SIZE ] || { rm new.part; echo '전송이 중간에 끊겼습니다. 다시 올려 주세요'; exit 1; }
chmod 644 new.part; mv new.part incipit-$V.apk" < "$F"
echo "$V 버전을 올렸습니다"
