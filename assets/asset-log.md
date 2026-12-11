# 에셋 생성 및 후처리 로그 (`assets/asset-log.md`)

> 본 프로젝트의 모든 그래픽 에셋은 **저작권 안전한 오리지널 디자인**으로 생성·후처리되었습니다.

## 1. 오리지널 장수 초상화 (`public/assets/portraits/`)
- 화풍: 후한 말 동양 전통 수묵·채색 일러스트풍 (192×192 PNG, 1:1)
- 파일 목록:
  - `ally_lord.png` — 주인공 (오리지널 군주, 남청·금빛 찰갑, 붉은 망토, 청동 관)
  - `ally_strategist.png` — 군사 (백의·옥색 도포, 학우선 부채)
  - `ally_infantry.png` — 호위대장 (중갑 철투구·녹색 망토)
  - `enemy_boss.png` — 적 수장 (흑철·진홍 찰갑, 붉은 깃 투구)

## 2. 오리지널 전장 SD 픽셀 스프라이트 (`public/assets/sprites/`)
- 화풍: 레트로 16/32비트 SRPG 2.5등신 SD 픽셀아트, 3/4 탑다운 시점
- 후처리 파이프라인 (`process_assets.ps1`):
  1. 마젠타(`#FF00FF`) 외곽 플러드필 + 닫힌 틈새 전역 키잉 + 1px 프린지 제거
  2. 캐릭터 바운딩 박스 기준 하단 바닥선 정렬 크롭
  3. **최근접 이웃(Nearest Neighbor)** 리샘플링으로 `64×64` 투명 PNG 출력
- 파일 목록: `warlord.png`, `infantry.png`, `cavalry.png`, `archer.png`, `strategist.png`

## 3. 전장 타일 텍스처 (`src/render/map/TileTextures.ts`)
- Phaser 오프스크린 `CanvasTexture`로 런타임 생성되는 48×48 채색 타일 7종:
  - `plain`, `forest`, `wasteland`, `shallow_water`, `village`, `fortress`, `wall`

## 4. R씬 오리지널 채색 배경 (`public/assets/backgrounds/`)
- 화풍: 후한 말 전통 동양 수채·수묵 채색 3/4 아이소메트릭 배경 (인물/UI 없음)
- 파일 목록:
  - `border_street.jpg` — 변방 성곽 돌바닥 거리 (제1장 R씬)
  - `camp_courtyard.jpg` — 목책·천막·복숭아꽃이 어우러진 군막 안뜰 (제2~3장 R씬 및 군막 정비 화면)
