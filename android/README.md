# 인시핏 안드로이드 앱

웹 앱을 담는 화면과 홈 화면 위젯으로 된 네이티브 앱입니다. 위젯은 기기에 저장해 둔 데이터로 바로 그리고, 네트워크를 기다리지 않습니다.

![위젯](docs/home.jpg)

위젯에서 바로 체크하고 적을 수 있습니다. 다른 앱에서 공유 받기, 빠른 설정 타일, 날짜 알림도 있습니다.

## 빌드와 설치

JDK와 Android SDK가 필요합니다. `ANDROID_HOME`을 정하거나 `local.properties`에 `sdk.dir`을 적습니다.

```bash
./gradlew assembleRelease -PgpsServer=https://주소 -PgpsVersionCode=2
adb install -r app/build/outputs/apk/release/app-release.apk
```

- `gpsServer`는 첫 화면에 미리 채워 둘 주소이고, 빼도 됩니다. 저장소에는 적지 않습니다.
- `gpsVersionCode`는 새로 배포할 때마다 올립니다.
- 서명은 기본 디버그 키(`~/.android/debug.keystore`)를 씁니다. 다른 컴퓨터에서 빌드하면 키가 달라 덮어 설치되지 않으니, 계속 쓸 키 파일을 옮겨 둡니다.
- 웹의 **안드로이드 앱 받기**로 내려 줄 때는 저장소 맨 위에서 `GPS_HOST=<ssh 호스트> deploy/apk.sh <gpsVersionCode> <APK 파일>`을 실행합니다. 웹 배포와 따로 바로 바뀝니다.
- 서버 주소는 나중에 앱 아이콘을 길게 눌러 **주소 바꾸기**에서 바꿉니다. 바꾸면 기기에 받아 둔 내용과 보내지 못한 변경은 지워집니다.

소셜 로그인은 브라우저에서 하고 `gps://login`으로 돌아옵니다. 다른 계정으로 로그인하면 받아 둔 내용과 보내지 못한 변경을 비우고 새로 받습니다.

## 검사

`android/`를 고친 PR은 GitHub에서 에뮬레이터로 로그인, 적기, 위젯 체크를 확인합니다(`test/emulator.mjs`). 손으로 볼 때는 아래를 씁니다.

```bash
node mock/server.js                       # 가짜 서버(8099). POST /mock 으로 끊김, 거절, 알림을 흉내 낸다
adb reverse tcp:8099 tcp:8099             # 앱에 http://localhost:8099 를 적고 로그인 누르기
./gradlew :host:installDebug              # 위젯을 원하는 크기로 띄우는 검사용 앱
adb shell appwidget grantbind --package app.gps.host --user 0
adb shell "am start -n app.gps.host/.HostActivity --es show 'Glance:390x200,Today:190x230'"
adb shell setprop log.tag.GPSPerf DEBUG   # 위젯마다 그리는 시간을 logcat에 남긴다
```
