#!/bin/sh
# 배포용 서명 키를 한 번만 만든다. 키와 비밀번호는 이 컴퓨터에만 있고 저장소에는 넣지 않는다.
# 이 키를 잃으면 웹에서 받은 앱을 업데이트할 수 없으니 두 파일을 따로 보관한다.
set -eu
umask 077
key="$HOME/.incipit/release.jks" conf="$HOME/.gradle/gradle.properties"
[ ! -e "$key" ] || { echo "이미 있습니다: $key"; exit 0; }
if grep -qs '^gpsKey' "$conf"; then echo "$conf에 다른 키가 적혀 있습니다" >&2; exit 1; fi
mkdir -p "$HOME/.incipit" "$HOME/.gradle"
PW=$(openssl rand -hex 24); export PW
keytool -genkeypair -keystore "$key" -storetype PKCS12 -alias incipit -keyalg RSA -keysize 4096 -validity 20000 -dname "CN=Incipit" -storepass:env PW -keypass:env PW
printf '\ngpsKeyStore=%s\ngpsKeyPassword=%s\n' "$key" "$PW" >> "$conf"
chmod 600 "$conf"
echo "만들었습니다: $key (비밀번호는 $conf)"
