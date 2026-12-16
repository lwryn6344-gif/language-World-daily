import { AchievementDef } from '../types/lingua';

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_step',
    title: 'First Phoneme',
    titleAr: 'الخطوة الأولى',
    description: 'Master your very first letter in any language.',
    icon: '🔤',
    check: (store) =>
      Object.values(store.languages).some((l) => l.masteredLetters.length >= 1),
  },
  {
    id: 'word_smith',
    title: 'Word Architect',
    titleAr: 'باني الكلمات',
    description: 'Build and master your first 3 everyday words.',
    icon: '🧱',
    check: (store) => {
      const totalWords = Object.values(store.languages).reduce(
        (sum, l) => sum + l.masteredWords.length,
        0
      );
      return totalWords >= 3;
    },
  },
  {
    id: 'polyglot_spark',
    title: 'Polyglot Explorer',
    titleAr: 'مستكشف اللغات',
    description: 'Earn XP in at least 3 different world languages.',
    icon: '🌍',
    check: (store) =>
      Object.values(store.languages).filter((l) => l.xp > 0).length >= 3,
  },
  {
    id: 'world_wanderer',
    title: 'Five-Flag Traveler',
    titleAr: 'رحّال القارات',
    description: 'Practice 5 or more languages independently.',
    icon: '🧭',
    check: (store) =>
      Object.values(store.languages).filter((l) => l.xp >= 20).length >= 5,
  },
  {
    id: 'daily_chest',
    title: 'Chest Opener',
    titleAr: 'فاتح الكنز اليومي',
    description: 'Complete Today’s Daily Quota and unlock the Treasure Chest.',
    icon: '🏆',
    check: (store) => store.totalDailyChests >= 1,
  },
  {
    id: 'voice_pioneer',
    title: 'Voice Pioneer',
    titleAr: 'رائد النطق',
    description: 'Complete 3 voice speaking practices across any languages.',
    icon: '🎙️',
    check: (store) => {
      const totalVoice = Object.values(store.languages).reduce(
        (sum, l) => sum + l.voicePracticesCompleted,
        0
      );
      return totalVoice >= 3;
    },
  },
  {
    id: 'sharp_ear',
    title: 'Golden Ear',
    titleAr: 'الأذن الذهبية',
    description: 'Score 4 or higher in the Audio Ear Challenge.',
    icon: '🎧',
    check: (store) =>
      Object.values(store.languages).some((l) => l.earHighScore >= 4),
  },
  {
    id: 'blitz_sprinter',
    title: 'Blitz Sprinter',
    titleAr: 'عدّاء السرعة',
    description: 'Score 120+ points in a single 60-Second Blitz round.',
    icon: '⚡',
    check: (store) =>
      Object.values(store.languages).some((l) => l.blitzHighScore >= 120),
  },
  {
    id: 'speaker_tier',
    title: 'Rising Speaker',
    titleAr: 'متحدث واعد',
    description: 'Reach Level 2 (Speaker) in any language.',
    icon: '🗣️',
    check: (store) =>
      Object.values(store.languages).some((l) => l.xp >= 150),
  },
  {
    id: 'certified_master',
    title: 'Certified Master',
    titleAr: 'حامل الشهادة',
    description: 'Unlock your first Official Certificate of Mastery.',
    icon: '📜',
    check: (store) =>
      Object.values(store.languages).some((l) => l.certificateUnlocked),
  },
];
