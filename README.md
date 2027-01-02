# GPS

Goal, Plan, System을 담는 개인용 앱입니다. 목표를 열면 그 목표를 세울 때의 목적, 느낌, 방식, 고민이 한 화면에 먼저 들어옵니다.

![목표를 한눈에 보는 화면](docs/glance.jpg)

- **문서**: `/`로 블록, `@`로 연결과 날짜. 하위 페이지, 댓글, 이력, 템플릿
- **데이터베이스**: 같은 기록을 표, 보드, 캘린더 등 여러 모양으로
- **휴지통**: 하위 페이지까지 함께 넣고 되살리기
- **그래프**: 목표, 계획, 시스템, 고민, 페이지의 연결을 한 장으로
- **가져오기와 내보내기**: 다른 앱의 문서와 표를 옮기고, 페이지를 링크로 공개
- **오프라인**: 끊겨도 쓰고, 연결되면 기기끼리 동기화
- **MCP**: 앱에서 하는 일을 모두 할 수 있음. 고치기 전 내용은 이력에 남음
- **안드로이드**: 앱과 홈 화면 위젯. [android/](android/)
- **아이폰과 Mac**: 앱과 위젯. [apple/](apple/)

혼자 쓰는 앱이라 여러 사람을 위한 기능(초대, 권한, 팀 공간)은 없습니다. 왜 이렇게 만들었는지는 [의도와 결정](docs/intent.md)에, 개발 규칙은 [CLAUDE.md](CLAUDE.md)에 있습니다.

## 쓰기

```bash
npm install && npm run build
node server/password.js   # 비밀번호 정하기
npm run serve             # http://localhost:8089, MCP는 /mcp
```

| 할 일 | 명령 |
|---|---|
| 서버 검사 | `npm run check` |
| 브라우저 검사(Chrome 필요) | `npm run check:ui` |
| 속도 재기 | `npm run speed` |
| 직접 배포(Docker가 있는 서버) | `GPS_HOST=<ssh 호스트> deploy/deploy.sh` |
| 서버에서 비밀번호 바꾸기(기존 로그인과 MCP 연결은 끊김) | `docker exec -it gps-app-1 node server/password.js` |
| 배포된 MCP 확인 | `docker exec gps-app-1 node server/live.js https://주소` |

서버에는 `/opt/gps/.env`에 `ORIGINS=https://주소`를 적어 둡니다. 여러 개면 쉼표로 나눕니다. 데이터와 백업은 `/opt/gps/data`에 있습니다.

## 자동 배포

main에 병합하면 GitHub Actions가 검사를 돌리고, 통과하면 서버가 그 커밋을 받아 빌드합니다. 띄우기 전에 DB를 백업하고, 새 버전이 응답하지 않으면 이전 버전으로 되돌립니다. 문서와 안드로이드, 애플 코드만 바뀌면 배포하지 않습니다.

- **켜고 끄기**: 저장소 Actions 변수 `AUTO_DEPLOY`가 `on`일 때만 배포
- **다시 배포**: Actions의 web에서 Run workflow
- **서버**: `deploy/ci.sh`를 `/opt/gps/ci.sh`에 두고, 배포 전용 공개 키를 `authorized_keys`에 `restrict,command="/opt/gps/ci.sh" ssh-ed25519 …`로 등록
- **GitHub**: main만 쓸 수 있는 `production` 환경에 비밀값 `DEPLOY_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_HOST`, `DEPLOY_PORT`(기본 22), `DEPLOY_USER`, `DEPLOY_URL`(`https://주소`)
