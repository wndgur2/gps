#!/bin/bash
# GitHub Actions가 부르는 배포. 서버의 /opt/gps/ci.sh에 두고 배포 키로는 이것만 실행되게 한다.
# 받은 입력은 쓰지 않고 공개 저장소의 main만 받는다. 키가 새도 main을 다시 배포하는 일밖에 못 한다.
set -euo pipefail
cd /opt/gps; exec 9>deploy.lock; flock -w 900 9
SHA=$(curl -fsS --retry 3 -H 'Accept: application/vnd.github.sha' https://api.github.com/repos/wndgur2/gps/commits/main)
[[ $SHA =~ ^[0-9a-f]{40}$ ]]
echo "main ${SHA:0:7} 배포"
rm -rf src.new; mkdir src.new
curl -fsSL --retry 3 "https://codeload.github.com/wndgur2/gps/tar.gz/$SHA" | tar xz -C src.new --strip-components=1
bash src.new/deploy/server.sh </dev/null
