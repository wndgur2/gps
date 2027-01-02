# 인시핏(Incipit)

Goal, Plan, System을 담는 앱. 계정마다 데이터가 나뉨. 코드와 주소, 데이터베이스 이름의 GPS는 그대로 씀.

- 기능이나 화면을 바꾸기 전에 [docs/intent.md](docs/intent.md) 읽기
- 실행과 배포: [README.md](README.md), [android/README.md](android/README.md), [apple/README.md](apple/README.md)
- 해 볼 만한 것: [docs/backlog.md](docs/backlog.md)

## 규칙

- 앱 기능을 더하면 MCP에도 추가. 로그인과 계정 설정은 제외
- 글, 파일, 알림은 `server/db.js`의 `as()`나 `enter()`로 정한 계정의 것만 읽고 쓰기
- 속성, 수식, 휴지통 규칙은 앱과 MCP가 함께 쓰는 `shared/`에만
- 위젯 API 형식 유지. 이미 설치된 앱이 사용
- 데이터 형식 변경 전 서버 DB 백업. 운영 데이터 삭제는 사용자 승인 필수
- 공개 저장소: 서버 주소, 키, 개인 정보, 주소가 든 APK 금지
- 화면 문구는 짧은 해요체, 색과 간격은 이끼 토큰

## 순서

1. 화면에서 재현
2. 수정하고 검사 실행. 속도에 영향이 있으면 속도도 재기
3. PC와 폰 너비, 밝은 화면과 어두운 화면 확인
4. 버그는 검사에 추가
5. 커밋, 푸시, PR. main에 병합하면 자동으로 배포되니 Actions의 web에서 결과 확인
6. 안드로이드 코드를 바꿨으면 버전을 올려 APK 빌드. 애플 코드를 바꿨으면 아이폰 검사
7. 결정이 바뀌면 `docs/intent.md` 수정
