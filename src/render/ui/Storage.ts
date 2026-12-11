import {
  createEmptyCodex,
  deserializeCampaign,
  mergeCodex,
  serializeCampaign,
  type CampaignState,
  type CodexProfile,
} from '../../core';

const SAVE_PREFIX = 'samgukji_save_v1_';
const CODEX_KEY = 'samgukji_codex_v1';

export interface SaveSlotSummary {
  readonly slotId: string;
  readonly label: string;
  readonly savedAt: string;
  readonly chapterIndex: number;
  readonly ambition: number;
  readonly gold: number;
}

interface StoredSaveWrapper {
  savedAt: string;
  payload: string;
}

export function saveCampaignToSlot(slotId: string, campaign: CampaignState): void {
  const wrapper: StoredSaveWrapper = {
    savedAt: new Date().toLocaleString('ko-KR'),
    payload: serializeCampaign(campaign),
  };
  try {
    localStorage.setItem(`${SAVE_PREFIX}${slotId}`, JSON.stringify(wrapper));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function loadCampaignFromSlot(slotId: string): CampaignState | null {
  try {
    const raw = localStorage.getItem(`${SAVE_PREFIX}${slotId}`);
    if (!raw) return null;
    const wrapper = JSON.parse(raw) as Partial<StoredSaveWrapper>;
    if (!wrapper.payload) return null;
    return deserializeCampaign(wrapper.payload);
  } catch {
    return null;
  }
}

export function listSaveSlots(): (SaveSlotSummary | null)[] {
  const slots = [
    { id: 'auto', label: '자동 저장' },
    { id: 'slot1', label: '슬롯 1' },
    { id: 'slot2', label: '슬롯 2' },
    { id: 'slot3', label: '슬롯 3' },
  ];

  return slots.map((s) => {
    try {
      const raw = localStorage.getItem(`${SAVE_PREFIX}${s.id}`);
      if (!raw) return null;
      const wrapper = JSON.parse(raw) as Partial<StoredSaveWrapper>;
      if (!wrapper.payload) return null;
      const camp = deserializeCampaign(wrapper.payload);
      if (!camp) return null;
      return {
        slotId: s.id,
        label: s.label,
        savedAt: wrapper.savedAt ?? '',
        chapterIndex: camp.chapterIndex,
        ambition: camp.ambition,
        gold: camp.gold,
      };
    } catch {
      return null;
    }
  });
}

export function loadGlobalCodex(): CodexProfile {
  try {
    const raw = localStorage.getItem(CODEX_KEY);
    if (!raw) return createEmptyCodex();
    const parsed = JSON.parse(raw) as Partial<CodexProfile>;
    return {
      discoveredTreasures: Array.isArray(parsed.discoveredTreasures)
        ? parsed.discoveredTreasures
        : [],
      clearedRoutes: Array.isArray(parsed.clearedRoutes) ? parsed.clearedRoutes : [],
    };
  } catch {
    return createEmptyCodex();
  }
}

export function recordGlobalCodex(
  treasureIds: readonly string[],
  clearedRoute?: 'paedo' | 'wangdo',
): CodexProfile {
  const next = mergeCodex(loadGlobalCodex(), treasureIds, clearedRoute);
  try {
    localStorage.setItem(CODEX_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
