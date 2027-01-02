# 인시핏(Incipit)

Goal, Plan, System을 담는 앱입니다. 이름은 글을 여는 첫 구절이라는 뜻입니다. 목표를 열면 그 목표를 세울 때의 목적, 느낌, 방식, 고민이 한 화면에 먼저 들어옵니다.

2027-01-02부터 주소는 <https://gps.leejunghyeok.com>입니다. 예전 sam-lee.cloud 주소는 2027-02-08에 만료됩니다.

![목표를 한눈에 보는 화면](docs/glance.jpg)

- **문서**: `/`로 블록, `@`로 연결과 날짜. 하위 페이지, 댓글, 이력, 템플릿
- **데이터베이스**: 같은 기록을 표, 보드, 캘린더 등 여러 모양으로
- **휴지통**: 하위 페이지까지 함께 넣고 되살리기
- **홈**: 처음 여는 화면도 페이지. 목표, 오늘, 다가오는 계획 같은 모아 보기와 글, 데이터베이스를 마음대로 놓음
- **테마 색**: 정해 둔 색이나 원하는 색으로. 모든 기기의 앱과 위젯에 함께 적용
- **그래프**: 목표, 계획, 시스템, 고민, 페이지의 연결을 한 장으로
- **가져오기와 내보내기**: 다른 앱의 문서와 표를 옮기고, 페이지를 링크로 공개
- **오프라인**: 끊겨도 쓰고, 연결되면 기기끼리 동기화
- **MCP**: 앱에서 하는 일을 모두 할 수 있음. 고치기 전 내용은 이력에 남음
- **안드로이드**: 앱과 홈 화면 위젯. 로그인 화면이나 설정에서 내려받음. [android/](android/)
- **아이폰과 아이패드**: 앱과 위젯. [apple/](apple/)

각자 자기 계정으로 쓰고, 계정마다 데이터가 나뉩니다. 함께 쓰는 기능(초대, 권한, 팀 공간)은 없습니다. 왜 이렇게 만들었는지는 [의도와 결정](docs/intent.md)에, 개발 규칙은 [CLAUDE.md](CLAUDE.md)에 있습니다.

## 쓰기

```bash
npm install && npm run build
node server/password.js   # 처음 계정(gps)의 비밀번호 정하기
npm run serve             # http://localhost:8089, MCP는 /mcp
```

| 할 일 | 명령 |
|---|---|
| 서버 검사 | `npm run check` |
| 브라우저 검사(Chrome 필요) | `npm run check:ui` |
| 속도 재기 | `npm run speed` |
| 직접 배포(Docker가 있는 서버) | `GPS_HOST=<ssh 호스트> deploy/deploy.sh` |
| 웹에서 받을 안드로이드 앱 올리기 | `GPS_HOST=<ssh 호스트> deploy/apk.sh <버전 번호> <APK 파일>` |
| 서버에서 비밀번호 바꾸기(그 계정의 로그인과 MCP 연결은 끊김) | `docker exec -it gps-app-1 node server/password.js [이메일]` |
| 배포된 MCP 확인 | `docker exec gps-app-1 node server/live.js https://주소` |

서버에는 `/opt/gps/.env`에 `ORIGINS=https://주소`를 적어 둡니다. 여러 개면 쉼표로 나눕니다. 데이터와 백업은 `/opt/gps/data`에 있습니다.

## 자동 배포

main에 병합하면 GitHub Actions가 검사를 돌리고, 통과하면 서버가 그 커밋을 받아 빌드합니다. 띄우기 전에 DB를 백업하고, 새 버전이 응답하지 않으면 이전 버전으로 되돌립니다. 문서와 안드로이드, 애플 코드만 바뀌면 배포하지 않습니다.

- **켜고 끄기**: 저장소 Actions 변수 `AUTO_DEPLOY`가 `on`일 때만 배포
- **다시 배포**: Actions의 web에서 Run workflow
- **서버**: `deploy/ci.sh`를 `/opt/gps/ci.sh`에 두고, 배포 전용 공개 키를 `authorized_keys`에 `restrict,command="/opt/gps/ci.sh" ssh-ed25519 …`로 등록
- **GitHub**: main만 쓸 수 있는 `production` 환경에 비밀값 `DEPLOY_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_HOST`, `DEPLOY_PORT`(기본 22), `DEPLOY_USER`, `DEPLOY_URL`(`https://주소`)

## 계정

이메일이나 Google, 카카오, 네이버로 가입합니다. 계정이 생기기 전부터 쓰던 데이터는 처음 계정의 것입니다. 이메일 칸에 `gps`와 쓰던 비밀번호를 넣고, **설정 > 계정**에서 이메일을 정하거나 소셜 계정을 연결합니다. 연결하지 않은 소셜로 들어오면 새로 시작할지, 쓰던 계정에 연결할지 묻습니다. 잊은 비밀번호는 로그인 화면에서 메일을 받아 다시 정합니다. 처음 계정이 이메일을 정하지 않았거나 메일을 켜지 않았으면 서버에서 위 명령으로 바꿉니다.

**설정 > 계정 > 계정 삭제**는 그 계정의 글, 파일, 이력, 백업을 바로 지웁니다. 이메일과 비밀번호 해시는 계정 목록 백업(`backups/accounts`)에 14일 동안 남습니다. 처음 계정은 지울 수 없습니다.

`/opt/gps/.env`에 적는 값입니다. 소셜 로그인은 두 값을 모두 넣은 것만 켜집니다.

| 값 | 내용 |
|---|---|
| `SIGNUP` | `open`이면 누구나 가입할 수 있음. 기본은 `closed` |
| `QUOTA_MB` | 처음 계정을 뺀 한 사람의 파일 한도. 기본은 1000 |
| `GOOGLE_ID`, `GOOGLE_SECRET` | [Google Cloud](https://console.cloud.google.com/auth/clients)의 웹 애플리케이션 클라이언트 |
| `KAKAO_ID`, `KAKAO_SECRET` | [Kakao Developers](https://developers.kakao.com/console/app)의 REST API 키와 클라이언트 시크릿. 카카오 로그인을 켜고 동의항목에서 닉네임을 고름 |
| `NAVER_ID`, `NAVER_SECRET` | [네이버 개발자 센터](https://developers.naver.com/apps/)의 Client ID와 Client Secret |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | 비밀번호 찾기 메일을 보낼 서버. 포트 기본은 465 |
| `MAIL_FROM` | 보내는 주소. `SMTP_HOST`와 함께 넣어야 비밀번호 찾기가 켜짐 |

각 회사에는 돌아올 주소로 `https://주소/auth/google/callback`을 등록합니다. `google` 자리에 `kakao`, `naver`를 넣고, `ORIGINS`가 여러 개면 모두 등록합니다.
