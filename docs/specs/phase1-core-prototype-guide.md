# Phase 1 Guide — 코어 전술 프로토타입 실행 및 구조 안내

## 1. 로컬 실행 방법
```bash
npm.cmd run dev
```
실행 후 브라우저에서 `http://localhost:5173` 을 열면 《삼국지》 Phase 1 12×12 전장 프로토타입을 바로 플레이할 수 있습니다.

> Windows PowerShell에서 `npm` 실행 정책 오류가 뜨면 `npm.cmd` 를 사용하세요.

## 2. 조작 방법
- **아군 부대 클릭**: 이동 가능 범위(파랑) + ZOC 정지 타일(노란 점) + 현재 위치 공격 가능 범위(빨강) 표시
- **파랑 타일 호버 → 클릭**: 노랑 이동 경로 미리보기 확인 후 이동
- **빨강 범위 내 적 호버 → 클릭**: 우측 패널에서 **전투 예측(예상 피해·명중·치명·연타·반격 여부·지형 보정)** 확인 후 공격 실행
- **`Space` / 부대 재클릭 / `[대기]` 버튼**: 현재 부대 행동 종료
- **`Esc` / 우클릭 / `[이동 취소]` 버튼**: 공격·대기 확정 전이라면 이동 전 위치로 즉시 Undo
- **`T` / `[위협 범위]` 버튼**: 적군 전체 최대 공격 범위(주황 오버레이) 토글
- **`E` / `[턴 종료]` 버튼**: 남은 아군 행동 건너뛰고 적군 턴 진행
- **`R` / `[전투 초기화]` 버튼**: 12×12 전장 즉시 재시작

## 3. 구현된 핵심 구조 (3계층 분리)
- **데이터 계층 (`data/`)**: `classes.json`(군주·보병·기병·궁병), `terrains.json`(평지·숲·마을·관문·성벽), `stages/test_12x12.json`
- **헤드리스 코어 (`src/core/`)**: Phaser/DOM 의존성 0. 다익스트라+ZOC(`grid/pathfinding.ts`), 사거리 비대칭(`grid/range.ts`), 이중 능력치·지형 보정(`combat/stats.ts`), 물리 피해·무반격·전투 예측(`combat/damage.ts`), 턴 상태머신·Undo·거점 회복·임시 적군 AI(`turn/stateMachine.ts`)
- **Phaser 3 프레젠테이션 (`src/render/`)**: `GridRenderer.ts` + `BattleScene.ts` + `src/main.ts`
- **검증 테스트 (`tests/`)**: `pathfinding.test.ts`, `combat.test.ts`, `turn.test.ts` (12개 테스트 통과)
