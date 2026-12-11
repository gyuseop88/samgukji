# AGENTS.md — 삼국지 SRPG 프로젝트 마스터 지도

> **프로젝트 성격**: 개인 소장·1인 플레이용 조조전 스타일 2D 격자 턴제 SRPG  
> **제목**: 《삼국지》  
> **핵심 방향**: 오리지널 군주 중심의 가상·자유 분기 서사 + 조조전 핵심 전술 퍼즐 + 현대적 편의성(전투 예측 UI 등)  
> **개발 방법론**: 마크다운 명세 주도 개발(Spec-Driven Development, SDD) — 이 문서 계층이 프로젝트의 단일 진실 공급원(Single Source of Truth)입니다.

---

## 1. 기술 스택 및 실행 환경

| 영역 | 기술 선택 | 비고 |
|---|---|---|
| 언어 | TypeScript (strict 모드) | AI 코드 생성 정확도 및 타입 안전성 확보 |
| 게임 엔진 | Phaser 3 | 2D 턴제 격자 렌더링·입력·애니메이션 |
| 번들러/개발 서버 | Vite | 로컬 브라우저 즉시 실행 및 HMR |
| 테스트/시뮬레이션 | Vitest (+ 추후 Playwright) | 헤드리스 시뮬레이션 단위 테스트 및 자동 밸런싱 |
| 데이터 포맷 | 평문 JSON (`data/*.json`) | 병과·지형·책략·보물·장수·스테이지 데이터 주도 분리 |
| 서사 스크립트 | 선언형 R/S 씬 스크립트 (추후 Ink / Yarn 연동 가능) | 군막 대화(R씬), 전투 이벤트·일기토(S씬), 야심/패도 분기 |

---

## 2. 프로젝트 폴더 구조 (목표 아키텍처)

```text
/
├── AGENTS.md                    # [1계층] 프로젝트 전역 규칙 및 문서 지도 (현재 파일)
├── docs/                        # [3계층] 도메인 계약 및 상세 스펙
│   ├── game-design.md           # 핵심 루프, 이색 군주 서사, 육성·편의성 설계
│   ├── combat-formula.md        # 이중 능력치, 물리/책략 공식, 사거리·반격·ZOC, 절사평균
│   ├── terrain-magic.md         # 지형 보정, 날씨, 4대 속성 책략 매트릭스
│   ├── data-schema.md           # JSON 데이터 스키마 및 보물/특성 이벤트 훅(Hook) 규격
│   ├── ai-tactics.md            # 영향력 맵 + 유틸리티 적군 AI 설계
│   ├── roadmap.md               # Phase 0~4 버티컬 슬라이스 제작 로드맵
│   └── specs/                   # 기능별 수명주기 문서 (*-plan.md / *-spec.md / *-guide.md)
├── data/                        # 평문 게임 데이터 (classes, terrains, skills, treasures, generals, stages)
├── src/
│   ├── core/                    # 순수 시뮬레이션 코어 (Headless — Phaser/DOM 의존 절대 금지)
│   │   └── AGENTS.md            # [2계층] 코어 모듈 지침
│   ├── render/                  # Phaser 3 렌더링·카메라·UI·전투 예측 오버레이
│   │   └── AGENTS.md            # [2계층] 렌더링/UI 모듈 지침
│   └── main.ts                  # 앱 진입점
├── assets/                      # 스프라이트·타일셋·초상화·BGM/SFX
│   └── AGENTS.md                # [2계층] 그래픽·오디오 에셋 규칙
└── tests/                       # Vitest 단위 테스트 및 헤드리스 전투 시뮬레이터
```

---

## 3. 절대 준수 전역 규칙 (Global Rules)

1. **3계층 엄격 분리 (Core / Data / Presentation)**
   - `src/core/`는 화면 렌더링 없이 Node.js/Vitest 환경에서 단독 실행(Headless)되어야 합니다.
   - `src/core/` 내부에서 `phaser`, `window`, `document` 등 브라우저/엔진 API를 절대 `import`하지 않습니다.
   - 병과·지형·책략·보물·스테이지 규칙은 코드에 하드코딩하지 않고 `data/*.json`과 이벤트 훅으로 구동합니다.
2. **Clarity Gate (선 질문 원칙)**
   - 명세에 정의되지 않았거나 모호한 게임 규칙·밸런스 수치가 있으면 임의로 추정해 구현하지 말고, 먼저 사용자에게 질문하거나 `docs/*.md` 명세를 갱신한 뒤 구현합니다.
3. **검증 의무화 (Verify Before Done)**
   - 코드를 수정한 뒤에는 반드시 타입 체크(`npx tsc --noEmit`) 및 단위 테스트(`npm test`)를 실행해 통과를 확인합니다.
   - 모든 전투 공식·ZOC·보물 훅·AI 점수는 헤드리스 테스트 케이스로 검증 가능해야 합니다.
4. **SDD 수명주기 및 문서 라운드트립**
   - 신규 기능 개발 시 `docs/specs/<feature>-plan.md`(목표·완료 기준) → `<feature>-spec.md`(데이터 변경·파일 체크리스트·검증 커맨드) 순서로 작성하고, 구현 중 바뀐 설계나 예외 사항은 반드시 문서에 역반영합니다.
5. **실시간 물리 내비게이션 금지**
   - 이동 가능 범위는 **다익스트라(Dijkstra) / 가중치 BFS 플러드 필**로 계산하며, ZOC(적 인접 시 잔여 이동력 0)를 탐색 단계에 직접 통합합니다.

---

## 4. 문서 인덱스 (Progressive Disclosure)

작업할 영역에 해당하는 문서만 선택적으로 열어 문맥을 유지하세요.

- **기획·서사·편의성**: [docs/game-design.md](docs/game-design.md)
- **전투 공식·ZOC·스케일링**: [docs/combat-formula.md](docs/combat-formula.md)
- **지형·날씨·책략 매트릭스**: [docs/terrain-magic.md](docs/terrain-magic.md)
- **JSON 데이터 스키마·보물 훅**: [docs/data-schema.md](docs/data-schema.md)
- **적군 전술 AI 설계**: [docs/ai-tactics.md](docs/ai-tactics.md)
- **제작 로드맵 (Phase 0~4)**: [docs/roadmap.md](docs/roadmap.md)
- **모듈별 규칙**: [src/core/AGENTS.md](src/core/AGENTS.md) · [src/render/AGENTS.md](src/render/AGENTS.md) · [assets/AGENTS.md](assets/AGENTS.md)
- **현재 착수 예정 기능 명세**: [docs/specs/phase1-core-prototype-plan.md](docs/specs/phase1-core-prototype-plan.md) · [docs/specs/phase1-core-prototype-spec.md](docs/specs/phase1-core-prototype-spec.md)
