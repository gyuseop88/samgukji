# src/render/AGENTS.md — Phaser 3 렌더링·UI 계층 지침 (2계층)

이 디렉터리는 `src/core/`의 상태와 `BattleEvent[]`를 화면에 표시하고, 플레이어의 마우스·키보드 입력을 코어 커맨드로 전달하는 **프레젠테이션 계층**입니다.

## 핵심 규칙

1. **게임 규칙 중복 계산 금지**: 피해량, 명중률, 이동 범위, 반격 가능 여부, ZOC 판정을 렌더링 코드에서 직접 재계산하지 않습니다. 반드시 `src/core/`의 쿼리·예측 함수를 호출해 표시합니다.
2. **좌표 변환 규칙**: 타일 좌표 `(tx, ty)` ↔ 월드 픽셀 좌표 `(wx, wy)` 변환은 수동 나눗셈을 흩뿌리지 않고 단일 `GridCoordMapper` 유틸(또는 Phaser Tilemap `worldToTileXY` / `tileToWorldXY`)로 통일해 카메라 줌·스크롤 오차를 차단합니다.
3. **현대적 편의성 UI 우선**:
   - **전투 예측 HUD**: 공격·책략 대상에 커서를 올리면 예상 피해량, 명중률, 치명타율, 반격/재반격 여부, 지형 보정(`120% ★`, `80% X`)을 즉시 표시합니다.
   - **범위 오버레이**: 파랑(이동 가능), 빨강(공격/책략 사거리), 주황(적군 위협 범위 토글), 노랑(이동 미리보기 화살표).
   - **배속 및 즉시 스킵**: 전투 연출 배속(`1x / 2x / 즉시`) 및 이동 취소(`Esc` / 우클릭 Undo)를 기본 제공합니다.
4. **픽셀 선명도 보장**:
   - Phaser 설정에서 `pixelArt: true`, `antialias: false`, `roundPixels: true`를 기본으로 유지합니다.
   - Phase 1 프로토타입 단계에서는 외부 이미지 없이 `Phaser.GameObjects.Graphics` 단색 타일·도형·텍스트 라벨만으로 빠르게 검증합니다.

## 권장 하위 구조

```text
src/render/
├── scenes/
│   ├── BootScene.ts         # 에셋·JSON 로드
│   ├── RScene.ts            # 군막 대화·출진 편성·장비/보물 관리·야심 분기
│   └── BattleScene.ts       # 전장(S씬) 메인 씬
├── map/
│   ├── GridRenderer.ts      # 타일맵·지형 라벨·범위 하이라이트·이동 경로 화살표
│   └── UnitSprite.ts        # 유닛 표시, HP/MP 바, 상태이상 아이콘, 피격·흔들림 연출
└── ui/
    ├── CombatPreviewHud.ts  # 전투 예측 패널 (예상 피해·명중·반격·지형 보정)
    ├── UnitInfoPanel.ts     # 장수/부대 스탯·보물·현재 지형 보정치 표시
    ├── ActionMenu.ts        # 공격·책략·아이템·대기·이동 취소 메뉴
    └── DialogueBox.ts       # R씬/S씬 대화창·초상화 표정·선택지·일기토 연출
```
