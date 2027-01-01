# GPS 안드로이드 앱

웹 앱을 담는 화면 하나와 홈 화면 위젯 11개로 된 네이티브 앱입니다. 위젯은 기기에 저장해 둔 데이터로 바로 그리고, 네트워크를 기다리지 않습니다.

![위젯](docs/home.jpg)

| 위젯 | 하는 일 |
|---|---|
| 목표 한눈에 | 사진과 첫 문장. 목표 하나를 고르거나 돌아가며 보기(4시간마다) |
| 오늘 | 오늘의 계획과 시스템, 바로 체크 |
| 다음 단계 | 목표마다 지금 할 계획. 체크하면 다음 계획으로 바뀌고 되돌릴 수 있음 |
| GPS 구조 | 목표 하나의 Plan, System, 고민 |
| 달력, 이번 주 | 날짜를 눌러 그날 항목 보기 |
| 빠른 추가 | 계획, 고민, 페이지를 작은 창에서 바로 적기 |
| 즐겨찾기와 최근, 페이지 | 페이지 열기, 고정한 페이지의 체크박스 누르기 |
| 진행, 고민 | 계획을 어디까지 했는지, 적어 둔 고민 하나씩 |

그 밖에 공유 받기(글, 링크, 사진), 앱 아이콘 바로가기, 빠른 설정 타일(빠른 메모), 날짜 알림이 있습니다.

## 빌드와 설치

JDK 17 이상과 Android SDK(platform 36, build-tools 36.1.0)가 필요합니다. `ANDROID_HOME`을 정하거나 `local.properties`에 `sdk.dir`을 적습니다.

```bash
./gradlew assembleRelease -PgpsServer=https://주소 -PgpsVersionCode=2
adb install -r app/build/outputs/apk/release/app-release.apk
```

- `gpsServer`는 첫 화면에 미리 채워 둘 주소이고, 빼도 됩니다. 저장소에는 적지 않습니다.
- `gpsVersionCode`는 새로 배포할 때마다 올립니다.
- 서명은 기본 디버그 키(`~/.android/debug.keystore`)를 씁니다. 다른 컴퓨터에서 빌드하면 키가 달라 덮어 설치되지 않으니, 계속 쓸 키 파일을 옮겨 둡니다.
- 서버 주소는 나중에 앱 아이콘을 길게 눌러 **주소 바꾸기**에서 바꿉니다. 바로가기를 4개까지만 보여 주는 홈 화면이라면 휴대폰 설정의 GPS 앱 정보에서 앱 설정(Additional settings in the app)을 누릅니다. 바꾸면 기기에 받아 둔 내용과 보내지 못한 변경은 지워집니다.

## 구조

외부 라이브러리는 없습니다. WorkManager 대신 시스템 `JobScheduler`를 바로 써서 위젯 프로세스가 가볍게 뜹니다.

| 파일(`app/src/main/java/app/gps/`) | 내용 |
|---|---|
| `Store.kt`, `State.kt` | 받아 둔 데이터, 보낼 변경 목록, 둘을 겹친 화면 상태 |
| `Sync.kt`, `Net.kt`, `Covers.kt` | 보내기와 받기(ETag), 쿠키, 배경 그림 |
| `Widgets.kt`, `Render.kt`, `RV.kt` | 위젯 갱신, 크기별 그리기, 같은 화면이면 보내지 않기 |
| `MainActivity.kt` | WebView, 다운로드, 파일 고르기, `window.GPSAndroid` |
| `QuickAddActivity.kt`, `ShareActivity.kt`, `ConfigActivity.kt`, `SetupActivity.kt` | 작은 화면들 |
| `Reminders.kt` | 알림, 켜짐·시간대 변경·자정 처리 |

체크하면 위젯을 먼저 바꾸고 서버에 보냅니다. 연결이 없으면 남겨 두었다가 보내고, 서버가 거절하면 원래대로 돌립니다.

## 검사

```bash
node mock/server.js                       # 가짜 서버(8099). POST /mock 으로 끊김, 거절, 알림을 흉내 낸다
adb reverse tcp:8099 tcp:8099             # 앱에 http://localhost:8099 를 적고 로그인 누르기
./gradlew :host:installDebug              # 위젯을 원하는 크기로 띄우는 검사용 앱
adb shell appwidget grantbind --package app.gps.host --user 0
adb shell "am start -n app.gps.host/.HostActivity --es show 'Glance:390x200,Today:190x230'"
adb shell setprop log.tag.GPSPerf DEBUG   # 위젯마다 그리는 시간을 logcat에 남긴다
```
