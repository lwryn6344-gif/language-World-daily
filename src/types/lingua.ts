export type Continent = 'Europe' | 'Asia' | 'Americas' | 'Middle East & Africa' | 'Oceania';

export type TabId = 'learn' | 'challenges' | 'certificates' | 'achievements';

export interface LetterItem {
  id: string;
  char: string;
  phonetic: string;
  soundHint: string;
  exampleWord: string;
  exampleMeaning: string;
}

export interface WordItem {
  id: string;
  word: string;
  phonetic: string;
  meaning: string;
  emoji: string;
  tiles: string[];
}

export interface LanguageData {
  id: string;
  name: string;
  nativeName: string;
  flag: string;
  bcp47: string;
  continent: Continent;
  dir: 'ltr' | 'rtl';
  greeting: string;
  featured?: boolean;
  letters: LetterItem[];
  words: WordItem[];
}

export type LevelTier = 'Explorer' | 'Speaker' | 'Master';

export interface LevelInfo {
  level: 1 | 2 | 3;
  tier: LevelTier;
  currentXp: number;
  nextThreshold: number | null;
  progressPercent: number;
}

export interface LanguageProgress {
  xp: number;
  masteredLetters: string[];
  masteredWords: string[];
  soundMatchesCompleted: number;
  voicePracticesCompleted: number;
  blitzHighScore: number;
  earHighScore: number;
  arenaHighScore: number;
  certificateUnlocked: boolean;
  certificateDate: string | null;
  lastPracticedAt: string | null;
}

export interface DailyQuotaState {
  date: string; // YYYY-MM-DD
  lettersDone: number;
  wordsDone: number;
  miniGamesDone: number;
  chestClaimed: boolean;
  bossDefeatedToday: boolean;
}

export interface AchievementDef {
  id: string;
  title: string;
  titleAr: string;
  description: string;
  icon: string;
  check: (store: UserStore) => boolean;
}

export interface UserStore {
  learnerName: string;
  activeLanguageId: string;
  languages: Record<string, LanguageProgress>;
  daily: DailyQuotaState;
  streak: number;
  lastActiveDate: string | null;
  totalDailyChests: number;
  unlockedAchievements: string[];
  remindersEnabled: boolean;
  hearts: number;
  maxHearts: number;
  coins: number;
  bossWins: number;
}
