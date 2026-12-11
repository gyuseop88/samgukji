import Phaser from 'phaser';
import {
  applyBattleVictoryRewards,
  attackWithUnit,
  buildStageWithCampaignRoster,
  castSkillWithUnit,
  checkBattleOutcome,
  computeFactionThreatCoords,
  computeReachableTiles,
  coordKey,
  createBattleState,
  createInitialCampaign,
  createNewGamePlusCampaign,
  createRng,
  endFactionTurn,
  findPendingAdjacentDuel,
  getAllOwnedTreasureIds,
  getAttackableCoords,
  getAttackableTargetsForUnit,
  getSkillCastableTiles,
  getUnitAt,
  getUnitAttackPattern,
  moveUnit,
  previewPhysicalAttack,
  previewSkill,
  reconstructPath,
  resolveDuel,
  stepSingleUtilityUnit,
  undoMove,
  waitUnit,
  type AttackPreview,
  type BattleEvent,
  type BattleState,
  type CampaignState,
  type Coord,
  type GameData,
  type MagicElement,
  type ReachableNode,
  type Rng,
  type SkillPreview,
  type StageDef,
  type UnitState,
} from '../../core';
import { loadCampaignStage, loadDefaultGameData } from '../../core/data/loader';
import { SfxEngine } from '../audio/SfxEngine';
import {
  GRID_OFFSET_X,
  GRID_OFFSET_Y,
  GridRenderer,
  TILE_SIZE,
  tileToWorldCenter,
  worldToTile,
} from '../map/GridRenderer';
import { BattleHud } from '../ui/BattleHud';
import { CampaignOverlay } from '../ui/CampaignOverlay';
import { recordGlobalCodex, saveCampaignToSlot } from '../ui/Storage';

interface UnitVisual {
  container: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse;
  ring: Phaser.GameObjects.Ellipse;
  sprite: Phaser.GameObjects.Image;
  hpBarBg: Phaser.GameObjects.Rectangle;
  hpBarFill: Phaser.GameObjects.Rectangle;
  nameTag: Phaser.GameObjects.Text;
}

const SPRITE_KEYS = ['warlord', 'infantry', 'cavalry', 'archer', 'strategist'] as const;

export type BattleSpeedMode = 1 | 2 | 0; // 1 = 1x, 2 = 2x, 0 = instant

export class BattleScene extends Phaser.Scene {
  private gameData!: GameData;
  private campaign!: CampaignState;
  private currentStage!: StageDef;
  private state!: BattleState;
  private rng!: Rng;
  private gridRenderer!: GridRenderer;
  private hud!: BattleHud;
  private campaignOverlay!: CampaignOverlay;
  private sfx = new SfxEngine();
  private unitVisuals = new Map<string, UnitVisual>();

  private weatherOverlay!: Phaser.GameObjects.Graphics;
  private rainDrops: { x: number; y: number; speed: number; len: number }[] = [];

  private selectedUnitId: string | null = null;
  private reachable = new Map<string, ReachableNode>();
  private attackableCoords: Coord[] = [];
  private skillCastCoords: Coord[] = [];
  private skillDrawerOpen = false;
  private activeSkillId: string | null = null;
  private hoverTile: Coord | null = null;
  private showThreat = false;
  private isBusy = false;
  private speedMode: BattleSpeedMode = 1;
  private armedAction:
    | { kind: 'move'; tile: Coord }
    | { kind: 'attack'; defenderId: string; tile: Coord }
    | { kind: 'skill'; skillId: string; tile: Coord }
    | null = null;
  private triggeredDuelIds = new Set<string>();
  private victoryProcessed = false;

  constructor() {
    super({ key: 'BattleScene' });
  }

  public preload(): void {
    for (const key of SPRITE_KEYS) {
      this.load.image(`sprite_${key}`, `./assets/sprites/${key}.png`);
    }
  }

  public create(): void {
    this.input.mouse?.disableContextMenu();
    this.gameData = loadDefaultGameData();
    this.campaign = createInitialCampaign();
    this.gridRenderer = new GridRenderer(this);
    this.weatherOverlay = this.add.graphics().setDepth(45);

    for (let i = 0; i < 65; i++) {
      this.rainDrops.push({
        x: GRID_OFFSET_X + Math.random() * (12 * TILE_SIZE),
        y: GRID_OFFSET_Y + Math.random() * (12 * TILE_SIZE),
        speed: 4.5 + Math.random() * 3.5,
        len: 10 + Math.random() * 8,
      });
    }

    this.campaignOverlay = new CampaignOverlay(this.gameData, {
      onDeployBattle: (camp) => {
        this.sfx.playClick();
        this.campaign = camp;
        this.startChapterBattle();
      },
      onCampaignLoaded: (loaded) => {
        this.sfx.playClick();
        this.campaign = loaded;
        this.hud.hideOutcome();
        this.campaignOverlay.showPrep(this.campaign);
      },
      onNewCampaign: (ngPlus) => {
        this.sfx.playClick();
        this.campaign = ngPlus
          ? createNewGamePlusCampaign(this.gameData)
          : createInitialCampaign();
        this.hud.hideOutcome();
        this.campaignOverlay.showRSceneForCurrentChapter(this.campaign);
      },
    });

    this.hud = new BattleHud({
      onSelectAttackMode: () => {
        this.sfx.playClick();
        this.skillDrawerOpen = false;
        this.activeSkillId = null;
        this.skillCastCoords = [];
        this.updateAttackableForSelected();
        this.refreshView();
      },
      onToggleSkillDrawer: () => {
        if (this.isBusy || this.state.activeFaction !== 'ally') return;
        this.sfx.playClick();
        this.skillDrawerOpen = !this.skillDrawerOpen;
        if (!this.skillDrawerOpen) {
          this.activeSkillId = null;
          this.skillCastCoords = [];
        }
        this.refreshView();
      },
      onSelectSkill: (skillId) => {
        this.sfx.playClick();
        this.enterSkillTargeting(skillId);
      },
      onWait: () => this.handleWaitAction(),
      onUndo: () => this.handleUndoAction(),
      onToggleThreat: () => {
        this.sfx.playClick();
        this.toggleThreat();
      },
      onCycleSpeed: () => {
        this.sfx.playClick();
        this.speedMode = this.speedMode === 1 ? 2 : this.speedMode === 2 ? 0 : 1;
        this.refreshView();
      },
      onToggleMute: () => {
        this.sfx.toggleMute();
        this.refreshView();
      },
      onEndTurn: () => this.handleEndTurnAction(),
      onRestart: () => {
        this.sfx.playClick();
        this.startChapterBattle();
      },
      onReturnToCamp: () => {
        this.sfx.playClick();
        this.hud.hideOutcome();
        this.campaignOverlay.showPrep(this.campaign);
      },
      onOutcomeNext: () => {
        this.sfx.playClick();
        this.handleOutcomeNext();
      },
      onConfirmArmed: () => {
        this.executeArmedAction();
      },
    });

    this.startChapterBattle();
    this.campaignOverlay.showRSceneForCurrentChapter(this.campaign);
    this.registerInput();

    // Keep Phaser FIT scale crisp when rotating iPhone between portrait & landscape
    const onViewportResize = () => {
      this.time.delayedCall(120, () => {
        this.scale.refresh();
      });
    };
    window.addEventListener('resize', onViewportResize);
    window.addEventListener('orientationchange', onViewportResize);
  }

  public update(): void {
    this.weatherOverlay.clear();
    if (!this.state) return;

    if (this.state.weather === 'rain' || this.state.weather === 'storm') {
      const mapW = this.state.width * TILE_SIZE;
      const mapH = this.state.height * TILE_SIZE;
      this.weatherOverlay.fillStyle(0x0b1f33, this.state.weather === 'storm' ? 0.24 : 0.14);
      this.weatherOverlay.fillRect(GRID_OFFSET_X, GRID_OFFSET_Y, mapW, mapH);

      this.weatherOverlay.lineStyle(1, 0xbae6fd, this.state.weather === 'storm' ? 0.6 : 0.4);
      for (const d of this.rainDrops) {
        d.y += d.speed;
        d.x -= d.speed * 0.3;
        if (d.y > GRID_OFFSET_Y + mapH) d.y = GRID_OFFSET_Y;
        if (d.x < GRID_OFFSET_X) d.x = GRID_OFFSET_X + mapW;
        this.weatherOverlay.beginPath();
        this.weatherOverlay.moveTo(d.x, d.y);
        this.weatherOverlay.lineTo(d.x - d.len * 0.3, d.y + d.len);
        this.weatherOverlay.strokePath();
      }
    }
  }

  private stepDurationMs(): number {
    if (this.speedMode === 0) return 0;
    return this.speedMode === 2 ? 55 : 105;
  }

  private enemyPauseMs(): number {
    if (this.speedMode === 0) return 30;
    return this.speedMode === 2 ? 170 : 340;
  }

  private startChapterBattle(): void {
    const rawStage = loadCampaignStage(this.campaign.chapterIndex);
    this.currentStage = buildStageWithCampaignRoster(rawStage, this.campaign);
    this.state = createBattleState(this.currentStage, this.gameData, {
      applyTrimmedScaling: true,
    });
    this.rng = createRng(20261211 + this.campaign.chapterIndex * 777);
    this.selectedUnitId = null;
    this.reachable.clear();
    this.attackableCoords = [];
    this.skillCastCoords = [];
    this.skillDrawerOpen = false;
    this.activeSkillId = null;
    this.hoverTile = null;
    this.isBusy = false;
    this.triggeredDuelIds.clear();
    this.victoryProcessed = false;

    this.hud.closeInfoModal();
    this.hud.hideOutcome();
    this.hud.clearLogs();
    this.hud.appendLog(`=== ${this.currentStage.name} 개시! ===`, 'emph');
    if (this.currentStage.duels && this.currentStage.duels.length > 0) {
      this.hud.appendLog('힌트: 특정 아군과 적 대장이 인접하면 ⚔️ 일기토가 발동합니다!', 'magic');
    }

    this.gridRenderer.drawTerrain(this.state);
    this.rebuildUnitVisuals();
    this.refreshView();
  }

  private rebuildUnitVisuals(): void {
    for (const v of this.unitVisuals.values()) {
      v.container.destroy();
    }
    this.unitVisuals.clear();

    for (const unit of this.state.units) {
      const center = tileToWorldCenter({ x: unit.x, y: unit.y });
      const spriteKey = this.textures.exists(`sprite_${unit.classId}`)
        ? `sprite_${unit.classId}`
        : 'sprite_infantry';

      const shadow = this.add.ellipse(0, 14, 30, 10, 0x000000, 0.45);
      const ringColor = unit.faction === 'ally' ? 0x3b82f6 : 0xef4444;
      const ring = this.add
        .ellipse(0, 14, 34, 12, ringColor, 0.25)
        .setStrokeStyle(unit.isLeader ? 2 : 1.5, unit.isLeader ? 0xfacc15 : ringColor);

      const sprite = this.add
        .image(0, -3, spriteKey)
        .setDisplaySize(46, 46)
        .setOrigin(0.5, 0.5);

      if (unit.faction === 'enemy') {
        sprite.setFlipX(true);
      }

      this.tweens.add({
        targets: sprite,
        y: -5,
        duration: 650 + Math.floor(Math.random() * 250),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      const hpBarBg = this.add.rectangle(0, 20, 36, 5, 0x111827).setOrigin(0.5);
      const hpBarFill = this.add
        .rectangle(-18, 20, 36, 5, unit.faction === 'ally' ? 0x22c55e : 0xf97316)
        .setOrigin(0, 0.5);

      const nameTag = this.add
        .text(0, -24, unit.isLeader ? `★${unit.name}` : unit.name, {
          fontSize: '10px',
          fontStyle: 'bold',
          color: unit.faction === 'ally' ? '#dbeafe' : '#fecaca',
          stroke: '#110d0a',
          strokeThickness: 3,
        })
        .setOrigin(0.5);

      const container = this.add
        .container(center.x, center.y, [shadow, ring, sprite, hpBarBg, hpBarFill, nameTag])
        .setDepth(20);

      this.unitVisuals.set(unit.id, {
        container,
        shadow,
        ring,
        sprite,
        hpBarBg,
        hpBarFill,
        nameTag,
      });
    }
  }

  private animateUnitAlongPath(
    unitId: string,
    path: readonly Coord[],
    onComplete: () => void,
  ): void {
    const visual = this.unitVisuals.get(unitId);
    const stepMs = this.stepDurationMs();

    if (!visual || path.length <= 1 || stepMs === 0) {
      if (visual && path.length > 0) {
        const end = tileToWorldCenter(path[path.length - 1]);
        visual.container.setPosition(end.x, end.y);
      }
      onComplete();
      return;
    }

    const startPt = tileToWorldCenter(path[0]);
    visual.container.setPosition(startPt.x, startPt.y);

    let stepIdx = 1;
    const nextStep = () => {
      if (stepIdx >= path.length) {
        onComplete();
        return;
      }
      const prev = path[stepIdx - 1];
      const next = path[stepIdx];
      const targetPt = tileToWorldCenter(next);

      if (next.x < prev.x) visual.sprite.setFlipX(true);
      else if (next.x > prev.x) visual.sprite.setFlipX(false);

      this.sfx.playStep();
      this.tweens.add({
        targets: visual.container,
        x: targetPt.x,
        y: targetPt.y,
        duration: stepMs,
        ease: 'Sine.easeInOut',
        onComplete: () => {
          stepIdx++;
          nextStep();
        },
      });
    };

    nextStep();
  }

  private registerInput(): void {
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.hud.isModalOpen() || this.campaignOverlay.isBlockingBattle()) return;
      const tile = worldToTile(pointer.x, pointer.y, this.state.width, this.state.height);
      const changed = tile?.x !== this.hoverTile?.x || tile?.y !== this.hoverTile?.y;
      if (changed) {
        this.hoverTile = tile;
        this.refreshView();
      }
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.hud.isModalOpen() || this.campaignOverlay.isBlockingBattle()) return;
      if (this.isBusy || this.state.outcome !== 'ongoing') return;

      if (pointer.rightButtonDown()) {
        this.handleUndoAction();
        return;
      }

      const rawEvent = pointer.event as { pointerType?: string } | undefined;
      const isTouch = pointer.wasTouch || rawEvent?.pointerType === 'touch';
      if (!isTouch && !pointer.leftButtonDown()) return;
      const tile = worldToTile(pointer.x, pointer.y, this.state.width, this.state.height);
      if (!tile) return;

      this.hoverTile = tile;
      this.handleGridClick(tile, isTouch);
    });

    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.hud.isModalOpen()) {
        this.hud.closeInfoModal();
        return;
      }
      if (this.campaignOverlay.isBlockingBattle()) return;
      this.handleUndoAction();
    });
    this.input.keyboard?.on('keydown-SPACE', () => {
      if (!this.campaignOverlay.isBlockingBattle()) this.handleWaitAction();
    });
    this.input.keyboard?.on('keydown-T', () => {
      if (!this.campaignOverlay.isBlockingBattle()) this.toggleThreat();
    });
    this.input.keyboard?.on('keydown-E', () => {
      if (!this.campaignOverlay.isBlockingBattle()) this.handleEndTurnAction();
    });
    this.input.keyboard?.on('keydown-R', () => {
      if (!this.campaignOverlay.isBlockingBattle()) this.startChapterBattle();
    });
  }

  private enterSkillTargeting(skillId: string): void {
    const unit = this.getSelectedUnit();
    if (!unit || unit.acted) return;
    const skill = this.state.data.skills.get(skillId);
    if (!skill) return;

    this.armedAction = null;
    this.activeSkillId = skillId;
    this.skillDrawerOpen = false;
    this.attackableCoords = [];
    this.skillCastCoords = getSkillCastableTiles(this.state, unit, skill);

    // For global self-cast skills (e.g. 기상변화), auto-arm on the caster so 1 tap confirms!
    if (skill.aoe_shape === 'global') {
      const casterTile = { x: unit.x, y: unit.y };
      this.hoverTile = casterTile;
      this.armedAction = { kind: 'skill', skillId, tile: casterTile };
    }
    this.refreshView();
  }

  private executeArmedAction(): void {
    if (!this.armedAction || this.isBusy || this.state.outcome !== 'ongoing') return;
    const selectedUnit = this.getSelectedUnit();
    if (!selectedUnit || selectedUnit.acted) {
      this.armedAction = null;
      this.refreshView();
      return;
    }

    const armed = this.armedAction;
    this.armedAction = null;

    if (armed.kind === 'move') {
      this.performMove(selectedUnit.id, armed.tile);
    } else if (armed.kind === 'attack') {
      this.performAttack(selectedUnit.id, armed.defenderId);
    } else if (armed.kind === 'skill') {
      this.performSkill(selectedUnit.id, armed.skillId, armed.tile);
    }
  }

  private performMove(unitId: string, tile: Coord): void {
    const events = moveUnit(this.state, unitId, tile);
    const moveEv = events.find((e) => e.type === 'unit_moved');
    this.reachable.clear();
    this.attackableCoords = [];
    this.armedAction = null;
    this.isBusy = true;
    this.refreshView(false);

    const path = moveEv && moveEv.type === 'unit_moved' ? moveEv.path : [tile];
    this.animateUnitAlongPath(unitId, path, () => {
      this.isBusy = false;
      this.processEvents(events);
      this.updateAttackableForSelected();
      this.refreshView();
      this.tryTriggerAdjacentDuel();
    });
  }

  private performSkill(casterId: string, skillId: string, tile: Coord): void {
    const events = castSkillWithUnit(this.state, casterId, skillId, tile, this.rng);
    if (events.length > 0) {
      this.clearSelection();
      this.processEvents(events);
      this.refreshView();
      this.checkPostActionTriggers();
    }
  }

  private handleGridClick(tile: Coord, isTouch: boolean): void {
    if (this.state.activeFaction !== 'ally') return;

    const clickedUnit = getUnitAt(this.state, tile);
    const selectedUnit = this.getSelectedUnit();

    // Case 0: Skill targeting mode
    if (selectedUnit && this.activeSkillId) {
      const isCastable = this.skillCastCoords.some((c) => c.x === tile.x && c.y === tile.y);
      if (isCastable) {
        if (isTouch) {
          const sameArmed =
            this.armedAction?.kind === 'skill' &&
            this.armedAction.skillId === this.activeSkillId &&
            this.armedAction.tile.x === tile.x &&
            this.armedAction.tile.y === tile.y;
          if (sameArmed) {
            this.executeArmedAction();
          } else {
            this.sfx.playClick();
            this.armedAction = { kind: 'skill', skillId: this.activeSkillId, tile };
            this.refreshView();
          }
        } else {
          this.performSkill(selectedUnit.id, this.activeSkillId, tile);
        }
      }
      return;
    }

    // Case 1: Selected unit already moved (pending attack / skill / wait)
    if (selectedUnit && selectedUnit.moved && !selectedUnit.acted) {
      if (clickedUnit && clickedUnit.faction === 'enemy') {
        const targets = getAttackableTargetsForUnit(this.state, selectedUnit.id);
        if (targets.some((t) => t.id === clickedUnit.id)) {
          if (isTouch) {
            const sameArmed =
              this.armedAction?.kind === 'attack' &&
              this.armedAction.defenderId === clickedUnit.id;
            if (sameArmed) {
              this.executeArmedAction();
            } else {
              this.sfx.playClick();
              this.armedAction = { kind: 'attack', defenderId: clickedUnit.id, tile };
              this.refreshView();
            }
          } else {
            this.performAttack(selectedUnit.id, clickedUnit.id);
          }
          return;
        }
      }
      if (clickedUnit && clickedUnit.id === selectedUnit.id) {
        this.handleWaitAction();
      }
      return;
    }

    // Case 2: Selected unit has NOT moved yet
    if (selectedUnit && !selectedUnit.moved && !selectedUnit.acted) {
      if (clickedUnit && clickedUnit.faction === 'enemy') {
        const targets = getAttackableTargetsForUnit(this.state, selectedUnit.id);
        if (targets.some((t) => t.id === clickedUnit.id)) {
          if (isTouch) {
            const sameArmed =
              this.armedAction?.kind === 'attack' &&
              this.armedAction.defenderId === clickedUnit.id;
            if (sameArmed) {
              this.executeArmedAction();
            } else {
              this.sfx.playClick();
              this.armedAction = { kind: 'attack', defenderId: clickedUnit.id, tile };
              this.refreshView();
            }
          } else {
            this.performAttack(selectedUnit.id, clickedUnit.id);
          }
          return;
        }
      }

      if (
        clickedUnit &&
        clickedUnit.faction === 'ally' &&
        !clickedUnit.acted &&
        clickedUnit.id !== selectedUnit.id
      ) {
        this.sfx.playClick();
        this.selectUnit(clickedUnit.id);
        return;
      }

      const node = this.reachable.get(coordKey(tile));
      if (node && node.canStop) {
        if (isTouch) {
          const sameArmed =
            this.armedAction?.kind === 'move' &&
            this.armedAction.tile.x === tile.x &&
            this.armedAction.tile.y === tile.y;
          if (sameArmed) {
            this.executeArmedAction();
          } else {
            this.sfx.playClick();
            this.armedAction = { kind: 'move', tile };
            this.refreshView();
          }
        } else {
          this.performMove(selectedUnit.id, tile);
        }
        return;
      }

      this.clearSelection();
      this.refreshView();
      return;
    }

    // Case 3: Select unacted ally (or inspect any unit on touch)
    if (clickedUnit && clickedUnit.faction === 'ally' && !clickedUnit.acted) {
      this.sfx.playClick();
      this.selectUnit(clickedUnit.id);
    } else if (isTouch) {
      this.refreshView();
    }
  }

  private tryTriggerAdjacentDuel(): boolean {
    if (this.state.outcome !== 'ongoing') return false;
    const triggers = this.currentStage.duels ?? [];
    const pending = findPendingAdjacentDuel(this.state, triggers, this.triggeredDuelIds);
    if (!pending) return false;

    const unitA = this.findUnit(pending.unitA);
    const unitB = this.findUnit(pending.unitB);
    if (!unitA || !unitB) return false;

    this.triggeredDuelIds.add(pending.id);
    const result = resolveDuel(this.state, pending, this.rng);
    if (!result) return false;

    this.sfx.playDuelClang();
    this.state.pendingMove = null;
    if (result.rewardTreasureId) {
      if (!getAllOwnedTreasureIds(this.campaign).includes(result.rewardTreasureId)) {
        this.campaign.inventoryTreasures.push(result.rewardTreasureId);
      }
      recordGlobalCodex([result.rewardTreasureId]);
    }

    this.hud.appendLog(
      `⚔️ ${pending.title} 발동! 승자: ${this.findUnit(result.winnerId)?.name}`,
      'emph',
    );

    const newOutcome = checkBattleOutcome(this.state);
    if (newOutcome !== 'ongoing') {
      this.state.outcome = newOutcome;
    }

    this.campaignOverlay.showDuel(pending, result, unitA, unitB, () => {
      this.refreshView();
      if (this.state.outcome !== 'ongoing') {
        this.handleBattleEnded();
      }
    });
    return true;
  }

  private checkPostActionTriggers(): void {
    if (this.state.outcome !== 'ongoing') {
      this.handleBattleEnded();
      return;
    }
    if (this.tryTriggerAdjacentDuel()) return;
    this.maybeTriggerEnemyTurn();
  }

  private handleBattleEnded(): void {
    if (this.victoryProcessed) return;
    this.victoryProcessed = true;

    if (this.state.outcome === 'victory') {
      this.sfx.playVictoryDrum();
      const reward = applyBattleVictoryRewards(
        this.campaign,
        this.currentStage.id,
        this.state,
        this.currentStage.reward_treasure,
      );
      saveCampaignToSlot('auto', this.campaign);
      recordGlobalCodex(getAllOwnedTreasureIds(this.campaign));

      if (reward.campaignCompleted) {
        const ending = this.campaignOverlay.getEndingText(this.campaign);
        this.hud.showCustomOutcome({
          title: ending.title,
          body: ending.body,
          nextButtonLabel: '🔄 새 회차 시작',
          showRestart: false,
        });
      } else {
        const rewardTreasureName = reward.rewardTreasureId
          ? this.gameData.treasures.get(reward.rewardTreasureId)?.name
          : null;
        this.hud.showCustomOutcome({
          title: '전투 승리!',
          body:
            `제${this.state.turn}라운드 만에 [${this.currentStage.name}] 승리!\n` +
            `• 생존 아군 ${reward.leveledUpIds.length}명 레벨 +1 상승\n` +
            `• 군자금 +${reward.goldEarned} 금 획득` +
            (rewardTreasureName ? `\n• 전리품 보물 [${rewardTreasureName}] 획득!` : ''),
          nextButtonLabel: '다음 장 R씬으로 ▶',
          showRestart: true,
        });
      }
    } else if (this.state.outcome === 'defeat') {
      this.hud.showCustomOutcome({
        title: '전투 패배...',
        body: '아군 군주가 퇴각하거나 제한 라운드를 초과했습니다.\n군막에서 보물 제련·열매 육성 후 다시 도전하세요.',
        nextButtonLabel: '⛺ 군막으로 복귀',
        showRestart: true,
      });
    }
  }

  private handleOutcomeNext(): void {
    this.hud.hideOutcome();
    if (this.state.outcome === 'victory') {
      if (this.campaign.finished) {
        this.campaign = createInitialCampaign();
      }
      this.campaignOverlay.showRSceneForCurrentChapter(this.campaign);
    } else {
      this.campaignOverlay.showPrep(this.campaign);
    }
  }

  private selectUnit(unitId: string): void {
    this.selectedUnitId = unitId;
    this.armedAction = null;
    this.skillDrawerOpen = false;
    this.activeSkillId = null;
    this.skillCastCoords = [];
    this.reachable = computeReachableTiles(this.state, unitId);
    this.updateAttackableForSelected();
    this.refreshView();
  }

  private clearSelection(): void {
    this.selectedUnitId = null;
    this.armedAction = null;
    this.skillDrawerOpen = false;
    this.activeSkillId = null;
    this.reachable.clear();
    this.attackableCoords = [];
    this.skillCastCoords = [];
  }

  private updateAttackableForSelected(): void {
    const u = this.getSelectedUnit();
    if (!u || u.hp <= 0 || u.acted) {
      this.attackableCoords = [];
      return;
    }
    const pattern = getUnitAttackPattern(this.state, u);
    this.attackableCoords = getAttackableCoords(
      { x: u.x, y: u.y },
      pattern,
      this.state.width,
      this.state.height,
    );
  }

  private performAttack(attackerId: string, defenderId: string): void {
    const events = attackWithUnit(this.state, attackerId, defenderId, this.rng);
    this.clearSelection();
    this.processEvents(events);
    this.refreshView();
    this.checkPostActionTriggers();
  }

  private handleWaitAction(): void {
    if (this.isBusy || this.state.activeFaction !== 'ally') return;
    const u = this.getSelectedUnit();
    if (!u || u.acted) return;

    this.sfx.playClick();
    const events = waitUnit(this.state, u.id);
    this.clearSelection();
    this.processEvents(events);
    this.refreshView();
    this.checkPostActionTriggers();
  }

  private handleUndoAction(): void {
    if (this.isBusy || this.state.activeFaction !== 'ally') return;
    this.sfx.playClick();

    if (this.activeSkillId || this.skillDrawerOpen) {
      this.activeSkillId = null;
      this.skillDrawerOpen = false;
      this.skillCastCoords = [];
      this.updateAttackableForSelected();
      this.refreshView();
      return;
    }

    if (this.state.pendingMove) {
      const unitId = this.state.pendingMove.unitId;
      const events = undoMove(this.state);
      this.processEvents(events);
      this.selectUnit(unitId);
      return;
    }

    this.clearSelection();
    this.refreshView();
  }

  private handleEndTurnAction(): void {
    if (this.isBusy || this.state.activeFaction !== 'ally' || this.state.outcome !== 'ongoing') {
      return;
    }
    this.sfx.playClick();
    if (this.state.pendingMove) {
      undoMove(this.state);
    }
    this.clearSelection();
    const events = endFactionTurn(this.state);
    this.processEvents(events);
    this.refreshView();
    this.checkPostActionTriggers();
  }

  private toggleThreat(): void {
    this.showThreat = !this.showThreat;
    this.refreshView();
  }

  /**
   * Sequential unit-by-unit enemy turn playback with walking tweens!
   */
  private maybeTriggerEnemyTurn(): void {
    if (this.state.outcome !== 'ongoing' || this.state.activeFaction !== 'enemy') {
      return;
    }

    this.isBusy = true;
    this.refreshView();

    const runNextEnemyUnit = () => {
      if (this.state.outcome !== 'ongoing') {
        this.isBusy = false;
        this.refreshView();
        this.handleBattleEnded();
        return;
      }

      if (this.state.activeFaction !== 'enemy') {
        this.isBusy = false;
        this.refreshView();
        this.tryTriggerAdjacentDuel();
        return;
      }

      const step = stepSingleUtilityUnit(this.state, this.rng);
      if (!step) {
        this.isBusy = false;
        this.refreshView();
        return;
      }

      const moveEv = step.events.find((e) => e.type === 'unit_moved');
      const otherEvents = step.events.filter((e) => e.type !== 'unit_moved');

      const finishEnemyAction = () => {
        if (moveEv) this.processEvents([moveEv]);
        this.processEvents(otherEvents);
        this.refreshView();

        if (this.state.outcome !== 'ongoing') {
          this.isBusy = false;
          this.handleBattleEnded();
          return;
        }

        // Check if enemy movement triggered a duel mid-enemy-turn
        if (this.tryTriggerAdjacentDuel()) {
          this.isBusy = false;
          return;
        }

        this.time.delayedCall(this.enemyPauseMs(), runNextEnemyUnit);
      };

      if (moveEv && moveEv.type === 'unit_moved' && moveEv.path.length > 1) {
        this.animateUnitAlongPath(step.unitId, moveEv.path, finishEnemyAction);
      } else {
        finishEnemyAction();
      }
    };

    this.time.delayedCall(this.enemyPauseMs(), runNextEnemyUnit);
  }

  private processEvents(events: readonly BattleEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'unit_moved': {
          const u = this.findUnit(ev.unitId);
          if (u && ev.path.length > 1) {
            this.hud.appendLog(`${u.name} 이동 → (${u.x}, ${u.y})`);
          }
          break;
        }
        case 'move_undone': {
          const u = this.findUnit(ev.unitId);
          if (u) this.hud.appendLog(`${u.name} 이동 취소`);
          break;
        }
        case 'attack_strike': {
          const atk = this.findUnit(ev.attackerId);
          const def = this.findUnit(ev.defenderId);
          const tag = ev.isRecounter
            ? '[재반격] '
            : ev.isChain
              ? '[연쇄격파] '
              : ev.isPierce
                ? '[관통] '
                : ev.isCounter
                  ? '[반격] '
                  : ev.isDouble
                    ? '[연타] '
                    : '';

          if (atk && def) {
            this.playAttackLunge(atk.id, { x: def.x, y: def.y });
          }

          if (ev.hit) {
            this.sfx.playSlash(ev.crit);
            const critText = ev.crit ? ' 치명타!' : '';
            this.hud.appendLog(
              `${tag}${atk?.name} → ${def?.name}: -${ev.damage}${critText}`,
              ev.crit || ev.isRecounter || ev.isChain || ev.isPierce ? 'emph' : 'normal',
            );
            if (def) {
              this.spawnFloatingText(
                { x: def.x, y: def.y },
                ev.crit ? `치명 -${ev.damage}` : `-${ev.damage}`,
                ev.crit ? '#fde047' : '#f87171',
              );
              this.flashUnit(def.id, 0xff5555);
              if (ev.crit) this.cameras.main.shake(140, 0.004);
            }
          } else {
            this.hud.appendLog(`${tag}${atk?.name} → ${def?.name}: 회피/무효!`);
            if (def) {
              this.spawnFloatingText({ x: def.x, y: def.y }, '무효/회피!', '#e2e8f0');
            }
          }
          break;
        }
        case 'skill_cast': {
          const caster = this.findUnit(ev.casterId);
          const skill = this.state.data.skills.get(ev.skillId);
          this.sfx.playMagic(ev.element);
          this.hud.appendLog(
            `✦ ${caster?.name} 책략 [${skill?.name}] 시전! (MP -${ev.mpSpent})`,
            'magic',
          );
          this.playMagicEffect(ev.element, ev.affectedCoords);
          break;
        }
        case 'skill_hit': {
          const def = this.findUnit(ev.targetId);
          const skill = this.state.data.skills.get(ev.skillId);
          if (ev.hit) {
            this.hud.appendLog(`  ↳ ${def?.name}에게 [${skill?.name}] 피해 -${ev.damage}`, 'magic');
            if (def) {
              this.spawnFloatingText({ x: def.x, y: def.y }, `-${ev.damage}`, '#fb923c');
              this.flashUnit(def.id, 0xffa94d);
            }
          } else if (def) {
            this.hud.appendLog(`  ↳ ${def.name} 책략 저항!`);
            this.spawnFloatingText({ x: def.x, y: def.y }, '저항!', '#cbd5e1');
          }
          break;
        }
        case 'unit_healed': {
          const t = this.findUnit(ev.targetId);
          if (t) {
            this.hud.appendLog(`  ↳ ${t.name} HP +${ev.amount} 회복`, 'heal');
            this.spawnFloatingText({ x: t.x, y: t.y }, `+${ev.amount}`, '#4ade80');
          }
          break;
        }
        case 'unit_refreshed': {
          const t = this.findUnit(ev.targetId);
          if (t) {
            this.hud.appendLog(`  ↳ ★ ${t.name} 회귀! 재행동 가능!`, 'emph');
            this.spawnFloatingText({ x: t.x, y: t.y }, '재행동!', '#fde047');
          }
          break;
        }
        case 'weather_changed': {
          const wLabel = ev.weather === 'clear' ? '맑음 ☀️' : '호우 ⛈️';
          this.hud.appendLog(`★ 전장 날씨가 [${wLabel}] 로 바뀌었습니다!`, 'emph');
          break;
        }
        case 'unit_defeated': {
          const u = this.findUnit(ev.unitId);
          if (u) this.hud.appendLog(`★ ${u.name} 퇴각!`, 'emph');
          break;
        }
        case 'terrain_regen': {
          const u = this.findUnit(ev.unitId);
          if (u) {
            this.hud.appendLog(`${u.name} 거점 회복 +${ev.amount}`, 'heal');
            this.spawnFloatingText({ x: u.x, y: u.y }, `+${ev.amount}`, '#4ade80');
          }
          break;
        }
        case 'turn_changed': {
          const label = ev.activeFaction === 'ally' ? '아군 턴' : '적군 턴';
          this.hud.appendLog(`── 제${ev.turn}라운드 (${label}) ──`);
          break;
        }
        case 'battle_ended': {
          this.hud.appendLog(
            ev.outcome === 'victory' ? '=== 전투 승리! ===' : '=== 전투 패배 ===',
            'emph',
          );
          break;
        }
        case 'unit_waited':
          break;
      }
    }
  }

  private playAttackLunge(unitId: string, towardTile: Coord): void {
    const visual = this.unitVisuals.get(unitId);
    if (!visual) return;
    const targetPos = tileToWorldCenter(towardTile);
    const dx = Math.sign(targetPos.x - visual.container.x) * 10;
    const dy = Math.sign(targetPos.y - visual.container.y) * 10;
    if (dx < 0) visual.sprite.setFlipX(true);
    else if (dx > 0) visual.sprite.setFlipX(false);

    this.tweens.add({
      targets: visual.sprite,
      x: dx,
      y: -3 + dy,
      duration: 90,
      yoyo: true,
      ease: 'Quad.easeOut',
    });
  }

  private flashUnit(unitId: string, tint: number): void {
    const visual = this.unitVisuals.get(unitId);
    if (!visual) return;
    visual.sprite.setTint(tint);
    this.time.delayedCall(180, () => {
      if (visual.sprite.active) visual.sprite.clearTint();
    });
  }

  private playMagicEffect(element: MagicElement, coords: readonly Coord[]): void {
    const colorMap: Record<MagicElement, { core: number; outer: number }> = {
      fire: { core: 0xfef08a, outer: 0xf97316 },
      divine: { core: 0xffffff, outer: 0xef4444 },
      water: { core: 0xe0f2fe, outer: 0x0ea5e9 },
      wind: { core: 0xdcfce7, outer: 0x22c55e },
      earth: { core: 0xfef3c7, outer: 0xb45309 },
      support: { core: 0xfef9c3, outer: 0x4ade80 },
    };
    const palette = colorMap[element];

    if (element === 'fire' || element === 'divine' || element === 'earth') {
      this.cameras.main.shake(220, element === 'divine' ? 0.008 : 0.004);
    }

    for (const c of coords) {
      const center = tileToWorldCenter(c);
      const outer = this.add.circle(center.x, center.y, 10, palette.outer, 0.85).setDepth(40);
      const inner = this.add.circle(center.x, center.y, 5, palette.core, 0.95).setDepth(41);

      this.tweens.add({
        targets: [outer, inner],
        scaleX: 2.3,
        scaleY: element === 'fire' || element === 'divine' ? 2.8 : 2.3,
        y: center.y - (element === 'fire' || element === 'divine' ? 14 : 4),
        alpha: 0,
        duration: 520,
        ease: 'Cubic.easeOut',
        onComplete: () => {
          outer.destroy();
          inner.destroy();
        },
      });
    }
  }

  private spawnFloatingText(tile: Coord, text: string, color: string): void {
    const pos = tileToWorldCenter(tile);
    const ft = this.add
      .text(pos.x, pos.y - 16, text, {
        fontSize: '14px',
        fontStyle: 'bold',
        color,
        stroke: '#120d0a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(50);

    this.tweens.add({
      targets: ft,
      y: pos.y - 46,
      alpha: 0,
      duration: 900,
      ease: 'Cubic.easeOut',
      onComplete: () => ft.destroy(),
    });
  }

  private refreshView(syncPositions = true): void {
    const selectedUnit = this.getSelectedUnit();
    const hoveredUnit = this.hoverTile ? getUnitAt(this.state, this.hoverTile) : undefined;

    for (const unit of this.state.units) {
      const visual = this.unitVisuals.get(unit.id);
      if (!visual) continue;

      if (unit.hp <= 0) {
        visual.container.setVisible(false);
        continue;
      }

      visual.container.setVisible(true);
      if (syncPositions) {
        const center = tileToWorldCenter({ x: unit.x, y: unit.y });
        visual.container.setPosition(center.x, center.y);
      }
      visual.container.setAlpha(unit.acted ? 0.5 : 1.0);

      const ratio = Math.max(0, unit.hp / unit.maxHp);
      visual.hpBarFill.width = Math.round(36 * ratio);
    }

    let attackPreview: AttackPreview | null = null;
    let skillPreview: SkillPreview | null = null;
    let skillAoeCoords: Coord[] = [];

    if (selectedUnit && this.activeSkillId && this.hoverTile) {
      const isCastable = this.skillCastCoords.some(
        (c) => c.x === this.hoverTile!.x && c.y === this.hoverTile!.y,
      );
      if (isCastable) {
        skillPreview = previewSkill(
          this.state,
          selectedUnit.id,
          this.activeSkillId,
          this.hoverTile,
        );
        if (skillPreview) {
          skillAoeCoords = [...skillPreview.affectedCoords];
        }
      }
    } else if (
      selectedUnit &&
      selectedUnit.faction === 'ally' &&
      !selectedUnit.acted &&
      hoveredUnit &&
      hoveredUnit.faction === 'enemy'
    ) {
      attackPreview = previewPhysicalAttack(this.state, selectedUnit.id, hoveredUnit.id);
    }

    const threatCoords = this.showThreat
      ? computeFactionThreatCoords(this.state, 'enemy')
      : new Set<string>();

    this.gridRenderer.drawOverlays({
      reachable: this.activeSkillId ? new Map() : this.reachable,
      attackableCoords: this.activeSkillId ? [] : this.attackableCoords,
      skillCastCoords: this.skillCastCoords,
      skillAoeCoords,
      threatCoords,
      showThreat: this.showThreat,
      selectedTile: selectedUnit ? { x: selectedUnit.x, y: selectedUnit.y } : null,
      hoverTile: this.hoverTile,
    });

    if (
      selectedUnit &&
      !selectedUnit.moved &&
      !this.activeSkillId &&
      this.hoverTile &&
      this.reachable.get(coordKey(this.hoverTile))?.canStop
    ) {
      const path = reconstructPath(this.reachable, this.hoverTile);
      this.gridRenderer.drawPathPreview(path);
    } else {
      this.gridRenderer.drawPathPreview([]);
    }

    const hasAttackTargets =
      selectedUnit !== null &&
      getAttackableTargetsForUnit(this.state, selectedUnit.id).length > 0;

    let armedConfirmLabel: string | null = null;
    if (this.armedAction?.kind === 'move') {
      armedConfirmLabel = `👣 (${this.armedAction.tile.x}, ${this.armedAction.tile.y}) 이동 확정 (또는 재탭)`;
    } else if (this.armedAction?.kind === 'attack') {
      const target = this.findUnit(this.armedAction.defenderId);
      armedConfirmLabel = `⚔️ [${target?.name ?? '적'}] 공격 확정 (또는 재탭)`;
    } else if (this.armedAction?.kind === 'skill') {
      const sk = this.gameData.skills.get(this.armedAction.skillId);
      armedConfirmLabel = `✦ [${sk?.name ?? '책략'}] 시전 확정 (또는 재탭)`;
    }

    this.hud.render({
      state: this.state,
      selectedUnit,
      inspectedUnit: hoveredUnit ?? selectedUnit,
      hoverTile: this.hoverTile,
      showThreat: this.showThreat,
      speedMode: this.speedMode,
      muted: this.sfx.isMuted(),
      skillDrawerOpen: this.skillDrawerOpen,
      activeSkillId: this.activeSkillId,
      attackPreview,
      skillPreview,
      hasAttackTargets,
      armedConfirmLabel,
    });
  }

  private getSelectedUnit(): UnitState | null {
    if (!this.selectedUnitId) return null;
    const u = this.findUnit(this.selectedUnitId);
    return u && u.hp > 0 ? u : null;
  }

  private findUnit(id: string): UnitState | undefined {
    return this.state.units.find((u) => u.id === id);
  }
}
