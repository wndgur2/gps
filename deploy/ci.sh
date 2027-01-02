#!/bin/bash
# GitHub Actions가 검사를 통과한 커밋 번호를 주며 부르는 배포. 서버의 /opt/gps/ci.sh에 두고 배포 키로는 이것만 실행되게 한다.
# 공개 저장소의 main에 있고 지금 배포된 것보다 새로운 커밋만 받는다. 그래서 키가 새도 main에 없는 코드는 배포할 수 없다.
set -euo pipefail
cd /opt/gps; exec 9>deploy.lock; flock -w 900 9
SHA=${SSH_ORIGINAL_COMMAND:-}; [[ $SHA =~ ^[0-9a-f]{40}$ ]] || { echo "커밋 번호가 아닙니다"; exit 1; }
# $2가 $1과 같거나 뒤에 온 커밋인가
after() { local r; r=$(curl -fsS --retry 3 "https://api.github.com/repos/wndgur2/gps/compare/$1...$2"); grep -qE '"status": ?"(ahead|identical)"' <<<"$r"; }
after "$SHA" main || { echo "main에 없는 커밋입니다"; exit 1; }
if [ -s deployed ] && ! after "$(cat deployed)" "$SHA"; then echo "더 새로운 버전이 이미 배포되어 건너뜁니다"; exit 0; fi
echo "${SHA:0:7} 배포"
rm -rf src.new; mkdir src.new
curl -fsSL --retry 3 "https://codeload.github.com/wndgur2/gps/tar.gz/$SHA" | tar xz -C src.new --strip-components=1
bash src.new/deploy/server.sh </dev/null
echo "$SHA" > deployed
