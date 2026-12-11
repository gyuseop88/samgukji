import {
  computeBaseCombatStats,
  computeEffectiveCombatStats,
  getEffectiveSkillMpCost,
  getSkillCastableTiles,
  getTerrainAt,
  getTerrainModifierLabel,
  getUnitAttackPattern,
  getUnitMoveStat,
  getUnitSkills,
  getUnitTreasures,
  isWeatherAllowedForSkill,
  type AttackPreview,
  type BattleState,
  type Coord,
  type MagicElement,
  type SkillPreview,
  type UnitState,
  type WeatherType,
} from '../../core';

export interface HudCallbacks {
  onSelectAttackMode(): void;
  onToggleSkillDrawer(): void;
  onSelectSkill(skillId: string): void;
  onWait(): void;
  onUndo(): void;
  onToggleThreat(): void;
  onCycleSpeed(): void;
  onToggleMute(): void;
  onEndTurn(): void;
  onRestart(): void;
  onReturnToCamp(): void;
  onOutcomeNext(): void;
  onConfirmArmed(): void;
}

const WEATHER_INFO: Record<WeatherType, { icon: string; name: string }> = {
  clear: { icon: '☀️', name: '맑음 (화계·주작 가능)' },
  cloudy: { icon: '⛅', name: '흐림 (화계 가능)' },
  rain: { icon: '🌧️', name: '비 (화계 봉인)' },
  storm: { icon: '⛈️', name: '호우 (화계 봉인 · 수계 +15%)' },
  snow: { icon: '❄️', name: '눈 (화계 봉인)' },
};

const ELEMENT_META: Partial<Record<MagicElement, { label: string; cls: string }>> = {
  fire: { label: '화', cls: 'el-fire' },
  wind: { label: '풍', cls: 'el-wind' },
  water: { label: '수', cls: 'el-water' },
  earth: { label: '지', cls: 'el-earth' },
};

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing HUD DOM element #${id}`);
  return el as T;
}

export class BattleHud {
  private readonly weatherOrb = byId<HTMLDivElement>('weather-orb');
  private readonly stageTitle = byId<HTMLDivElement>('stage-title');
  private readonly roundText = byId<HTMLSpanElement>('round-text');
  private readonly phasePill = byId<HTMLSpanElement>('phase-pill');

  private readonly hudPortrait = byId<HTMLImageElement>('hud-portrait');
  private readonly hudLv = byId<HTMLSpanElement>('hud-lv');
  private readonly hudUnitName = byId<HTMLSpanElement>('hud-unit-name');
  private readonly hudUnitClass = byId<HTMLSpanElement>('hud-unit-class');
  private readonly hudTerrainMod = byId<HTMLSpanElement>('hud-terrain-mod');
  private readonly hudHpFill = byId<HTMLDivElement>('hud-hp-fill');
  private readonly hudHpText = byId<HTMLDivElement>('hud-hp-text');
  private readonly hudMpFill = byId<HTMLDivElement>('hud-mp-fill');
  private readonly hudMpText = byId<HTMLDivElement>('hud-mp-text');
  private readonly hudMoveRange = byId<HTMLSpanElement>('hud-move-range');
  private readonly hudElements = byId<HTMLDivElement>('hud-elements');

  private readonly btnCamp = byId<HTMLButtonElement>('btn-camp');
  private readonly btnInfo = byId<HTMLButtonElement>('btn-info');
  private readonly btnThreat = byId<HTMLButtonElement>('btn-threat');
  private readonly btnSpeed = byId<HTMLButtonElement>('btn-speed');
  private readonly btnMute = byId<HTMLButtonElement>('btn-mute');
  private readonly btnEndTurn = byId<HTMLButtonElement>('btn-end-turn');
  private readonly btnRestart = byId<HTMLButtonElement>('btn-restart');

  private readonly previewCard = byId<HTMLDivElement>('preview-card');
  private readonly previewTitle = byId<HTMLSpanElement>('preview-title');
  private readonly previewBadge = byId<HTMLSpanElement>('preview-badge');
  private readonly previewBody = byId<HTMLDivElement>('preview-body');
  private readonly btnConfirmArmed = byId<HTMLButtonElement>('btn-confirm-armed');

  private readonly treasureOwner = byId<HTMLSpanElement>('treasure-owner');
  private readonly treasureBody = byId<HTMLDivElement>('treasure-body');
  private readonly battleLog = byId<HTMLDivElement>('battle-log');

  private readonly actionBar = byId<HTMLDivElement>('action-bar');
  private readonly actAttack = byId<HTMLButtonElement>('act-attack');
  private readonly actSkill = byId<HTMLButtonElement>('act-skill');
  private readonly actInfo = byId<HTMLButtonElement>('act-info');
  private readonly actWait = byId<HTMLButtonElement>('act-wait');
  private readonly actUndo = byId<HTMLButtonElement>('act-undo');

  private readonly skillDrawer = byId<HTMLDivElement>('skill-drawer');
  private readonly skillDrawerTitle = byId<HTMLSpanElement>('skill-drawer-title');
  private readonly skillGrid = byId<HTMLDivElement>('skill-grid');

  private readonly infoModal = byId<HTMLDivElement>('info-modal');
  private readonly modalTabs = byId<HTMLDivElement>('modal-tabs');
  private readonly modalBody = byId<HTMLDivElement>('modal-body');
  private readonly btnCloseModal = byId<HTMLButtonElement>('btn-close-modal');

  private readonly outcomeOverlay = byId<HTMLDivElement>('outcome-overlay');
  private readonly outcomeTitle = byId<HTMLHeadingElement>('outcome-title');
  private readonly outcomeSub = byId<HTMLParagraphElement>('outcome-sub');
  private readonly btnOutcomeNext = byId<HTMLButtonElement>('btn-outcome-next');
  private readonly btnOutcomeRestart = byId<HTMLButtonElement>('btn-outcome-restart');

  private modalUnitId: string | null = null;
  private lastState: BattleState | null = null;

  constructor(private readonly cb: HudCallbacks) {
    this.btnCamp.onclick = () => cb.onReturnToCamp();
    this.btnInfo.onclick = () => this.openInfoModal();
    this.btnThreat.onclick = () => cb.onToggleThreat();
    this.btnSpeed.onclick = () => cb.onCycleSpeed();
    this.btnMute.onclick = () => cb.onToggleMute();
    this.btnEndTurn.onclick = () => cb.onEndTurn();
    this.btnRestart.onclick = () => cb.onRestart();
    this.btnOutcomeNext.onclick = () => cb.onOutcomeNext();
    this.btnOutcomeRestart.onclick = () => cb.onRestart();
    this.btnCloseModal.onclick = () => this.closeInfoModal();
    this.btnConfirmArmed.onclick = () => cb.onConfirmArmed();

    this.actAttack.onclick = () => cb.onSelectAttackMode();
    this.actSkill.onclick = () => cb.onToggleSkillDrawer();
    this.actInfo.onclick = () => this.openInfoModal();
    this.actWait.onclick = () => cb.onWait();
    this.actUndo.onclick = () => cb.onUndo();
  }

  public isModalOpen(): boolean {
    return this.infoModal.classList.contains('visible');
  }

  public openInfoModal(preferredUnitId?: string): void {
    if (!this.lastState) return;
    if (preferredUnitId) {
      this.modalUnitId = preferredUnitId;
    } else if (!this.modalUnitId) {
      const firstAlive = this.lastState.units.find((u) => u.hp > 0);
      this.modalUnitId = firstAlive?.id ?? null;
    }
    this.infoModal.classList.add('visible');
    this.renderInfoModal(this.lastState);
  }

  public closeInfoModal(): void {
    this.infoModal.classList.remove('visible');
  }

  public hideOutcome(): void {
    this.outcomeOverlay.classList.remove('visible');
  }

  public showCustomOutcome(options: {
    title: string;
    body: string;
    nextButtonLabel: string | null;
    showRestart: boolean;
  }): void {
    this.outcomeTitle.textContent = options.title;
    this.outcomeSub.textContent = options.body;
    if (options.nextButtonLabel) {
      this.btnOutcomeNext.style.display = 'inline-block';
      this.btnOutcomeNext.textContent = options.nextButtonLabel;
    } else {
      this.btnOutcomeNext.style.display = 'none';
    }
    this.btnOutcomeRestart.style.display = options.showRestart ? 'inline-block' : 'none';
    this.outcomeOverlay.classList.add('visible');
  }

  public clearLogs(): void {
    this.battleLog.innerHTML = '';
  }

  public appendLog(text: string, tone: 'normal' | 'emph' | 'magic' | 'heal' = 'normal'): void {
    const row = document.createElement('div');
    row.className = `log-item${tone !== 'normal' ? ` ${tone}` : ''}`;
    row.textContent = text;
    this.battleLog.appendChild(row);
    this.battleLog.scrollTop = this.battleLog.scrollHeight;
  }

  public render(options: {
    state: BattleState;
    selectedUnit: UnitState | null;
    inspectedUnit: UnitState | null;
    hoverTile: Coord | null;
    showThreat: boolean;
    speedMode: 1 | 2 | 0;
    muted: boolean;
    skillDrawerOpen: boolean;
    activeSkillId: string | null;
    attackPreview: AttackPreview | null;
    skillPreview: SkillPreview | null;
    hasAttackTargets: boolean;
    armedConfirmLabel: string | null;
  }): void {
    const { state, selectedUnit, inspectedUnit, hoverTile } = options;
    this.lastState = state;

    const wInfo = WEATHER_INFO[state.weather];
    this.weatherOrb.textContent = wInfo.icon;
    this.weatherOrb.title = wInfo.name;
    this.stageTitle.textContent = `《삼국지》 ${state.stageName}`;
    this.roundText.textContent = `${state.turn} / ${state.turnLimit} 라운드 · ${wInfo.name.split(' ')[0]}`;
    this.phasePill.textContent = state.activeFaction === 'ally' ? '아군 턴' : '적군 턴';
    this.phasePill.className = `phase-pill ${state.activeFaction}`;

    const spotlight =
      inspectedUnit ??
      selectedUnit ??
      state.units.find((u) => u.faction === 'ally' && u.hp > 0) ??
      state.units[0];

    if (spotlight) {
      const cls = state.data.classes.get(spotlight.classId);
      const eff = computeEffectiveCombatStats(state, spotlight);
      const terrain = hoverTile
        ? getTerrainAt(state, hoverTile.x, hoverTile.y)
        : getTerrainAt(state, spotlight.x, spotlight.y);

      this.hudPortrait.src = `./assets/portraits/${spotlight.portraitId}.png`;
      this.hudLv.textContent = `Lv.${spotlight.level}`;
      this.hudUnitName.textContent = spotlight.name;
      this.hudUnitClass.textContent = `${spotlight.faction === 'ally' ? '아군' : '적군'} ${cls?.name ?? ''}`;
      this.hudTerrainMod.textContent = `${terrain?.name ?? '평지'} ${getTerrainModifierLabel(eff.terrainMod)}`;

      const hpPct = Math.max(0, Math.min(100, Math.round((spotlight.hp / spotlight.maxHp) * 100)));
      const mpPct = Math.max(
        0,
        Math.min(100, Math.round((spotlight.mp / Math.max(1, spotlight.maxMp)) * 100)),
      );
      this.hudHpFill.style.width = `${hpPct}%`;
      this.hudHpFill.className = `bar-fill hp${spotlight.faction === 'ally' ? ' ally' : ''}`;
      this.hudHpText.textContent = `HP ${spotlight.hp} / ${spotlight.maxHp}`;
      this.hudMpFill.style.width = `${mpPct}%`;
      this.hudMpText.textContent = `MP ${spotlight.mp} / ${spotlight.maxMp}`;

      const moveVal = getUnitMoveStat(state, spotlight);
      const effPattern = getUnitAttackPattern(state, spotlight);
      const pat =
        effPattern === 'melee_8'
          ? '8방향(대각선)'
          : effPattern === 'ranged_bow'
            ? '간접 2칸'
            : '4방향';
      this.hudMoveRange.textContent = `이동 ${moveVal} · ${pat}`;

      this.hudElements.innerHTML = '';
      if (terrain) {
        for (const el of terrain.allowed_magic_elements) {
          const meta = ELEMENT_META[el];
          if (!meta) continue;
          const b = document.createElement('span');
          b.className = `el-badge ${meta.cls}`;
          b.textContent = meta.label;
          this.hudElements.appendChild(b);
        }
      }
    }

    this.btnThreat.classList.toggle('active', options.showThreat);
    this.btnSpeed.textContent =
      options.speedMode === 0 ? '⚡즉시' : options.speedMode === 2 ? '⚡2x' : '⚡1x';
    this.btnMute.textContent = options.muted ? '🔇' : '🔊';

    const tUnit = inspectedUnit ?? selectedUnit;
    if (tUnit) {
      this.treasureOwner.textContent = tUnit.name;
      const treasures = getUnitTreasures(state, tUnit);
      if (treasures.length === 0) {
        this.treasureBody.innerHTML = `<span style="color:#9e927c;">장착된 보물 없음</span>`;
      } else {
        this.treasureBody.innerHTML = treasures
          .map((t) => {
            const lv = state.treasureLevels[t.id] ?? 1;
            return `<div style="margin-bottom:4px;"><span class="hook-pill">★ ${t.name} Lv.${lv}</span><span style="font-size:11px;color:#dfd2ba;">${t.description}</span></div>`;
          })
          .join('');
      }
    }

    this.renderPreviewCard(state, options);

    if (options.armedConfirmLabel) {
      this.btnConfirmArmed.style.display = 'block';
      this.btnConfirmArmed.textContent = options.armedConfirmLabel;
    } else {
      this.btnConfirmArmed.style.display = 'none';
    }

    const showActionBar =
      state.outcome === 'ongoing' &&
      state.activeFaction === 'ally' &&
      selectedUnit !== null &&
      !selectedUnit.acted;

    this.actionBar.classList.toggle('visible', showActionBar);
    if (showActionBar && selectedUnit) {
      const skills = getUnitSkills(state, selectedUnit);
      this.actAttack.disabled = !options.hasAttackTargets;
      this.actAttack.classList.toggle(
        'selected',
        !options.activeSkillId && !options.skillDrawerOpen && options.hasAttackTargets,
      );
      this.actSkill.disabled = skills.length === 0;
      this.actSkill.classList.toggle(
        'selected',
        options.skillDrawerOpen || options.activeSkillId !== null,
      );
      this.actUndo.querySelector('span:last-child')!.textContent = state.pendingMove
        ? '이동취소'
        : '해제';
      this.actInfo.onclick = () => this.openInfoModal(selectedUnit.id);
    }

    const showDrawer = showActionBar && options.skillDrawerOpen && selectedUnit !== null;
    this.skillDrawer.classList.toggle('visible', showDrawer);
    if (showDrawer && selectedUnit) {
      this.renderSkillDrawer(state, selectedUnit, options.activeSkillId);
    }

    if (this.isModalOpen()) {
      this.renderInfoModal(state);
    }
  }

  private renderPreviewCard(
    state: BattleState,
    options: {
      selectedUnit: UnitState | null;
      hoverTile: Coord | null;
      activeSkillId: string | null;
      attackPreview: AttackPreview | null;
      skillPreview: SkillPreview | null;
    },
  ): void {
    this.previewCard.className = 'scroll-card';

    if (options.skillPreview) {
      const sp = options.skillPreview;
      const skill = state.data.skills.get(sp.skillId);
      this.previewCard.classList.add('magic');
      this.previewTitle.textContent = `책략 예측 · ${skill?.name ?? ''}`;
      this.previewBadge.textContent = `MP -${sp.mpCost}`;

      if (skill?.kind === 'weather') {
        const nextW = state.weather === 'clear' ? '호우 ⛈️' : '맑음 ☀️';
        this.previewBody.textContent = `시전 시 전장 날씨가 [${nextW}] 로 변경됩니다.\n(시전자를 클릭해 즉시 발동)`;
      } else if (sp.targets.length === 0) {
        this.previewBody.textContent = `범위 내 유효 대상이 없습니다.\n(${skill?.description ?? ''})`;
      } else {
        const lines = sp.targets.map((tp) => {
          const t = state.units.find((u) => u.id === tp.targetId);
          if (skill?.kind === 'heal') {
            return `• ${t?.name}: HP +${tp.expectedAmount} 회복 (100%)`;
          }
          if (skill?.kind === 'refresh') {
            return `• ${t?.name}: 행동 종료 해제 → 재행동!`;
          }
          const red = tp.reducedByTreasure ? ' [보물 50% 경감]' : '';
          return `• ${t?.name}: 예상 피해 ${tp.expectedAmount} (명중 ${tp.hitRate}%)${red}`;
        });
        this.previewBody.textContent = lines.join('\n');
      }
      return;
    }

    if (options.attackPreview) {
      const p = options.attackPreview;
      const atk = state.units.find((u) => u.id === p.attackerId);
      const def = state.units.find((u) => u.id === p.defenderId);
      this.previewCard.classList.add('danger');
      this.previewTitle.textContent = `전투 예측 · ${atk?.name} → ${def?.name}`;
      this.previewBadge.textContent = p.canCounter ? '반격 주의' : '무반격!';

      const lines = [
        p.rangedImmune
          ? `★ 거울갑옷 효과: 원거리 공격 완전 무효! (예상 피해 0)`
          : `예상 피해: ${p.expectedDamage}  |  명중 ${p.hitRate}%  |  치명 ${p.critRate}%  |  연타 ${p.doubleRate}%`,
        p.canCounter
          ? `적 반격: 예상 피해 ${p.counterExpectedDamage} (명중 ${p.counterHitRate}%)`
          : `적 반격: 없음 (사거리 외 또는 청룡언월도 봉쇄!)`,
      ];
      if (p.categoryBonusMult > 1.0) {
        lines.push(`★ 청공검 기병 특효 발동 (피해 ×${p.categoryBonusMult})`);
      }
      if (p.canRecounter) {
        lines.push(`★ 자웅일대검 재반격: 예상 피해 ${p.recounterExpectedDamage} (치명 ${p.critRate}%)`);
      }
      if (p.pierceTargetId) {
        const pt = state.units.find((u) => u.id === p.pierceTargetId);
        lines.push(`★ 장팔사모 일렬 관통: 후방 [${pt?.name}] 동시 타격!`);
      }
      lines.push(
        `지형: 아군 ${getTerrainModifierLabel(p.attackerTerrainMod)} vs 적 ${getTerrainModifierLabel(p.defenderTerrainMod)}`,
      );
      this.previewBody.textContent = lines.join('\n');
      return;
    }

    this.previewTitle.textContent = '전술 안내';
    this.previewBadge.textContent = options.activeSkillId ? '책략 조준 중' : '대기';
    if (options.activeSkillId) {
      const sk = state.data.skills.get(options.activeSkillId);
      this.previewBody.textContent =
        `[${sk?.name}] 대상 타일을 클릭해 시전하세요.\n${sk?.description ?? ''}\n(우클릭 / Esc로 취소)`;
    } else if (options.selectedUnit) {
      this.previewBody.textContent =
        `${options.selectedUnit.name} 선택됨.\n파랑 타일로 이동하거나 하단 메뉴에서 [공격]·[책략]·[대기]를 선택하세요.\n(노란 점 = 적 ZOC 정지 타일)`;
    } else if (options.hoverTile) {
      const t = getTerrainAt(state, options.hoverTile.x, options.hoverTile.y);
      const regen = t && t.hp_regen_rate > 0 ? ` · 매 턴 HP ${Math.round(t.hp_regen_rate * 100)}% 회복` : '';
      this.previewBody.textContent =
        `타일 (${options.hoverTile.x}, ${options.hoverTile.y}) — ${t?.name ?? ''}\n` +
        `${t?.passable ? `기본 지형 보정 ${Math.round((t.base_stat_modifier ?? 1) * 100)}%` : '통과 불가 성벽'}${regen}`;
    } else {
      this.previewBody.textContent =
        '아군 부대를 클릭해 이동하거나,\n하단 메뉴에서 [공격]·[책략]을 선택하세요.\n• 적 수장과 인접 시 ⚔️ 일기토 발동!\n• 상단 [⛺ 군막]으로 장비/저장 이동 가능';
    }
  }

  private renderSkillDrawer(
    state: BattleState,
    unit: UnitState,
    activeSkillId: string | null,
  ): void {
    const skills = getUnitSkills(state, unit);
    this.skillDrawerTitle.textContent = `${unit.name}의 책략 (현재 MP ${unit.mp} / ${unit.maxMp})`;
    this.skillGrid.innerHTML = '';

    for (const sk of skills) {
      const mpCost = getEffectiveSkillMpCost(state, unit, sk);
      const weatherOk = isWeatherAllowedForSkill(state.weather, sk);
      const castTiles = getSkillCastableTiles(state, unit, sk);
      const usable = weatherOk && unit.mp >= mpCost && castTiles.length > 0;

      const btn = document.createElement('button');
      btn.className = `skill-btn${activeSkillId === sk.id ? ' active' : ''}`;
      btn.disabled = !usable;

      let reason = '';
      if (!weatherOk) reason = ' [날씨 불가]';
      else if (unit.mp < mpCost) reason = ' [MP 부족]';
      else if (castTiles.length === 0) reason = ' [지형 불가]';

      btn.innerHTML =
        `<div class="skill-top"><span>${sk.name}${reason}</span><span style="color:#7dd3fc;">MP ${mpCost}</span></div>` +
        `<div class="skill-desc">${sk.description}</div>`;
      btn.onclick = () => this.cb.onSelectSkill(sk.id);
      this.skillGrid.appendChild(btn);
    }
  }

  private renderInfoModal(state: BattleState): void {
    this.modalTabs.innerHTML = '';
    const livingUnits = state.units.filter((u) => u.hp > 0);
    if (!livingUnits.some((u) => u.id === this.modalUnitId)) {
      this.modalUnitId = livingUnits[0]?.id ?? null;
    }

    for (const u of livingUnits) {
      const tab = document.createElement('button');
      tab.className = `portrait-tab${u.id === this.modalUnitId ? ' active' : ''}${u.faction === 'enemy' ? ' enemy' : ''}`;
      tab.innerHTML = `<img src="./assets/portraits/${u.portraitId}.png" alt="${u.name}" /><span>${u.name}</span>`;
      tab.onclick = () => {
        this.modalUnitId = u.id;
        this.renderInfoModal(state);
      };
      this.modalTabs.appendChild(tab);
    }

    const u = livingUnits.find((x) => x.id === this.modalUnitId);
    if (!u) {
      this.modalBody.innerHTML = '';
      return;
    }

    const cls = state.data.classes.get(u.classId)!;
    const baseStats = computeBaseCombatStats(u, cls, state);
    const moveVal = getUnitMoveStat(state, u);
    const treasures = getUnitTreasures(state, u);
    const skills = getUnitSkills(state, u);

    const treasureHtml =
      treasures.length > 0
        ? treasures
            .map(
              (t) =>
                `<div style="margin-top:4px;"><span style="background:#5e3f1d;color:#fde68a;padding:1px 6px;border-radius:3px;font-weight:700;font-size:11px;">★ ${t.name}</span> <span style="font-size:12px;">${t.description}</span></div>`,
            )
            .join('')
        : '<div style="font-size:12px;color:#6e5a41;">장착된 보물이 없습니다.</div>';

    const skillNames = skills.length > 0 ? skills.map((s) => s.name).join(', ') : '없음';

    this.modalBody.innerHTML = `
      <div>
        <div style="display:flex;align-items:center;gap:12px;">
          <img src="./assets/portraits/${u.portraitId}.png" style="width:76px;height:76px;border:2px solid #6b4e27;border-radius:5px;object-fit:cover;" />
          <div>
            <div style="font-size:20px;font-weight:800;">${u.name} <span style="font-size:13px;font-weight:600;color:#6b4e27;">Lv.${u.level} ${cls.name}</span></div>
            <div style="font-size:13px;margin-top:4px;">HP <b>${u.hp} / ${u.maxHp}</b> &nbsp;·&nbsp; MP <b>${u.mp} / ${u.maxMp}</b></div>
            <div style="font-size:12px;color:#5c472c;margin-top:2px;">보유 책략: ${skillNames}</div>
          </div>
        </div>
        <div class="stat-grid">
          <div class="stat-chip"><span>공격력 (${cls.stat_grades.atk})</span><span>${baseStats.atk}</span></div>
          <div class="stat-chip"><span>방어력 (${cls.stat_grades.def})</span><span>${baseStats.def}</span></div>
          <div class="stat-chip"><span>정신력 (${cls.stat_grades.spi})</span><span>${baseStats.spi}</span></div>
          <div class="stat-chip"><span>순발력 (${cls.stat_grades.agi})</span><span>${baseStats.agi}</span></div>
          <div class="stat-chip"><span>사기 (${cls.stat_grades.mor})</span><span>${baseStats.mor}</span></div>
          <div class="stat-chip"><span>이동력</span><span>${moveVal}</span></div>
        </div>
        <div style="font-weight:700;font-size:12.5px;margin-top:6px;">장착 보물 · 특수효과</div>
        ${treasureHtml}
        <div class="bio-box"><b>열전</b> — ${u.bio || '난세의 무장.'}</div>
      </div>
      <div class="radar-panel">
        <div style="font-size:13px;font-weight:700;color:#e6c373;margin-bottom:6px;">장수 5대 기본 능력치</div>
        ${this.buildPentagonSvg(u.baseStats)}
      </div>
    `;
  }

  private buildPentagonSvg(stats: {
    str: number;
    int: number;
    ldr: number;
    agi: number;
    lck: number;
  }): string {
    const cx = 155;
    const cy = 148;
    const maxR = 92;
    const axes: { label: string; value: number; angleDeg: number }[] = [
      { label: `무력 ${stats.str}`, value: stats.str, angleDeg: -90 },
      { label: `지력 ${stats.int}`, value: stats.int, angleDeg: -18 },
      { label: `민첩 ${stats.agi}`, value: stats.agi, angleDeg: 54 },
      { label: `통솔 ${stats.ldr}`, value: stats.ldr, angleDeg: 126 },
      { label: `운 ${stats.lck}`, value: stats.lck, angleDeg: 198 },
    ];

    const pt = (ratio: number, deg: number) => {
      const rad = (deg * Math.PI) / 180;
      return `${(cx + Math.cos(rad) * maxR * ratio).toFixed(1)},${(cy + Math.sin(rad) * maxR * ratio).toFixed(1)}`;
    };

    const rings = [0.25, 0.5, 0.75, 1.0]
      .map(
        (r) =>
          `<polygon points="${axes.map((a) => pt(r, a.angleDeg)).join(' ')}" fill="none" stroke="rgba(230,195,115,0.28)" stroke-width="1"/>`,
      )
      .join('');

    const spokes = axes
      .map((a) => {
        const [x, y] = pt(1, a.angleDeg).split(',');
        return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(230,195,115,0.25)" stroke-width="1"/>`;
      })
      .join('');

    const dataPoly = axes
      .map((a) => pt(Math.min(1, Math.max(0.1, a.value / 100)), a.angleDeg))
      .join(' ');

    const labels = axes
      .map((a) => {
        const rad = (a.angleDeg * Math.PI) / 180;
        const lx = cx + Math.cos(rad) * (maxR + 28);
        const ly = cy + Math.sin(rad) * (maxR + 22);
        return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" fill="#f5ecda" font-size="12" font-weight="700" text-anchor="middle" dominant-baseline="middle">${a.label}</text>`;
      })
      .join('');

    return `
      <svg width="310" height="288" viewBox="0 0 310 288">
        ${rings}
        ${spokes}
        <polygon points="${dataPoly}" fill="rgba(220, 38, 38, 0.72)" stroke="#fca5a5" stroke-width="2"/>
        ${labels}
      </svg>
    `;
  }
}
