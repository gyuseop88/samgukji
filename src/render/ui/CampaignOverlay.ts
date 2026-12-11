import {
  applyAmbitionChoice,
  buyStatFruit,
  equipTreasure,
  FRUIT_COST,
  getAllOwnedTreasureIds,
  getRouteAlignment,
  getTreasureLevel,
  getTreasureUpgradeCost,
  unequipTreasure,
  upgradeTreasure,
  type CampaignState,
  type DuelResult,
  type DuelTriggerDef,
  type GameData,
  type RSceneChoiceOption,
  type RSceneScript,
  type StatKey,
  type UnitState,
} from '../../core';
import { loadCampaignStage, loadRSceneScript } from '../../core/data/loader';
import {
  listSaveSlots,
  loadCampaignFromSlot,
  loadGlobalCodex,
  recordGlobalCodex,
  saveCampaignToSlot,
} from './Storage';

export interface CampaignOverlayCallbacks {
  onDeployBattle(campaign: CampaignState): void;
  onCampaignLoaded(campaign: CampaignState): void;
  onNewCampaign(ngPlus?: boolean): void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

function ambitionRedPercent(ambition: number): number {
  // ambition: -100 (Wangdo blue) .. 0 (50/50) .. +100 (Paedo red)
  return Math.max(8, Math.min(92, Math.round(50 + ambition * 0.42)));
}

function formatAmbitionLabel(ambition: number): string {
  if (ambition > 10) return `패도 +${ambition}`;
  if (ambition < -10) return `왕도 +${Math.abs(ambition)}`;
  return `중립 (${ambition})`;
}

const SLOT_LABEL: Record<'weapon' | 'armor' | 'accessory', string> = {
  weapon: '무기',
  armor: '갑옷',
  accessory: '보조',
};

export class CampaignOverlay {
  // R-Scene DOM
  private readonly rsceneOverlay = byId<HTMLDivElement>('rscene-overlay');
  private readonly rsceneLocation = byId<HTMLDivElement>('rscene-location');
  private readonly rsceneAmbitionVal = byId<HTMLSpanElement>('rscene-ambition-val');
  private readonly rsceneAmbitionRed = byId<HTMLDivElement>('rscene-ambition-red');
  private readonly rsceneStage = byId<HTMLDivElement>('rscene-stage');
  private readonly rsceneDialogue = byId<HTMLDivElement>('rscene-dialogue');
  private readonly rscenePortrait = byId<HTMLImageElement>('rscene-portrait');
  private readonly rsceneSpeaker = byId<HTMLDivElement>('rscene-speaker');
  private readonly rsceneText = byId<HTMLDivElement>('rscene-text');
  private readonly rsceneChoiceModal = byId<HTMLDivElement>('rscene-choice-modal');
  private readonly rsceneChoicePrompt = byId<HTMLDivElement>('rscene-choice-prompt');
  private readonly rsceneChoiceList = byId<HTMLDivElement>('rscene-choice-list');
  private readonly btnRsceneSkip = byId<HTMLButtonElement>('btn-rscene-skip');
  private readonly btnRsceneLoad = byId<HTMLButtonElement>('btn-rscene-load');

  // Camp Prep DOM
  private readonly prepOverlay = byId<HTMLDivElement>('prep-overlay');
  private readonly prepChapterTitle = byId<HTMLDivElement>('prep-chapter-title');
  private readonly prepSub = byId<HTMLDivElement>('prep-sub');
  private readonly prepAmbitionVal = byId<HTMLSpanElement>('prep-ambition-val');
  private readonly prepAmbitionRed = byId<HTMLDivElement>('prep-ambition-red');
  private readonly prepGold = byId<HTMLDivElement>('prep-gold');
  private readonly prepRosterCount = byId<HTMLSpanElement>('prep-roster-count');
  private readonly prepRosterList = byId<HTMLDivElement>('prep-roster-list');
  private readonly prepSelectedName = byId<HTMLSpanElement>('prep-selected-name');
  private readonly prepEquippedArea = byId<HTMLDivElement>('prep-equipped-area');
  private readonly prepFruitStats = byId<HTMLSpanElement>('prep-fruit-stats');
  private readonly prepFruitBar = byId<HTMLDivElement>('prep-fruit-bar');
  private readonly prepInvCount = byId<HTMLSpanElement>('prep-inv-count');
  private readonly prepInvList = byId<HTMLDivElement>('prep-inv-list');
  private readonly btnPrepRscene = byId<HTMLButtonElement>('btn-prep-rscene');
  private readonly btnPrepCodex = byId<HTMLButtonElement>('btn-prep-codex');
  private readonly btnPrepSave = byId<HTMLButtonElement>('btn-prep-save');
  private readonly btnPrepNew = byId<HTMLButtonElement>('btn-prep-new');
  private readonly btnPrepDeploy = byId<HTMLButtonElement>('btn-prep-deploy');

  // Duel DOM
  private readonly duelOverlay = byId<HTMLDivElement>('duel-overlay');
  private readonly duelTitle = byId<HTMLDivElement>('duel-title');
  private readonly duelVersus = byId<HTMLDivElement>('duel-versus');
  private readonly duelLog = byId<HTMLDivElement>('duel-log');
  private readonly btnDuelClose = byId<HTMLButtonElement>('btn-duel-close');

  // Meta (Save/Load & Codex) DOM
  private readonly metaModal = byId<HTMLDivElement>('meta-modal');
  private readonly metaBody = byId<HTMLDivElement>('meta-modal-body');
  private readonly tabSave = byId<HTMLButtonElement>('tab-save');
  private readonly tabCodex = byId<HTMLButtonElement>('tab-codex');
  private readonly btnCloseMeta = byId<HTMLButtonElement>('btn-close-meta');

  private campaign!: CampaignState;
  private currentScript: RSceneScript | null = null;
  private stepIndex = 0;
  private pendingReply: {
    speakerId: string;
    speakerName: string;
    portraitId: string;
    text: string;
  } | null = null;
  private selectedGeneralId = 'ally_lord';
  private metaTab: 'save' | 'codex' = 'save';

  constructor(
    private readonly data: GameData,
    private readonly cb: CampaignOverlayCallbacks,
  ) {
    this.rsceneDialogue.onclick = () => this.advanceRScene();
    this.btnRsceneSkip.onclick = () => this.showPrep(this.campaign);
    this.btnRsceneLoad.onclick = () => this.openMetaModal('save');

    this.btnPrepRscene.onclick = () => this.showRSceneForCurrentChapter(this.campaign);
    this.btnPrepCodex.onclick = () => this.openMetaModal('codex');
    this.btnPrepSave.onclick = () => this.openMetaModal('save');
    this.btnPrepNew.onclick = () => cb.onNewCampaign();
    this.btnPrepDeploy.onclick = () => {
      this.hideAllCampaignOverlays();
      saveCampaignToSlot('auto', this.campaign);
      recordGlobalCodex(getAllOwnedTreasureIds(this.campaign));
      cb.onDeployBattle(this.campaign);
    };

    this.tabSave.onclick = () => {
      this.metaTab = 'save';
      this.renderMetaModal();
    };
    this.tabCodex.onclick = () => {
      this.metaTab = 'codex';
      this.renderMetaModal();
    };
    this.btnCloseMeta.onclick = () => this.metaModal.classList.remove('visible');
  }

  public isBlockingBattle(): boolean {
    return (
      this.rsceneOverlay.classList.contains('visible') ||
      this.prepOverlay.classList.contains('visible') ||
      this.duelOverlay.classList.contains('visible') ||
      this.metaModal.classList.contains('visible')
    );
  }

  public hideAllCampaignOverlays(): void {
    this.rsceneOverlay.classList.remove('visible');
    this.prepOverlay.classList.remove('visible');
    this.rsceneChoiceModal.classList.remove('visible');
    this.metaModal.classList.remove('visible');
  }

  public showRSceneForCurrentChapter(campaign: CampaignState): void {
    this.campaign = campaign;
    recordGlobalCodex(getAllOwnedTreasureIds(campaign));
    const script = loadRSceneScript(campaign.chapterIndex);
    if (!script) {
      this.showPrep(campaign);
      return;
    }

    this.currentScript = script;
    this.stepIndex = 0;
    this.pendingReply = null;
    this.prepOverlay.classList.remove('visible');
    this.rsceneOverlay.style.backgroundImage = `url('./assets/backgrounds/${script.backgroundKey}.jpg')`;
    this.rsceneLocation.textContent = script.locationName;
    this.rsceneOverlay.classList.add('visible');
    this.renderRSceneStep();
  }

  private renderRSceneStep(): void {
    if (!this.currentScript) return;
    this.rsceneAmbitionVal.textContent = formatAmbitionLabel(this.campaign.ambition);
    this.rsceneAmbitionRed.style.width = `${ambitionRedPercent(this.campaign.ambition)}%`;

    if (this.pendingReply) {
      this.rsceneChoiceModal.classList.remove('visible');
      this.renderActors(this.pendingReply.speakerId);
      this.rscenePortrait.src = `./assets/portraits/${this.pendingReply.portraitId}.png`;
      this.rsceneSpeaker.textContent = this.pendingReply.speakerName;
      this.rsceneText.textContent = this.pendingReply.text;
      return;
    }

    const step = this.currentScript.steps[this.stepIndex];
    if (!step) {
      this.showPrep(this.campaign);
      return;
    }

    if (step.type === 'dialogue') {
      this.rsceneChoiceModal.classList.remove('visible');
      this.renderActors(step.speakerId);
      this.rscenePortrait.src = `./assets/portraits/${step.portraitId}.png`;
      this.rsceneSpeaker.textContent = step.speakerName;
      this.rsceneText.textContent = step.text;
    } else if (step.type === 'choice') {
      this.renderActors('ally_lord');
      this.rsceneChoicePrompt.textContent = step.prompt;
      this.rsceneChoiceList.innerHTML = '';
      for (const opt of step.options) {
        const btn = document.createElement('button');
        btn.className = 'choice-btn';
        btn.textContent = opt.label;
        btn.onclick = () => this.handleRSceneChoice(opt);
        this.rsceneChoiceList.appendChild(btn);
      }
      this.rsceneChoiceModal.classList.add('visible');
    }
  }

  private renderActors(activeSpeakerId: string): void {
    if (!this.currentScript) return;
    this.rsceneStage.innerHTML = '';
    for (const actor of this.currentScript.actors) {
      const wrap = document.createElement('div');
      wrap.className = 'rscene-actor';
      wrap.style.left = `${actor.xPct}%`;
      wrap.style.top = `${actor.yPct}%`;

      if (actor.id === activeSpeakerId) {
        const bubble = document.createElement('div');
        bubble.className = 'speech-bubble';
        bubble.textContent = '...';
        wrap.appendChild(bubble);
      }

      const img = document.createElement('img');
      img.src = `./assets/sprites/${actor.spriteKey}.png`;
      img.alt = actor.name;
      if (actor.flipX) img.classList.add('flip');
      wrap.appendChild(img);

      this.rsceneStage.appendChild(wrap);
    }
  }

  private handleRSceneChoice(opt: RSceneChoiceOption): void {
    applyAmbitionChoice(
      this.campaign,
      opt.ambitionDelta,
      opt.setFlag,
      opt.rewardTreasure,
    );
    this.rsceneChoiceModal.classList.remove('visible');
    this.pendingReply = {
      speakerId: opt.replySpeakerId,
      speakerName: opt.replySpeakerName,
      portraitId: opt.replyPortraitId,
      text: opt.replyText,
    };
    this.stepIndex += 1;
    this.renderRSceneStep();
  }

  private advanceRScene(): void {
    if (this.rsceneChoiceModal.classList.contains('visible')) return;
    if (this.pendingReply) {
      this.pendingReply = null;
      this.renderRSceneStep();
      return;
    }
    this.stepIndex += 1;
    this.renderRSceneStep();
  }

  public showPrep(campaign: CampaignState): void {
    this.campaign = campaign;
    this.rsceneOverlay.classList.remove('visible');
    this.rsceneChoiceModal.classList.remove('visible');
    this.prepOverlay.classList.add('visible');

    const stage = loadCampaignStage(campaign.chapterIndex);
    this.prepChapterTitle.textContent = `⛺ 군막 정비 — ${stage.name}`;
    this.prepSub.textContent =
      `출진 전 보물을 장착·교체하고 저장하세요. (초기 날씨: ${stage.weather_init === 'storm' ? '호우 ⛈️' : '맑음 ☀️'})`;
    this.prepAmbitionVal.textContent = formatAmbitionLabel(campaign.ambition);
    this.prepAmbitionRed.style.width = `${ambitionRedPercent(campaign.ambition)}%`;
    this.prepGold.textContent = `💰 ${campaign.gold} 금`;

    this.renderPrepRosterAndInventory();
  }

  private renderPrepRosterAndInventory(): void {
    const campaign = this.campaign;
    this.prepRosterCount.textContent = `${campaign.roster.length}명 출진`;
    this.prepRosterList.innerHTML = '';

    if (!campaign.roster.some((g) => g.id === this.selectedGeneralId)) {
      this.selectedGeneralId = campaign.roster[0]?.id ?? 'ally_lord';
    }

    for (const g of campaign.roster) {
      const cls = this.data.classes.get(g.classId);
      const row = document.createElement('div');
      row.className = `roster-row${g.id === this.selectedGeneralId ? ' selected' : ''}`;
      const tNames =
        g.treasures.length > 0
          ? g.treasures
              .map((tid) => `<span class="hook-pill">★ ${this.data.treasures.get(tid)?.name ?? tid}</span>`)
              .join('')
          : `<span style="font-size:11px;color:#9e927c;">장착 보물 없음</span>`;

      row.innerHTML = `
        <img src="./assets/portraits/${g.portraitId}.png" alt="${g.name}" />
        <div style="flex:1;">
          <div style="font-weight:800;font-size:14px;">${g.isLeader ? '★ ' : ''}${g.name} <span style="font-size:12px;color:#d8c399;font-weight:400;">Lv.${g.level} ${cls?.name ?? ''}</span></div>
          <div style="margin-top:4px;">${tNames}</div>
        </div>
      `;
      row.onclick = () => {
        this.selectedGeneralId = g.id;
        this.renderPrepRosterAndInventory();
      };
      this.prepRosterList.appendChild(row);
    }

    const sel = campaign.roster.find((g) => g.id === this.selectedGeneralId)!;
    this.prepSelectedName.textContent = `${sel.name}의 장착 보물 · 제련`;
    this.prepEquippedArea.innerHTML = '';

    if (sel.treasures.length === 0) {
      this.prepEquippedArea.innerHTML = `<div style="font-size:12px;color:#a89b82;padding:6px;">장착된 보물이 없습니다. 아래 창고에서 장착하세요.</div>`;
    } else {
      for (const tid of sel.treasures) {
        const def = this.data.treasures.get(tid);
        if (!def) continue;
        const lv = getTreasureLevel(this.campaign, tid);
        const upCost = getTreasureUpgradeCost(lv);
        const canUpgrade = lv < def.max_level && this.campaign.gold >= upCost;
        const item = document.createElement('div');
        item.className = 'inv-item';
        item.style.marginBottom = '6px';
        item.innerHTML = `
          <div>
            <div style="font-size:12.5px;font-weight:700;color:#fde68a;">[${SLOT_LABEL[def.slot]}] ★ ${def.name} <span style="color:#86efac;">Lv.${lv}/${def.max_level}</span></div>
            <div style="font-size:11px;color:#d6c8ad;">${def.description}</div>
          </div>
          <div style="display:flex;gap:5px;flex-shrink:0;">
            <button class="wood-btn primary btn-forge" ${canUpgrade ? '' : 'disabled'}>${lv >= def.max_level ? 'MAX' : `제련(${upCost})`}</button>
            <button class="wood-btn btn-unequip">해제</button>
          </div>
        `;
        item.querySelector<HTMLButtonElement>('.btn-forge')!.onclick = () => {
          if (upgradeTreasure(this.campaign, tid, this.data)) {
            this.prepGold.textContent = `💰 ${this.campaign.gold} 금`;
            this.renderPrepRosterAndInventory();
          }
        };
        item.querySelector<HTMLButtonElement>('.btn-unequip')!.onclick = () => {
          unequipTreasure(this.campaign, sel.id, tid);
          this.renderPrepRosterAndInventory();
        };
        this.prepEquippedArea.appendChild(item);
      }
    }

    // Stat Fruit Shop (+2 permanent stat for 200 gold)
    this.prepFruitStats.textContent = `무${sel.baseStats.str} 지${sel.baseStats.int} 통${sel.baseStats.ldr} 민${sel.baseStats.agi} 운${sel.baseStats.lck}`;
    this.prepFruitBar.innerHTML = '';
    const fruits: { key: StatKey; label: string }[] = [
      { key: 'str', label: '무력열매' },
      { key: 'int', label: '지력열매' },
      { key: 'ldr', label: '통솔열매' },
      { key: 'agi', label: '민첩열매' },
      { key: 'lck', label: '행운열매' },
    ];
    for (const f of fruits) {
      const btn = document.createElement('button');
      btn.className = 'wood-btn emerald';
      btn.style.fontSize = '11px';
      btn.style.padding = '4px 8px';
      btn.disabled = this.campaign.gold < FRUIT_COST || sel.baseStats[f.key] >= 100;
      btn.textContent = `${f.label}+2`;
      btn.onclick = () => {
        if (buyStatFruit(this.campaign, sel.id, f.key)) {
          this.prepGold.textContent = `💰 ${this.campaign.gold} 금`;
          this.renderPrepRosterAndInventory();
        }
      };
      this.prepFruitBar.appendChild(btn);
    }

    // Inventory list
    this.prepInvCount.textContent = `${campaign.inventoryTreasures.length}개`;
    this.prepInvList.innerHTML = '';
    if (campaign.inventoryTreasures.length === 0) {
      this.prepInvList.innerHTML = `<div style="font-size:12px;color:#a89b82;padding:6px;">창고가 비어 있습니다. 장수의 보물을 해제하거나 전투·일기토로 새 보물을 획득하세요!</div>`;
    } else {
      for (const tid of campaign.inventoryTreasures) {
        const def = this.data.treasures.get(tid);
        if (!def) continue;
        const item = document.createElement('div');
        item.className = 'inv-item';
        item.innerHTML = `
          <div>
            <div style="font-size:12.5px;font-weight:700;color:#f5ecda;">[${SLOT_LABEL[def.slot]}] ${def.name}</div>
            <div style="font-size:11px;color:#c9bba0;">${def.description}</div>
          </div>
          <button class="wood-btn emerald">${sel.name} 장착</button>
        `;
        item.querySelector('button')!.onclick = () => {
          equipTreasure(this.campaign, sel.id, tid, this.data);
          this.renderPrepRosterAndInventory();
        };
        this.prepInvList.appendChild(item);
      }
    }
  }

  public showDuel(
    trigger: DuelTriggerDef,
    result: DuelResult,
    unitA: UnitState,
    unitB: UnitState,
    onClose: () => void,
  ): void {
    this.duelTitle.textContent = `⚔️ ${trigger.title}`;
    const winner = result.winnerId === unitA.id ? unitA : unitB;
    const rewardDef = result.rewardTreasureId
      ? this.data.treasures.get(result.rewardTreasureId)
      : undefined;

    this.duelVersus.innerHTML = `
      <div class="duel-fighter">
        <img src="./assets/portraits/${unitA.portraitId}.png" alt="${unitA.name}" />
        <div style="font-size:15px;font-weight:800;color:#93c5fd;">${unitA.name} (무력 ${unitA.baseStats.str})</div>
        <div style="font-size:12px;color:#e2d4bc;margin-top:4px;">"${trigger.preLineA}"</div>
      </div>
      <div style="font-size:34px;font-weight:900;color:#f97316;">VS</div>
      <div class="duel-fighter">
        <img src="./assets/portraits/${unitB.portraitId}.png" alt="${unitB.name}" />
        <div style="font-size:15px;font-weight:800;color:#fca5a5;">${unitB.name} (무력 ${unitB.baseStats.str})</div>
        <div style="font-size:12px;color:#e2d4bc;margin-top:4px;">"${trigger.preLineB}"</div>
      </div>
    `;

    const exchangeHtml = result.exchanges
      .map((ex) => `<div><b>제${ex.round}합</b>: ${ex.note}</div>`)
      .join('');
    const rewardLine = rewardDef
      ? `<div style="margin-top:6px;color:#4ade80;font-weight:700;">★ 일기토 승리 전리품 획득: [${rewardDef.name}] (${rewardDef.description})</div>`
      : '';

    this.duelLog.innerHTML = `
      ${exchangeHtml}
      <div style="margin-top:10px;font-size:15px;font-weight:800;color:#fde047;">★ 일기토 승자: ${winner.name}!</div>
      ${rewardLine}
    `;

    this.duelOverlay.classList.add('visible');
    this.btnDuelClose.onclick = () => {
      this.duelOverlay.classList.remove('visible');
      onClose();
    };
  }

  public openMetaModal(tab: 'save' | 'codex'): void {
    this.metaTab = tab;
    this.metaModal.classList.add('visible');
    this.renderMetaModal();
  }

  private renderMetaModal(): void {
    this.tabSave.classList.toggle('active', this.metaTab === 'save');
    this.tabCodex.classList.toggle('active', this.metaTab === 'codex');

    if (this.metaTab === 'save') {
      const slots = listSaveSlots();
      const slotDefs = [
        { id: 'auto', label: '자동 저장 (출진 시)', writable: false },
        { id: 'slot1', label: '세이브 슬롯 1', writable: true },
        { id: 'slot2', label: '세이브 슬롯 2', writable: true },
        { id: 'slot3', label: '세이브 슬롯 3', writable: true },
      ];

      this.metaBody.innerHTML = '';
      slotDefs.forEach((def, idx) => {
        const info = slots[idx];
        const stageName = info ? loadCampaignStage(info.chapterIndex).name : '비어 있음';
        const row = document.createElement('div');
        row.style.cssText =
          'display:flex;justify-content:space-between;align-items:center;background:rgba(255,250,236,0.7);border:1px solid #a68a5b;border-radius:5px;padding:10px 14px;margin-bottom:8px;';
        row.innerHTML = `
          <div>
            <div style="font-weight:800;font-size:14px;">${def.label}</div>
            <div style="font-size:12px;color:#5c472c;">${
              info
                ? `${stageName} · ${formatAmbitionLabel(info.ambition)} · ${info.gold}금 (${info.savedAt})`
                : '저장된 기록이 없습니다.'
            }</div>
          </div>
          <div style="display:flex;gap:6px;">
            ${def.writable ? `<button class="wood-btn emerald btn-save-slot">저장</button>` : ''}
            <button class="wood-btn primary btn-load-slot" ${info ? '' : 'disabled'}>불러오기</button>
          </div>
        `;

        const saveBtn = row.querySelector<HTMLButtonElement>('.btn-save-slot');
        if (saveBtn) {
          saveBtn.onclick = () => {
            saveCampaignToSlot(def.id, this.campaign);
            this.renderMetaModal();
          };
        }

        const loadBtn = row.querySelector<HTMLButtonElement>('.btn-load-slot');
        if (loadBtn && info) {
          loadBtn.onclick = () => {
            const loaded = loadCampaignFromSlot(def.id);
            if (loaded) {
              this.metaModal.classList.remove('visible');
              this.cb.onCampaignLoaded(loaded);
            }
          };
        }

        this.metaBody.appendChild(row);
      });
    } else {
      const codex = loadGlobalCodex();
      const allTreasures = [...this.data.treasures.values()];
      const routeBadges = [
        codex.clearedRoutes.includes('paedo') ? '🔴 패도 엔딩 달성' : '⚪ 패도 엔딩 미달성',
        codex.clearedRoutes.includes('wangdo') ? '🔵 왕도 엔딩 달성' : '⚪ 왕도 엔딩 미달성',
      ].join('   |   ');

      const cards = allTreasures
        .map((t) => {
          const found = codex.discoveredTreasures.includes(t.id);
          return `
            <div style="background:${found ? 'rgba(255,250,236,0.85)' : 'rgba(60,48,36,0.22)'};border:1px solid ${found ? '#8b6c42' : '#9c8a70'};border-radius:5px;padding:10px;">
              <div style="font-weight:800;font-size:13.5px;color:${found ? '#3d2814' : '#7a6c58'};">
                ${found ? `★ ${t.name} [${SLOT_LABEL[t.slot]}]` : '??? (미발견 보물)'}
              </div>
              <div style="font-size:12px;margin-top:4px;color:${found ? '#4d3a24' : '#857764'};">
                ${found ? t.description : '전투·일기토·분기 선택을 통해 획득할 수 있습니다.'}
              </div>
            </div>
          `;
        })
        .join('');

      const allCollected = codex.discoveredTreasures.length >= allTreasures.length;
      this.metaBody.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;font-weight:700;font-size:13px;">
          <span>발견한 보물: ${codex.discoveredTreasures.length} / ${allTreasures.length} &nbsp;·&nbsp; ${routeBadges}</span>
          ${
            allCollected
              ? `<button id="btn-ng-plus" class="wood-btn primary">🌟 도감 완성 특전: 전 보물 새 회차!</button>`
              : `<span style="font-size:11px;color:#6b4e27;">12종 완성 시 전 보물 스타트 해금</span>`
          }
        </div>
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;">
          ${cards}
        </div>
      `;
      const ngBtn = this.metaBody.querySelector<HTMLButtonElement>('#btn-ng-plus');
      if (ngBtn) {
        ngBtn.onclick = () => {
          this.metaModal.classList.remove('visible');
          this.cb.onNewCampaign(true);
        };
      }
    }
  }

  public getEndingText(campaign: CampaignState): { title: string; body: string } {
    const route = getRouteAlignment(campaign.ambition);
    recordGlobalCodex(getAllOwnedTreasureIds(campaign), route);
    if (route === 'paedo') {
      return {
        title: '🔴 패도(覇道) 엔딩 — 천하의 패왕',
        body:
          `최종 성향: 패도 (${campaign.ambition}) · 보유 자금 ${campaign.gold} 금\n\n` +
          `황야 성채의 깃발을 꺾은 당신은 압도적인 무위와 결단으로 분열된 천하를 하나로 묶었다.\n` +
          `역사는 당신을 난세를 끝낸 불세출의 패왕으로 기록할 것이다.\n\n` +
          `(전역 보물도감에 패도 엔딩 표식이 영구 기록되었습니다!)`,
      };
    }
    return {
      title: '🔵 왕도(王道) 엔딩 — 태평성대의 성군',
      body:
        `최종 성향: 왕도 (${Math.abs(campaign.ambition)}) · 보유 자금 ${campaign.gold} 금\n\n` +
        `전란의 불길을 잠재운 당신의 인덕 아래 수많은 명장과 백성이 구름처럼 모여들었다.\n` +
        `피와 눈물의 난세는 막을 내리고, 새로운 태평성대의 아침이 밝아온다.\n\n` +
        `(전역 보물도감에 왕도 엔딩 표식이 영구 기록되었습니다!)`,
    };
  }
}
