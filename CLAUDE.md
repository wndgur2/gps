# GPS

Goal, Plan, System을 담는 1인용 앱.

- 의도와 결정: [docs/intent.md](docs/intent.md) (기능, 화면 변경 전에 읽기)
- 구조, 명령, 배포: [README.md](README.md)
- 안드로이드: [android/README.md](android/README.md)
- 해 볼 만한 것: [docs/backlog.md](docs/backlog.md)

## 규칙

- 목표 화면은 구조와 분위기가 글보다 먼저
- 독촉, 연속 기록, 달성률 압박 금지
- 앱 안의 AI는 글쓰기에 개입 금지
- 화면은 네트워크를 기다리지 않음. 성능 기준은 `npm run speed`
- 앱 기능을 더하면 `server/mcp.js`에도 추가
- 데이터 형식 변경 전 서버 DB 백업. 운영 데이터 삭제는 사용자 승인 필수
- 공개 저장소: 서버 주소, 키, 개인 정보, 주소가 든 APK 금지
- 화면 문구는 짧은 해요체, 색과 간격은 이끼 `--ds-*`

## 구조

- 모든 기록은 `items`. `type`: goal, plan, system, worry, page, db
- 연결 = `links` + 글 속 `@언급`, 양방향
- `GPS` DB(id `gps`)는 `items()`에 없음. `find('gps')` 사용
- `deletedAt` = 휴지통, `purged` = 완전 삭제 표시
- 동기화는 필드 단위. 보내지 않은 필드는 기기 값 우선
- 새 필드는 `src/store.js`의 `LIGHT`(목록 재계산 안 함), `NET`(연결, 페이지 나무 재계산) 확인
- 속성, 수식, 휴지통 규칙은 `shared/`에만
- 편집기 블록은 평평하게 + `indent`, 저장할 때만 중첩
- `/api/widget`, `/api/quick` 형식 유지(설치된 앱이 사용)

## 주의

- `Pop` 본문의 `untrack` 유지(없으면 입력칸 초점 잃음)
- 공개 페이지 CSP는 `/p`, `/f`에만
- 목록 안 `.emo`는 `flex:none`
- 표를 고치면 폰 너비에서 가로 스크롤 확인
- Enter 처리 시 `isComposing` 확인

## 순서

1. 화면에서 재현
2. 수정, `npm run check`, 화면 변경 시 `npm run check:ui`
3. PC와 384px, 밝은 화면과 어두운 화면 확인
4. 버그는 `test/`에 검사 추가
5. 커밋, 푸시, 배포, 공개 주소 확인
6. `android/` 변경 시에만 `gpsVersionCode` 올려 APK 빌드
7. 결정이 바뀌면 `docs/intent.md` 수정
