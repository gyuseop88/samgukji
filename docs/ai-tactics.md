# 전술 적군 AI 설계 — 영향력 맵 + 유틸리티 AI

> **핵심 디자인 철학**: SRPG 적군 AI는 체스 엔진처럼 플레이어를 압살하는 것이 목적이 아닙니다. **일관되고 납득 가능한 전술 논리**로 움직여, 플레이어가 적의 성향을 읽고 유인·역이용(Outsmart)할 수 있을 때 가장 큰 재미가 발생합니다.

---

## 1. 4단계 의사결정 파이프라인

거대한 `if-else` 의사결정 트리를 피하고, 매 적군 유닛 행동 차례마다 아래 4단계를 수행합니다.

1. **전장 영향력 맵(Tactical Influence Map) 계산**:
   - **위협도 맵 (`ThreatMap`)**: 각 타일에 대해 도달·공격 가능한 아군 유닛들의 예상 최대 피해 합산을 기록합니다.
   - **밀집도 맵 (`ClusterMap`)**: 아군 유닛이 뭉쳐 있는 정도를 기록해 광역 책략(`cross`, `square3x3`, `line6`)의 최적 타격 지점을 포착합니다.
   - **지형 가치 맵 (`TerrainValueMap`)**: 해당 적군 병과의 지형 보정(120% 성·관문, 110% 마을 회복 등)과 거점 방어 목표 타일 가중치를 기록합니다.
2. **후보 행동 열거**:
   - 다익스트라 플러드 필로 현재 유닛이 도달 가능한 모든 타일(현재 위치 포함)을 열거합니다.
   - 각 이동 타일에서 수행 가능한 모든 행동 `(tile, actionType, targetOrArea)` 조합을 생성합니다(물리 공격, 책략, 회복/보조, 대기).
3. **유틸리티 점수 평가 (Utility Scoring)**:
   - 모든 후보 조합에 대해 `src/core/combat/`의 예측 함수(`previewAttack`, `previewSkill`)를 호출해 결정론적 기대 점수를 산출합니다.
   ```text
   Score = w_dmg     * expectedDamageRatio
         + w_kill    * killBonus
         + w_counter * (-expectedCounterDamageRatio)
         + w_terrain * terrainValue(tile)
         + w_threat  * (-threatMap(tile))
         + w_advance * approachProgress(tile)
         + w_heal    * expectedHealRatio
   ```
4. **최고 점수 행동 실행**:
   - 최고 점수 조합을 실행합니다(동점 시 시드 RNG 또는 결정론적 타이브레이커 사용).

---

## 2. 부대 성격별 AI 프로파일 (`ai_profile`)

가중치 프리셋만으로 조조전 특유의 다양한 적 부대 성격을 깔끔하게 표현합니다.

| 프로파일 ID | 성향 | 핵심 가중치 특징 | 전술적 체감 |
|---|---|---|---|
| `aggressive` | 돌격형 | `w_dmg`·`w_kill`·`w_advance` 높음, `w_threat` 낮음 | 위험을 무릅쓰고 아군에게 쇄도, 상성 유리 대상 우선 타격 |
| `tactical` | 표준 전술형 | `w_dmg`·`w_counter`·`w_terrain` 균형 | 반격 없는 사거리 각(대각선/원거리)과 유리 지형을 선호 |
| `defend_point` | 거점 사수형 | 지정 타일(`anchor`) 이탈 페널티 매우 높음 | 성문·관문에서 회복을 받으며 사거리 내 침입자만 요격 |
| `passive_trigger` | 대기 후 각성형 | 아군이 특정 구역 진입 또는 피격 전까지 대기 | 복병·후방 본대 연출에 활용 |
| `support_healer` | 회복·책략 우선형 | `w_heal`·`w_threat` 높음, 아군 밀집 지형 후방 유지 | 체력 낮은 적 보스 우선 회복, 후방 안전 지형 선호 |

---

## 3. 전술 체감 규칙 (조조전 감각 반영)

- **상성·취약 대상 선호**: 방어력이 높은 보병보다 추가 피해가 잘 들어가는 기병·책사·궁병을 자연스럽게 우선 공격합니다(`expectedDamageRatio`에 자동 반영).
- **반격 회피 각 선호**: 보병·궁병 AI는 동일한 피해량이라면 반격을 받지 않는 위치(대각선 또는 거리 2)를 자동 선택합니다(`w_counter` 반영).
- **광역 책략 우선**: 책사 AI는 `ClusterMap` 기반으로 2부대 이상 동시 타격 시 총합 예상 피해가 크게 올라가므로 자연스럽게 밀집 대형을 노립니다.
