# 데이터 주도(Data-Driven) JSON 스키마 및 보물 훅 규격

> 모든 게임 규칙 데이터는 `data/` 폴더 아래 평문 JSON으로 관리합니다. 밸런스 수정·병과 추가·신규 보물·커스텀 이색 군주 캠페인 추가 시 엔진 코드를 수정하지 않는 것이 목표입니다.

---

## 1. 핵심 데이터 파일 목록 (6종)

| 파일 경로 | 역할 |
|---|---|
| `data/classes.json` | 병과 5대 능력치 등급(S/A/B/C), 이동력, 공격 사거리 패턴, 지형 이동비용·적성 그룹 |
| `data/terrains.json` | 지형별 통과 여부, 기본 공·방 보정, HP 회복률, 허용 책략 속성 |
| `data/skills.json` | 책략 속성, MP 비용, 사거리, 범위 형태, 위력 배율, 명중률, 날씨 차단 규칙 |
| `data/treasures.json` | 일반/보물 장비 스탯, 최대 레벨(3/9), 규칙 파괴형 이벤트 훅(`hooks`) 배열 |
| `data/generals.json` | 장수 5대 능력치, 기본 병과, 고유 특성 훅, 초상화/대사 메타 정보 |
| `data/stages/<id>.json` | 맵 그리드(또는 Tiled JSON 경로), 초기 날씨, 아군 슬롯, 적 배치·레벨 오프셋, 승패 조건, 전투 이벤트 트리거 |

---

## 2. 스키마 상세 정의 (TypeScript 인터페이스 계약)

### 2.1 `classes.json`
```json
{
  "id": "cavalry_heavy",
  "name": "중기병",
  "category": "cavalry",
  "move": 6,
  "stat_grades": { "atk": "S", "spi": "C", "def": "A", "agi": "B", "mor": "A" },
  "attack_pattern": "melee_4",
  "move_cost_group": "cavalry",
  "terrain_affinity_group": "cavalry",
  "magic_damage_taken_mult": 1.0,
  "learnable_skills": []
}
```
- `magic_damage_taken_mult`: 특수 병종 책략 추가 피해(예: 서량/야수 계열 `1.1`, 목인/토인 계열 `1.3`).

### 2.2 `terrains.json`
```json
{
  "id": "fortress",
  "name": "관문",
  "passable": true,
  "base_stat_modifier": 1.2,
  "hp_regen_rate": 0.2,
  "allowed_magic_elements": ["fire", "divine", "support"],
  "move_costs": { "infantry": 1, "cavalry": 1, "archer": 1, "strategist": 1 },
  "affinity_overrides": { "cavalry": 1.0 }
}
```

### 2.3 `skills.json`
```json
{
  "id": "fire_dragon",
  "name": "화룡",
  "element": "fire",
  "target_team": "enemy",
  "mp_cost": 16,
  "min_range": 2,
  "max_range": 3,
  "aoe_shape": "cross",
  "power_ratio": 0.7,
  "accuracy": 80,
  "always_hit": false,
  "weather_block": ["rain", "storm", "snow"],
  "weather_only": []
}
```
- `aoe_shape`: `"single" | "cross" | "square3x3" | "line6" | "global"`

### 2.4 `treasures.json` (규칙 파괴형 보물 훅 시스템)
```json
{
  "id": "red_hare",
  "name": "적토마",
  "slot": "accessory",
  "rarity": "treasure",
  "max_level": 9,
  "base_stats": { "move": 1 },
  "growth_per_level": {},
  "hooks": [
    { "type": "on_move_ignore_zoc" }
  ],
  "sell_fruit": null
}
```
- `slot`: `"weapon" | "armor" | "accessory"`
- `rarity`: `"normal"` (`max_level: 3`, 만렙 판매 시 `sell_fruit` 지급) | `"treasure"` (`max_level: 9`)

#### 표준 전투 이벤트 훅(Hook) 카탈로그 (Phase 2 우선 구현 8종+)

| 훅 타입 (`type`) | 발동 시점 | 동작 설명 | 대표 보물/시너지 예시 |
|---|---|---|---|
| `on_move_ignore_zoc` | 이동 플러드 필 | 적 인접 타일 진입 시 잔여 이동력 0 소진 무시 | 적토마 (돌격 이동) |
| `on_attack_no_counter` | 공격·반격 판정 | 대상의 물리 반격 봉쇄 | 청룡언월도 |
| `on_counter_recounter` | 적 반격 직후 | 공격자 생존 시 75% 피해로 즉시 재반격 | 자웅일대검 (+ 옥새) |
| `on_kill_chain_attack` | 적 격파(HP=0) 시 | 사거리 내 다른 적 1부대에 추가 인도 공격 (턴당 1회) | 방천화극 (+ 적토마) |
| `on_attack_pierce_line` | 공격 실행 시 | 대상 뒤 일렬 1칸의 적까지 동시 관통 공격 | 사모 (+ 적토마) |
| `on_attack_force_crit` | 명중/치명타 판정 | 물리 공격 치명타 확률 100% 고정 | 옥새 |
| `on_attack_bonus_vs_category` | 피해량 계산 | 특정 `category`(예: `cavalry`) 대상 추가 피해(`mult: 1.5`) | 청공검 (+ 간접 사거리) |
| `on_damage_magic_reduce` | 책략 피격 계산 | 책략 피해 경감(`mult: 0.5`) | 백은갑옷 |
| `on_skill_mp_reduce` | 책략 시전 전 | 책략 MP 소모 대폭 절감(`mult: 0.5` 또는 고정 절감) | 백우선 (+ 주작보옥) |
| `on_skill_copy_adjacent` | 책략 목록 조회 | 인접 아군 유닛이 보유한 책략을 임시 복사 사용 | 둔갑천서 |
| `on_ranged_reflect` | 원거리 피격 시 | 화살/원거리 물리 공격 피해 무효 또는 반사 | 거울갑옷 |
| `on_attack_override_pattern` | 사거리 조회 | 병과 기본 사거리 대신 지정 패턴 사용(예: 간접 2칸) | 몰우전 |

### 2.5 `generals.json`
```json
{
  "id": "player_lord",
  "name": "주인공",
  "title": "군주",
  "class_id": "warlord",
  "base_stats": { "str": 88, "int": 84, "ldr": 90, "agi": 85, "lck": 86 },
  "innate_hooks": [],
  "default_equipment": { "weapon": null, "armor": null, "accessory": null },
  "portrait_id": "player_lord"
}
```

### 2.6 `stages/<id>.json`
```json
{
  "id": "ch01_border_skirmish",
  "name": "제1장 변방 황건 잔당 토벌전",
  "grid": { "width": 12, "height": 12, "tiles": [/* 2D terrain id 배열 또는 Tiled JSON 참조 */] },
  "weather_init": "clear",
  "turn_limit": 20,
  "ally_slots": [{ "x": 2, "y": 9, "required_general": "player_lord" }],
  "enemies": [
    { "general_id": "enemy_captain_1", "x": 9, "y": 2, "level_offset": 4, "ai_profile": "defend_point" },
    { "general_id": "enemy_foot_1", "x": 7, "y": 4, "level_offset": -2, "ai_profile": "aggressive" }
  ],
  "victory_cond": { "type": "defeat_all_or_boss", "boss_id": "enemy_captain_1" },
  "defeat_cond": { "type": "leader_defeated_or_turn_limit", "leader_id": "player_lord" },
  "triggers": [
    {
      "id": "duel_lord_enemy_captain",
      "when": { "type": "adjacent", "unit_a": "player_lord", "unit_b": "enemy_captain_1" },
      "actions": [{ "type": "start_dialogue", "script": "ch01_duel_captain" }]
    }
  ]
}
```
