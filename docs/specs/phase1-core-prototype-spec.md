# Phase 1 Spec — 코어 전술 프로토타입 구현 체크리스트

## 1. 프로젝트 설정 및 의존성
- `package.json`:
  - `dependencies`: `phaser`
  - `devDependencies`: `typescript`, `vite`, `vitest`
  - `scripts`: `"dev": "vite"`, `"build": "tsc && vite build"`, `"test": "vitest run"`, `"typecheck": "tsc --noEmit"`
- `tsconfig.json`: `strict: true`, `target: "ES2022"`, `moduleResolution: "bundler"`, `noUnusedLocals: true`

## 2. 데이터 파일 생성 (`data/`)
- [x] `data/classes.json` — 4병과 (`warlord`, `infantry`, `cavalry`, `archer`)
- [x] `data/terrains.json` — 5지형 (`plain`, `forest`, `village`, `fortress`, `wall`)
- [x] `data/stages/test_12x12.json` — 12×12 테스트 전장 (중앙 관문/숲 길목 배치, 아군 4부대 vs 적군 4부대)

## 3. 코어 모듈 구현 체크리스트 (`src/core/`)
- [x] `src/core/types.ts` — `Coord`, `TerrainDef`, `ClassDef`, `UnitState`, `BattleState`, `BattleEvent`, `AttackPreview`
- [x] `src/core/rng.ts` — Mulberry32 기반 시드 PRNG (`createRng(seed)`)
- [x] `src/core/grid/pathfinding.ts`:
  - `computeReachableTiles(state, unitId)`: 다익스트라 플러드 필 + ZOC(`remainingMove = 0`) + `prev` 링크 맵
  - `reconstructPath(reachable, target)`: 시작→목표 좌표 배열 역추적
- [x] `src/core/grid/range.ts`:
  - `getAttackableCoords(origin, pattern, width, height)` (`melee_4`, `melee_8`, `ranged_bow`)
  - `isInAttackRange(attackerPos, targetPos, pattern)`
- [x] `src/core/combat/stats.ts` — 장수/부대 기본 능력치 + 지형 배율 적용 실효 스탯 계산
- [x] `src/core/combat/damage.ts`:
  - `previewPhysicalAttack(state, attackerId, defenderId)` (상태 불변)
  - `executePhysicalAttack(state, attackerId, defenderId, rng)` → `BattleEvent[]` (공격 → 명중/치명타 → 생존·사거리 확인 → 반격)
- [x] `src/core/turn/stateMachine.ts`:
  - `moveUnit`, `waitUnit`, `undoMove`, `endFactionTurn`, `checkBattleOutcome`
  - 임시 적군 턴 실행기 (`runSimpleEnemyTurn`: 도달 가능 타일 중 최고 피해·무반격 각 우선 공격 또는 최단 접근)

## 4. 렌더링·UI 구현 체크리스트 (`src/render/`)
- [x] `index.html` 및 `src/main.ts` — Phaser 3 게임 부트스트랩 (`pixelArt: true`)
- [x] `src/render/map/GridRenderer.ts` — 12×12 단색 타일(`48×48px`), 이동/공격/위협 범위 하이라이트, 경로 미리보기 선
- [x] `src/render/scenes/BattleScene.ts` — 유닛 도형·병과 글자·HP 바, 클릭 선택/이동/공격/대기/Undo(`Esc`·우클릭), 전투 예측 패널, 턴 종료 버튼, 승패 알림

## 5. 단위 테스트 체크리스트 (`tests/`)
- [x] `tests/pathfinding.test.ts` — 지형 이동 비용 차감, 성벽 불가, 아군 통과·정지 불가, 적 점유 불가, **ZOC 진입 시 이동력 0 소진**, 적토마 훅 예외
- [x] `tests/combat.test.ts` — 보병 대각선 공격 시 기병 무반격, 궁병 거리 2 공격 시 무반격, 기병 인접 공격 시 보병 반격, 최소 피해 1 보장
- [x] `tests/turn.test.ts` — 이동 Undo 원상복구, 전 유닛 행동 종료 시 턴 교대 + 거점 회복, 전멸 시 승패 판정, 턴 초과 패배

## 6. 종료 검증 커맨드
```bash
npm run typecheck
npm test
npm run build
```
