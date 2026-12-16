import { ACHIEVEMENTS } from '../data/achievements';
import { LANGUAGES } from '../data/languages';
import {
  DailyQuotaState,
  LanguageData,
  LanguageProgress,
  LevelInfo,
  UserStore,
} from '../types/lingua';

const STORAGE_KEY = 'linguaworld_daily_store_v1';

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayDateKey(): string {
  const now = new Date();
  now.setDate(now.getDate() - 1);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createEmptyLanguageProgress(): LanguageProgress {
  return {
    xp: 0,
    masteredLetters: [],
    masteredWords: [],
    soundMatchesCompleted: 0,
    voicePracticesCompleted: 0,
    blitzHighScore: 0,
    earHighScore: 0,
    arenaHighScore: 0,
    certificateUnlocked: false,
    certificateDate: null,
    lastPracticedAt: null,
  };
}

export function createDefaultDaily(dateKey = getTodayDateKey()): DailyQuotaState {
  return {
    date: dateKey,
    lettersDone: 0,
    wordsDone: 0,
    miniGamesDone: 0,
    chestClaimed: false,
    bossDefeatedToday: false,
  };
}

export function createDefaultStore(): UserStore {
  return {
    learnerName: 'World Explorer',
    activeLanguageId: 'iraqi-arabic',
    languages: {},
    daily: createDefaultDaily(),
    streak: 0,
    lastActiveDate: null,
    totalDailyChests: 0,
    unlockedAchievements: [],
    remindersEnabled: false,
    hearts: 5,
    maxHearts: 5,
    coins: 50,
    bossWins: 0,
  };
}

export function loadStore(): UserStore {
  const fallback = createDefaultStore();
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UserStore>;
    if (!parsed || typeof parsed !== 'object') return fallback;

    const merged: UserStore = {
      learnerName:
        typeof parsed.learnerName === 'string' && parsed.learnerName.trim()
          ? parsed.learnerName
          : 'World Explorer',
      activeLanguageId:
        typeof parsed.activeLanguageId === 'string' &&
        LANGUAGES.some((l) => l.id === parsed.activeLanguageId)
          ? parsed.activeLanguageId
          : 'iraqi-arabic',
      languages: parsed.languages && typeof parsed.languages === 'object' ? parsed.languages : {},
      daily:
        parsed.daily && typeof parsed.daily === 'object' && typeof parsed.daily.date === 'string'
          ? {
              date: parsed.daily.date,
              lettersDone: Number(parsed.daily.lettersDone) || 0,
              wordsDone: Number(parsed.daily.wordsDone) || 0,
              miniGamesDone: Number(parsed.daily.miniGamesDone) || 0,
              chestClaimed: Boolean(parsed.daily.chestClaimed),
              bossDefeatedToday: Boolean(parsed.daily.bossDefeatedToday),
            }
          : createDefaultDaily(),
      streak: Number(parsed.streak) || 0,
      lastActiveDate: typeof parsed.lastActiveDate === 'string' ? parsed.lastActiveDate : null,
      totalDailyChests: Number(parsed.totalDailyChests) || 0,
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
        ? parsed.unlockedAchievements
        : [],
      remindersEnabled: Boolean(parsed.remindersEnabled),
      hearts:
        typeof parsed.hearts === 'number' && !Number.isNaN(parsed.hearts)
          ? Math.max(0, Math.min(5, parsed.hearts))
          : 5,
      maxHearts: 5,
      coins:
        typeof parsed.coins === 'number' && !Number.isNaN(parsed.coins)
          ? Math.max(0, parsed.coins)
          : 50,
      bossWins: Number(parsed.bossWins) || 0,
    };

    return rolloverDailyIfNeeded(merged);
  } catch {
    return fallback;
  }
}

export function saveStore(store: UserStore): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Fail gracefully if storage quota exceeded or private browsing blocks storage
  }
}

export function rolloverDailyIfNeeded(store: UserStore): UserStore {
  const today = getTodayDateKey();
  if (store.daily.date === today) return store;

  const yesterday = getYesterdayDateKey();
  const keepStreak = store.lastActiveDate === yesterday || store.lastActiveDate === today;

  return {
    ...store,
    daily: createDefaultDaily(today),
    streak: keepStreak ? store.streak : 0,
    hearts: store.maxHearts || 5,
  };
}

export function getLanguageProgress(store: UserStore, languageId: string): LanguageProgress {
  const existing = store.languages[languageId];
  if (!existing) return createEmptyLanguageProgress();
  return {
    ...createEmptyLanguageProgress(),
    ...existing,
    masteredLetters: Array.isArray(existing.masteredLetters) ? existing.masteredLetters : [],
    masteredWords: Array.isArray(existing.masteredWords) ? existing.masteredWords : [],
    arenaHighScore: Number(existing.arenaHighScore) || 0,
  };
}

export function getLevelInfo(xp: number): LevelInfo {
  if (xp >= 350) {
    return {
      level: 3,
      tier: 'Master',
      currentXp: xp,
      nextThreshold: null,
      progressPercent: 100,
    };
  }
  if (xp >= 150) {
    return {
      level: 2,
      tier: 'Speaker',
      currentXp: xp,
      nextThreshold: 350,
      progressPercent: Math.min(100, Math.round(((xp - 150) / 200) * 100)),
    };
  }
  return {
    level: 1,
    tier: 'Explorer',
    currentXp: xp,
    nextThreshold: 150,
    progressPercent: Math.min(100, Math.round((xp / 150) * 100)),
  };
}

export function isCertificateQualified(progress: LanguageProgress, lang: LanguageData): boolean {
  const allLettersMastered = progress.masteredLetters.length >= lang.letters.length;
  const allWordsMastered = progress.masteredWords.length >= lang.words.length;
  const masterXp =
    progress.xp >= 350 &&
    progress.masteredLetters.length >= 4 &&
    progress.masteredWords.length >= 4;
  return (allLettersMastered && allWordsMastered) || masterXp;
}

export function evaluateNewAchievements(store: UserStore): {
  updatedStore: UserStore;
  newlyUnlockedIds: string[];
} {
  const newlyUnlockedIds: string[] = [];
  const nextSet = new Set(store.unlockedAchievements);

  for (const ach of ACHIEVEMENTS) {
    if (!nextSet.has(ach.id) && ach.check(store)) {
      nextSet.add(ach.id);
      newlyUnlockedIds.push(ach.id);
    }
  }

  if (newlyUnlockedIds.length === 0) {
    return { updatedStore: store, newlyUnlockedIds: [] };
  }

  return {
    updatedStore: {
      ...store,
      unlockedAchievements: Array.from(nextSet),
    },
    newlyUnlockedIds,
  };
}

export function isDailyQuotaComplete(daily: DailyQuotaState): boolean {
  return daily.lettersDone >= 3 && daily.wordsDone >= 3 && daily.miniGamesDone >= 1;
}

export function getTotalXpAcrossAllLanguages(store: UserStore): number {
  return Object.values(store.languages).reduce((sum, l) => sum + (l.xp || 0), 0);
}

export function getTimeUntilMidnight(): {
  hours: string;
  minutes: string;
  seconds: string;
  formatted: string;
} {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const diffMs = Math.max(0, midnight.getTime() - now.getTime());
  const totalSec = Math.floor(diffMs / 1000);
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return {
    hours: h,
    minutes: m,
    seconds: s,
    formatted: `${h}:${m}:${s}`,
  };
}
