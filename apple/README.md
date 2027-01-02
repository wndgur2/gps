# GPS 아이폰, Mac 앱

웹 앱을 담는 화면과 위젯으로 된 네이티브 앱입니다. 아이폰, 아이패드, Mac이 코드 한 벌을 함께 씁니다. 위젯은 기기에 저장해 둔 데이터로 그리고, 누른 것은 먼저 바꾼 뒤 서버에 보냅니다.

![위젯](docs/widgets.jpg)

위젯에서 바로 체크할 수 있습니다. 아이폰에서는 잠금 화면 위젯과 제어 센터 단추도 있습니다.

## 빌드와 설치

Xcode 26 이상, iOS 18 이상, macOS 15 이상이 필요합니다.

1. `Config/Local.example.xcconfig`를 `Config/Local.xcconfig`로 복사해 개발 팀 번호와 서버 주소를 적습니다. 저장소에는 올라가지 않습니다.
2. `GPS.xcodeproj`를 열고 기기를 고른 뒤 실행합니다. Mac은 만들어진 앱을 응용 프로그램 폴더로 옮깁니다.
3. 앱을 열어 로그인하고 위젯을 추가합니다. 위젯은 앱에서 로그인한 뒤에 내용을 보여 줍니다.

- 무료 Apple 계정으로 아이폰에 설치하면 7일마다 다시 설치해야 합니다. 유료 개발자 계정은 1년입니다.
- 번들 ID가 이미 쓰이고 있다고 나오면 `Local.xcconfig`에 `GPS_ID = 내.주소.gps`를 적습니다.
- 위젯을 새로 그리는 때는 시스템이 정합니다. 앱이나 위젯에서 고친 것은 바로, 다른 기기에서 고친 것은 보통 30분 안팎 뒤에 보입니다.
- 앱 화면은 한 번 로그인해 열어 둔 뒤부터 끊겨도 새로 열립니다. 아이폰에서 서버 주소를 바꾸면 앱을 완전히 닫았다가 다시 열어야 합니다.

## 검사

```bash
node ../android/mock/server.js     # 가짜 서버(8099)
TEST_RUNNER_GPS_MOCK=http://localhost:8099 xcodebuild test -project GPS.xcodeproj -scheme GPS -destination 'platform=macOS' CODE_SIGNING_ALLOWED=NO
```

위젯을 크기마다 밝은 화면과 어두운 화면으로 그린 그림이 `/tmp/gps-shots`에 남습니다. PR을 올리면 GitHub에서 Mac과 아이폰 시뮬레이터로 같은 검사를 하고, 시뮬레이터에서 앱에 로그인해 첨부도 열어 봅니다. 진짜 서버로 로그인한 뒤 서버를 끄고 앱을 새로 여는 검사(`OfflineTests`)는 아이폰과 Mac에서 합니다.

위젯을 바꿨으면 홈 화면에 위젯을 놓고 체크해 보는 검사도 직접 돌립니다. 영어로 설정한 시뮬레이터와 가짜 서버가 필요합니다. 막 켠 시뮬레이터는 위젯 목록이 늦게 나와 실패할 수 있어서 GitHub에서는 돌리지 않습니다.

```bash
xcodebuild test -project GPS.xcodeproj -scheme Home -destination 'platform=iOS Simulator,name=iPhone 17' CODE_SIGN_IDENTITY=-
```
