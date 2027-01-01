# GPS

Goal, Plan, System을 담는 개인용 앱입니다. 목표를 열면 그 목표를 세울 때의 목적, 느낌, 방식, 고민이 한 화면에 먼저 들어옵니다.

![목표를 한눈에 보는 화면](docs/glance.jpg)

- **문서**: `/`로 블록(토글, 콜아웃, 코드, 수식, 도표, 열, 표, 동기화 블록, 버튼, 북마크, 끼워 넣기 등), `@`로 연결과 날짜. 하위 페이지, 댓글, 이력, 잠금, 글꼴과 너비, 템플릿
- **데이터베이스**: 표, 보드, 캘린더, 타임라인, 리스트, 갤러리, 차트, 양식. 관계형, 롤업, 수식, 필터, 정렬, 묶기
- **휴지통**: 하위 페이지까지 함께 들어가고 30일 뒤 완전히 지워짐
- **그래프**: 목표, 계획, 시스템, 고민, 페이지의 연결을 한 장으로
- **가져오기와 내보내기**: Markdown, CSV, HTML, Word, ZIP. 페이지를 링크로 공개
- **오프라인**: 끊겨도 쓰고, 연결되면 기기끼리 동기화
- **MCP**: 앱에서 하는 일을 도구 35개로 모두 할 수 있음. 삭제와 완전 삭제 포함, 고치기 전 내용은 이력에 남음
- **안드로이드**: 앱과 홈 화면 위젯. [android/](android/)

혼자 쓰는 앱이라 여러 사람을 위한 기능(초대, 권한, 팀 공간)은 없습니다. 왜 이렇게 만들었는지는 [의도와 결정](docs/intent.md)에, 이어서 개발할 때의 안내는 [CLAUDE.md](CLAUDE.md)에 있습니다.

## 왜 이런 스택인가

기준은 파일 크기가 아니라 쓸 때의 속도입니다. 아래는 Chrome에서 CPU를 4배 느리게 하고 잰 중앙값 수준의 값입니다.

| | 이전(React, BlockNote) | 지금(SolidJS, ProseMirror) |
|---|---|---|
| 10문단 글 열기 | 약 375ms | 약 28ms |
| 300문단 글 열기 | 491ms | 약 41ms |
| 글자 입력 후 화면 반영 | 8ms | 5ms |
| 앱 다시 켜기 | 약 115ms | 약 71ms |

- **화면**: SolidJS. 제목 한 글자를 고치면 그 제목을 그리는 곳만 바뀝니다.
- **편집기**: ProseMirror를 직접 씁니다. 블록은 평평하게 두고 저장할 때만 중첩합니다.
- **저장**: IndexedDB에 먼저 쓰고, 바뀐 필드만 서버로 보냅니다. 화면은 네트워크를 기다리지 않습니다.
- **서버**: Node와 SQLite. 저장 한 번에 약 0.4ms라 느린 쪽은 늘 네트워크였고, 그래서 바꾸지 않았습니다.
- **디자인**: [이끼](https://github.com/wndgur2/ikki). `public/ikki/`는 배포본(`baaa0ee`)을 그대로 복사한 것입니다.

## 구조

| 경로 | 내용 |
|---|---|
| `src/store.js`, `src/sync.js` | 기기 저장소와 동기화 |
| `src/editor/`, `src/Doc.jsx` | 편집기 |
| `src/Db.jsx`, `src/Graph.jsx` | 데이터베이스, 그래프 |
| `server/` | 저장소(`db.js`), 로그인과 OAuth(`auth.js`), MCP(`mcp.js`), 공개 페이지(`web.js`) |
| `shared/` | 앱과 서버가 함께 쓰는 수식, 속성, 휴지통, Markdown 변환 |
| `android/` | 안드로이드 앱과 위젯 |

## 쓰기

Node 22.13 이상이 필요합니다.

```bash
npm install && npm run build
node server/password.js   # 비밀번호 정하기
npm run serve             # http://localhost:8089, MCP는 /mcp
```

| 할 일 | 명령 |
|---|---|
| 서버 검사 | `npm run check` |
| 브라우저 검사(Chrome 필요) | `npm run check:ui` |
| 속도 재기(항목 1,000개) | `npm run speed` |
| 배포(Docker가 있는 서버) | `GPS_HOST=<ssh 호스트> deploy/deploy.sh` |
| 서버에서 비밀번호 바꾸기(기존 로그인과 MCP 연결은 끊김) | `docker exec -it gps-app-1 node server/password.js` |
| 배포된 MCP 확인 | `docker exec gps-app-1 node server/live.js https://주소` |

서버에는 `/opt/gps/.env`에 `ORIGINS=https://주소`를 적어 둡니다. 여러 개면 쉼표로 나눕니다. 데이터는 `/opt/gps/data`에 있고 14일치를 백업합니다.
