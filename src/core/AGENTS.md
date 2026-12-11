# src/core/AGENTS.md — 순수 시뮬레이션 코어 지침 (2계층)

이 디렉터리는 게임의 **모든 규칙·상태·전투 계산·경로 탐색·적군 AI**를 담당하는 **헤드리스(Headless) 시뮬레이션 코어**입니다.

## 핵심 불변 규칙

1. **렌더링·브라우저 의존 금지**: `phaser`, `window`, `document`, `HTMLCanvasElement` 등 UI/렌더링 API를 절대 `import`하지 않습니다.
2. **결정론적(Deterministic) 실행**: 전투 명중·치명타·연속공격 등의 난수는 주입 가능한 PRNG(`Rng` 인터페이스, 시드 기반)를 사용합니다. `Math.random()` 직접 호출을 금지합니다.
3. **불변 예측 vs 상태 변경 분리**:
   - `previewAttack(state, attackerId, defenderId)` / `previewSkill(...)` 같은 **전투 예측 함수**는 `BattleState`를 절대 변경하지 않고 예상 피해·명중률·치명타율·반격 가능 여부만 반환합니다.
   - 실제 행동 실행(`executeAttack`, `executeSkill`, `moveUnit`)은 명확한 `BattleEvent[]` 로그를 반환해 렌더링 계층이 애니메이션·이펙트·타격음을 재생할 수 있게 합니다.
4. **하드코딩 금지 & 훅(Hook) 패턴 준수**:
   - 보물·장수 고유 특성은 `if (item.id === "red_hare")`처럼 ID로 분기하지 않고, `treasures.json`에 선언된 `hooks` 키(`on_move_ignore_zoc`, `on_counter_recounter` 등)를 이벤트 파이프라인에서 조회해 처리합니다.
5. **그리드 & ZOC 규칙**:
   - 이동 가능 타일 계산은 다익스트라(가중치 BFS) 플러드 필로 구현하며, 각 타일에 `{ cost, remainingMove, prev }`를 기록합니다.
   - 적 유닛 점유 타일은 통과 불가, 적 인접 타일 진입 시(`on_move_ignore_zoc` 보유 시 제외) `remainingMove = 0` 처리로 ZOC를 구현합니다.

## 권장 하위 구조

```text
src/core/
├── types.ts             # 핵심 도메인 타입 (Unit, Tile, BattleState, BattleEvent 등)
├── rng.ts               # 시드 기반 결정론적 난수 생성기
├── grid/
│   ├── pathfinding.ts   # 다익스트라 이동 범위, ZOC, prev 역추적 경로
│   └── range.ts         # 사거리 패턴 (4방향/8방향/간접/십자/3x3/직선6칸)
├── combat/
│   ├── stats.ts         # 장수/부대 이중 능력치, 등급 보정, 지형 보정 계산
│   ├── damage.ts        # 물리·책략 피해, 명중·회피·치명타·연속공격, 반격·재반격
│   ├── hooks.ts         # 규칙 파괴형 보물·특성 이벤트 훅 레지스트리
│   └── scaling.ts       # 50% 절사평균 기반 적 레벨 스케일링
├── turn/
│   ├── stateMachine.ts  # 턴 상태머신 (아군/우군/적군 페이즈, 회복, 날씨 변화, 승패 판정)
│   └── undo.ts          # 이동 되돌리기(Undo) 스냅샷 스택
├── ai/
│   ├── influenceMap.ts  # Threat / Cluster / Terrain Value 맵 계산
│   └── utilityAi.ts     # 성향별 가중치 유틸리티 평가 및 행동 선택
└── data/
    └── loader.ts        # data/*.json 파싱 및 스키마 검증
```
