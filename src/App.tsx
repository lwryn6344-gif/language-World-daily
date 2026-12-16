import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Flame,
  Globe,
  Swords,
  Award,
  Trophy,
  Gift,
  Clock,
  Sparkles,
  CheckCircle2,
  Heart,
  Coins,
  X,
} from 'lucide-react';
import { ACHIEVEMENTS } from './data/achievements';
import { LANGUAGES } from './data/languages';
import { LanguageProgress, TabId, UserStore } from './types/lingua';
import {
  evaluateNewAchievements,
  getLanguageProgress,
  getLevelInfo,
  getTimeUntilMidnight,
  getTodayDateKey,
  getTotalXpAcrossAllLanguages,
  isCertificateQualified,
  isDailyQuotaComplete,
  loadStore,
  rolloverDailyIfNeeded,
  saveStore,
} from './utils/storage';
import { playChime } from './utils/audio';
import { LanguageSelectorModal } from './components/LanguageSelectorModal';
import { LearnStage } from './components/LearnStage';
import { ChallengesView } from './components/ChallengesView';
import { CertificatesView } from './components/CertificatesView';
import { AchievementsView } from './components/AchievementsView';
import { PuzzleArena } from './components/PuzzleArena';

interface ToastBanner {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
}

export default function App() {
  const [store, setStore] = useState<UserStore>(() => loadStore());
  const [activeTab, setActiveTab] = useState<TabId>('learn');
  const [langModalOpen, setLangModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastBanner[]>([]);
  const [midnightClock, setMidnightClock] = useState(() => getTimeUntilMidnight().formatted);
  const [bossOpenRequest, setBossOpenRequest] = useState(0);

  // Keep synchronous ref of hearts so rapid wrong-answer clicks return accurate remaining hearts
  const heartsRef = useRef(store.hearts);
  useEffect(() => {
    heartsRef.current = store.hearts;
  }, [store.hearts]);

  const activeLanguage = useMemo(
    () => LANGUAGES.find((l) => l.id === store.activeLanguageId) || LANGUAGES[0],
    [store.activeLanguageId]
  );

  const activeProgress = useMemo(
    () => getLanguageProgress(store, activeLanguage.id),
    [store, activeLanguage.id]
  );

  const levelInfo = useMemo(() => getLevelInfo(activeProgress.xp), [activeProgress.xp]);
  const totalXp = useMemo(() => getTotalXpAcrossAllLanguages(store), [store]);
  const activeLanguagesList = useMemo(
    () => LANGUAGES.filter((l) => getLanguageProgress(store, l.id).xp > 0),
    [store]
  );

  const pushToast = useCallback((toast: Omit<ToastBanner, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Live midnight countdown & automatic day rollover check
  useEffect(() => {
    const timer = window.setInterval(() => {
      setMidnightClock(getTimeUntilMidnight().formatted);
      setStore((prev) => {
        const rolled = rolloverDailyIfNeeded(prev);
        if (rolled !== prev) {
          saveStore(rolled);
        }
        return rolled;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Unified state mutation helper that preserves independent per-language storage, evaluates certificates & achievements, and saves safely
  const commitStoreUpdate = useCallback(
    (updater: (prev: UserStore) => UserStore) => {
      setStore((prev) => {
        const base = rolloverDailyIfNeeded(prev);
        let next = updater(base);

        // Touch streak if user earned activity today
        const today = getTodayDateKey();
        if (next.lastActiveDate !== today) {
          const prevActive = base.lastActiveDate;
          const yesterdayDate = new Date();
          yesterdayDate.setDate(yesterdayDate.getDate() - 1);
          const yKey = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, '0')}-${String(yesterdayDate.getDate()).padStart(2, '0')}`;
          const nextStreak =
            prevActive === yKey ? Math.max(1, base.streak + 1) : Math.max(1, base.streak || 1);
          next = {
            ...next,
            streak: nextStreak,
            lastActiveDate: today,
          };
        }

        // Check certificate unlock for active language
        const curLang = LANGUAGES.find((l) => l.id === next.activeLanguageId) || LANGUAGES[0];
        const curProg = getLanguageProgress(next, curLang.id);
        if (!curProg.certificateUnlocked && isCertificateQualified(curProg, curLang)) {
          const updatedProg: LanguageProgress = {
            ...curProg,
            certificateUnlocked: true,
            certificateDate: today,
          };
          next = {
            ...next,
            languages: {
              ...next.languages,
              [curLang.id]: updatedProg,
            },
          };
          playChime('levelup');
          pushToast({
            title: `${curLang.name} Certificate Unlocked!`,
            subtitle: 'View and print your Official Certificate of Mastery in Certificates.',
            icon: '📜',
          });
        }

        // Check newly unlocked Trophy Room achievements
        const { updatedStore, newlyUnlockedIds } = evaluateNewAchievements(next);
        if (newlyUnlockedIds.length > 0) {
          newlyUnlockedIds.forEach((achId) => {
            const def = ACHIEVEMENTS.find((a) => a.id === achId);
            if (def) {
              playChime('chest');
              pushToast({
                title: `Badge Unlocked: ${def.title}`,
                subtitle: def.description,
                icon: def.icon,
              });
            }
          });
        }

        saveStore(updatedStore);
        return updatedStore;
      });
    },
    [pushToast]
  );

  const handleSelectLanguage = useCallback((languageId: string) => {
    playChime('tap');
    setStore((prev) => {
      const next = { ...prev, activeLanguageId: languageId };
      saveStore(next);
      return next;
    });
  }, []);

  const handleLoseHeart = useCallback((): number => {
    const remaining = Math.max(0, heartsRef.current - 1);
    heartsRef.current = remaining;
    setStore((prev) => {
      const next = { ...prev, hearts: Math.max(0, prev.hearts - 1) };
      saveStore(next);
      return next;
    });
    return remaining;
  }, []);

  const handleEarnCoins = useCallback((amount: number) => {
    if (amount <= 0) return;
    setStore((prev) => {
      const next = { ...prev, coins: prev.coins + amount };
      saveStore(next);
      return next;
    });
  }, []);

  const handleRefillHearts = useCallback(
    (costCoins: number) => {
      playChime('coin');
      heartsRef.current = 5;
      setStore((prev) => {
        const nextCoins = costCoins > 0 ? Math.max(0, prev.coins - costCoins) : prev.coins;
        const next = { ...prev, hearts: prev.maxHearts || 5, coins: nextCoins };
        saveStore(next);
        return next;
      });
      pushToast({
        title: '5 Red Hearts Refilled!',
        subtitle: costCoins > 0 ? `Spent ${costCoins} Gold Coins.` : 'Free arcade rescue refill!',
        icon: '❤️',
      });
    },
    [pushToast]
  );

  const handleMasterLetter = useCallback(
    (letterId: string, xpBonus: number) => {
      commitStoreUpdate((prev) => {
        const prog = getLanguageProgress(prev, prev.activeLanguageId);
        const already = prog.masteredLetters.includes(letterId);
        const prevLevel = getLevelInfo(prog.xp).level;
        const nextXp = prog.xp + (already ? 5 : xpBonus);
        const nextLevel = getLevelInfo(nextXp);

        if (nextLevel.level > prevLevel) {
          playChime('levelup');
          pushToast({
            title: `Level ${nextLevel.level}: ${nextLevel.tier}!`,
            subtitle: `You leveled up in ${activeLanguage.name}.`,
            icon: '⭐',
          });
        }

        return {
          ...prev,
          coins: prev.coins + (already ? 2 : 5),
          languages: {
            ...prev.languages,
            [prev.activeLanguageId]: {
              ...prog,
              xp: nextXp,
              masteredLetters: already
                ? prog.masteredLetters
                : [...prog.masteredLetters, letterId],
              lastPracticedAt: getTodayDateKey(),
            },
          },
          daily: {
            ...prev.daily,
            lettersDone: prev.daily.lettersDone + 1,
          },
        };
      });
    },
    [commitStoreUpdate, activeLanguage.name, pushToast]
  );

  const handleMasterWord = useCallback(
    (wordId: string, xpBonus: number) => {
      commitStoreUpdate((prev) => {
        const prog = getLanguageProgress(prev, prev.activeLanguageId);
        const already = prog.masteredWords.includes(wordId);
        const prevLevel = getLevelInfo(prog.xp).level;
        const nextXp = prog.xp + (already ? 10 : xpBonus);
        const nextLevel = getLevelInfo(nextXp);

        if (nextLevel.level > prevLevel) {
          playChime('levelup');
          pushToast({
            title: `Level ${nextLevel.level}: ${nextLevel.tier}!`,
            subtitle: `You leveled up in ${activeLanguage.name}.`,
            icon: '⭐',
          });
        }

        return {
          ...prev,
          coins: prev.coins + (already ? 4 : 10),
          languages: {
            ...prev.languages,
            [prev.activeLanguageId]: {
              ...prog,
              xp: nextXp,
              masteredWords: already ? prog.masteredWords : [...prog.masteredWords, wordId],
              lastPracticedAt: getTodayDateKey(),
            },
          },
          daily: {
            ...prev.daily,
            wordsDone: prev.daily.wordsDone + 1,
          },
        };
      });
    },
    [commitStoreUpdate, activeLanguage.name, pushToast]
  );

  const handleVoiceSuccess = useCallback(
    (xpBonus: number) => {
      commitStoreUpdate((prev) => {
        const prog = getLanguageProgress(prev, prev.activeLanguageId);
        return {
          ...prev,
          coins: prev.coins + 8,
          languages: {
            ...prev.languages,
            [prev.activeLanguageId]: {
              ...prog,
              xp: prog.xp + xpBonus,
              voicePracticesCompleted: prog.voicePracticesCompleted + 1,
              lastPracticedAt: getTodayDateKey(),
            },
          },
        };
      });
    },
    [commitStoreUpdate]
  );

  const handleCompleteSoundMatch = useCallback(
    (_score: number, xpEarned: number) => {
      commitStoreUpdate((prev) => {
        const prog = getLanguageProgress(prev, prev.activeLanguageId);
        return {
          ...prev,
          coins: prev.coins + 15,
          hearts: prev.maxHearts || 5,
          languages: {
            ...prev.languages,
            [prev.activeLanguageId]: {
              ...prog,
              xp: prog.xp + xpEarned,
              soundMatchesCompleted: prog.soundMatchesCompleted + 1,
              lastPracticedAt: getTodayDateKey(),
            },
          },
          daily: {
            ...prev.daily,
            miniGamesDone: prev.daily.miniGamesDone + 1,
          },
        };
      });
    },
    [commitStoreUpdate]
  );

  const handleClaimDailyChest = useCallback(() => {
    commitStoreUpdate((prev) => {
      if (prev.daily.chestClaimed || !isDailyQuotaComplete(prev.daily)) return prev;
      const prog = getLanguageProgress(prev, prev.activeLanguageId);
      heartsRef.current = 5;
      pushToast({
        title: 'Daily Treasure Chest Opened!',
        subtitle: '+75 XP, +50 Gold Coins, and all 5 Red Hearts refilled!',
        icon: '🎁',
      });
      return {
        ...prev,
        totalDailyChests: prev.totalDailyChests + 1,
        coins: prev.coins + 50,
        hearts: prev.maxHearts || 5,
        languages: {
          ...prev.languages,
          [prev.activeLanguageId]: {
            ...prog,
            xp: prog.xp + 75,
            lastPracticedAt: getTodayDateKey(),
          },
        },
        daily: {
          ...prev.daily,
          chestClaimed: true,
        },
      };
    });
  }, [commitStoreUpdate, pushToast]);

  const handleArenaComplete = useCallback(
    (score: number, xpEarned: number, coinsEarned: number, won: boolean) => {
      commitStoreUpdate((prev) => {
        const prog = getLanguageProgress(prev, prev.activeLanguageId);
        if (won) {
          heartsRef.current = 5;
        }
        return {
          ...prev,
          coins: prev.coins + coinsEarned,
          hearts: won ? prev.maxHearts || 5 : prev.hearts,
          languages: {
            ...prev.languages,
            [prev.activeLanguageId]: {
              ...prog,
              xp: prog.xp + xpEarned,
              arenaHighScore: Math.max(prog.arenaHighScore, score),
              lastPracticedAt: getTodayDateKey(),
            },
          },
          daily: {
            ...prev.daily,
            miniGamesDone: prev.daily.miniGamesDone + 1,
          },
        };
      });
    },
    [commitStoreUpdate]
  );

  const handleBossVictory = useCallback(
    (xpEarned: number, coinsEarned: number) => {
      heartsRef.current = 5;
      commitStoreUpdate((prev) => {
        const prog = getLanguageProgress(prev, prev.activeLanguageId);
        pushToast({
          title: 'Daily Boss Defeated!',
          subtitle: `+${xpEarned} XP, +${coinsEarned} Coins, and 5 Hearts refilled!`,
          icon: '⚔️',
        });
        return {
          ...prev,
          coins: prev.coins + coinsEarned,
          hearts: prev.maxHearts || 5,
          bossWins: prev.bossWins + 1,
          languages: {
            ...prev.languages,
            [prev.activeLanguageId]: {
              ...prog,
              xp: prog.xp + xpEarned,
              lastPracticedAt: getTodayDateKey(),
            },
          },
          daily: {
            ...prev.daily,
            miniGamesDone: prev.daily.miniGamesDone + 1,
            bossDefeatedToday: true,
          },
        };
      });
    },
    [commitStoreUpdate, pushToast]
  );

  const handleCompleteEarChallenge = useCallback(
    (score: number, xpEarned: number) => {
      commitStoreUpdate((prev) => {
        const prog = getLanguageProgress(prev, prev.activeLanguageId);
        return {
          ...prev,
          coins: prev.coins + score * 5 + 10,
          hearts: score >= 4 ? prev.maxHearts || 5 : prev.hearts,
          languages: {
            ...prev.languages,
            [prev.activeLanguageId]: {
              ...prog,
              xp: prog.xp + xpEarned,
              earHighScore: Math.max(prog.earHighScore, score),
              lastPracticedAt: getTodayDateKey(),
            },
          },
          daily: {
            ...prev.daily,
            miniGamesDone: prev.daily.miniGamesDone + 1,
          },
        };
      });
    },
    [commitStoreUpdate]
  );

  const handleCompleteVoiceChallenge = useCallback(
    (matches: number, xpEarned: number) => {
      commitStoreUpdate((prev) => {
        const prog = getLanguageProgress(prev, prev.activeLanguageId);
        return {
          ...prev,
          coins: prev.coins + matches * 6 + 10,
          languages: {
            ...prev.languages,
            [prev.activeLanguageId]: {
              ...prog,
              xp: prog.xp + xpEarned,
              voicePracticesCompleted: prog.voicePracticesCompleted + Math.max(1, matches),
              lastPracticedAt: getTodayDateKey(),
            },
          },
          daily: {
            ...prev.daily,
            miniGamesDone: prev.daily.miniGamesDone + 1,
          },
        };
      });
    },
    [commitStoreUpdate]
  );

  const handleCompleteBlitz = useCallback(
    (score: number, xpEarned: number) => {
      commitStoreUpdate((prev) => {
        const prog = getLanguageProgress(prev, prev.activeLanguageId);
        return {
          ...prev,
          coins: prev.coins + Math.max(10, Math.round(score / 10)),
          languages: {
            ...prev.languages,
            [prev.activeLanguageId]: {
              ...prog,
              xp: prog.xp + xpEarned,
              blitzHighScore: Math.max(prog.blitzHighScore, score),
              lastPracticedAt: getTodayDateKey(),
            },
          },
          daily: {
            ...prev.daily,
            miniGamesDone: prev.daily.miniGamesDone + 1,
          },
        };
      });
    },
    [commitStoreUpdate]
  );

  const handleUpdateLearnerName = useCallback((name: string) => {
    setStore((prev) => {
      const next = { ...prev, learnerName: name };
      saveStore(next);
      return next;
    });
  }, []);

  const handleToggleReminders = useCallback((enabled: boolean) => {
    setStore((prev) => {
      const next = { ...prev, remindersEnabled: enabled };
      saveStore(next);
      return next;
    });
  }, []);

  const handleTriggerBossBattle = () => {
    setActiveTab('learn');
    setBossOpenRequest((n) => n + 1);
  };

  const quotaComplete = isDailyQuotaComplete(store.daily);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 md:pb-10">
      {/* Top Bar Contract: 3 zones (Wordmark — 4 single-line nav links — 1 primary Language action) */}
      <header className="bg-white border-b border-slate-200 md:sticky md:top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('learn')}
            className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-blue-600 transition-colors"
          >
            LinguaWorld Daily
          </button>

          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-600"
          >
            {(
              [
                { id: 'learn', label: 'Arcade & Learn' },
                { id: 'challenges', label: 'Challenges' },
                { id: 'certificates', label: 'Certificates' },
                { id: 'achievements', label: 'Achievements' },
              ] as Array<{ id: TabId; label: string }>
            ).map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    playChime('tap');
                    setActiveTab(item.id);
                  }}
                  className={`py-2 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'border-blue-600 text-slate-900'
                      : 'border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setLangModalOpen(true)}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <Globe className="w-4 h-4 shrink-0" />
            <span>
              {activeLanguage.flag} {activeLanguage.name}
            </span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 sm:pt-5 space-y-5">
        {/* TOP ARCADE GAME HUD BAR: 5 Red Hearts, Gold Coins, & Daily Boss Battle */}
        <section
          aria-label="Arcade Game HUD"
          className="bg-slate-900 text-white rounded-2xl border border-slate-800 px-4 py-3 sm:px-5 sm:py-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          {/* 5 Red Hearts (Lives) */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1" aria-label={`${store.hearts} of ${store.maxHearts} lives remaining`}>
              {Array.from({ length: store.maxHearts }).map((_, idx) => {
                const alive = idx < store.hearts;
                return (
                  <Heart
                    key={idx}
                    className={`w-5 h-5 transition-transform ${
                      alive
                        ? 'text-red-500 fill-red-500 scale-100'
                        : 'text-slate-700 fill-slate-800 scale-90'
                    }`}
                  />
                );
              })}
            </div>
            <span className="text-xs font-bold text-slate-200 tabular-nums whitespace-nowrap">
              {store.hearts}/{store.maxHearts} Lives
            </span>
            {store.hearts < store.maxHearts && (
              <button
                type="button"
                onClick={() => handleRefillHearts(store.coins >= 25 ? 25 : 0)}
                className="px-2.5 py-1 rounded-lg bg-red-600/20 border border-red-500/40 text-red-200 hover:bg-red-600/30 text-xs font-semibold whitespace-nowrap"
              >
                {store.coins >= 25 ? 'Refill (25 🪙)' : 'Free Refill'}
              </button>
            )}
          </div>

          {/* Center Stats: Gold Coins + Streak + Total XP */}
          <div className="flex items-center gap-4 text-xs sm:text-sm font-bold tabular-nums">
            <div className="flex items-center gap-1.5 text-amber-300">
              <Coins className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{store.coins} Coins</span>
            </div>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <div className="flex items-center gap-1.5 text-slate-200">
              <Flame className="w-4 h-4 text-amber-500 shrink-0" />
              <span>{store.streak}d Streak</span>
            </div>
            <span className="hidden sm:inline text-slate-600" aria-hidden="true">
              ·
            </span>
            <div className="hidden sm:block text-slate-300">{totalXp} XP</div>
          </div>

          {/* Glowing Daily Boss Battle Play Button */}
          <button
            type="button"
            onClick={handleTriggerBossBattle}
            className={`min-h-[42px] px-4 py-2 rounded-xl font-extrabold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap shrink-0 transition-transform active:scale-[0.98] ${
              store.daily.bossDefeatedToday
                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                : 'bg-amber-500 text-slate-950 hover:bg-amber-400 animate-chest-glow'
            }`}
          >
            <Swords className="w-4 h-4 shrink-0" />
            <span>
              {store.daily.bossDefeatedToday ? 'Boss Defeated (Rematch)' : 'Daily Boss Battle'}
            </span>
          </button>
        </section>

        {activeTab === 'learn' && (
          <>
            {/* MAIN SCREEN ARCADE MINI-GAME: 45-Second Daily Puzzle Arena */}
            <PuzzleArena
              language={activeLanguage}
              progress={activeProgress}
              hearts={store.hearts}
              maxHearts={store.maxHearts}
              coins={store.coins}
              bossDefeatedToday={store.daily.bossDefeatedToday}
              bossOpenRequest={bossOpenRequest}
              onLoseHeart={handleLoseHeart}
              onEarnCoins={handleEarnCoins}
              onRefillHearts={handleRefillHearts}
              onArenaComplete={handleArenaComplete}
              onBossVictory={handleBossVictory}
            />

            {/* Active Language Hero & Daily Quota Strip */}
            <section
              aria-label="Language Overview and Daily Quota"
              className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
            >
              {/* Left: Active Language Summary */}
              <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col justify-between gap-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <span className="text-5xl leading-none" aria-hidden="true">
                      {activeLanguage.flag}
                    </span>
                    <div>
                      <div className="text-xs font-medium text-slate-500">
                        {activeLanguage.continent} · {activeLanguage.bcp47} ·{' '}
                        <span dir={activeLanguage.dir}>{activeLanguage.greeting}</span>
                      </div>
                      <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight text-balance">
                        {activeLanguage.name}{' '}
                        <span className="font-normal text-slate-500" dir={activeLanguage.dir}>
                          ({activeLanguage.nativeName})
                        </span>
                      </h1>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setLangModalOpen(true)}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                  >
                    Switch Language ({LANGUAGES.length})
                  </button>
                </div>

                {/* Per-Language Level Progress */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="font-semibold text-slate-900">
                      Level {levelInfo.level}: {levelInfo.tier} · {activeProgress.xp} XP
                    </span>
                    <span className="text-slate-500">
                      {levelInfo.nextThreshold
                        ? `${levelInfo.nextThreshold - activeProgress.xp} XP to next tier`
                        : 'Master Tier Reached'}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all duration-300"
                      style={{ width: `${levelInfo.progressPercent}%` }}
                    />
                  </div>
                </div>

                {/* Featured Iraqi + Active Languages Quick Switcher */}
                <div className="pt-2 border-t border-slate-200 flex items-center gap-2 overflow-x-auto">
                  <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                    Quick Switch:
                  </span>
                  {[
                    LANGUAGES[0],
                    ...activeLanguagesList.filter((l) => l.id !== LANGUAGES[0].id),
                  ].map((lang) => {
                    const prog = getLanguageProgress(store, lang.id);
                    const isCurrent = lang.id === activeLanguage.id;
                    return (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => handleSelectLanguage(lang.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                          isCurrent
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {lang.flag} {lang.name}
                        {prog.xp > 0 ? ` · ${prog.xp} XP` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Daily Quota & Treasure Chest Card */}
              <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-slate-500">
                      Complete quota to refill all 5 Hearts
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                      Today’s Daily Quota
                    </h2>
                  </div>
                  <div className="text-xs font-mono text-slate-500 flex items-center gap-1 tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{midnightClock}</span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-center tabular-nums">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-500">Letters</div>
                    <div className="text-base font-bold text-slate-900 mt-0.5">
                      {Math.min(3, store.daily.lettersDone)}/3
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-500">Words</div>
                    <div className="text-base font-bold text-slate-900 mt-0.5">
                      {Math.min(3, store.daily.wordsDone)}/3
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-500">Game</div>
                    <div className="text-base font-bold text-slate-900 mt-0.5">
                      {Math.min(1, store.daily.miniGamesDone)}/1
                    </div>
                  </div>
                </div>

                {store.daily.chestClaimed ? (
                  <div className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center justify-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Daily Treasure Chest Claimed (+75 XP · +50 Coins)</span>
                  </div>
                ) : quotaComplete ? (
                  <button
                    type="button"
                    onClick={() => {
                      playChime('chest');
                      handleClaimDailyChest();
                    }}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 flex items-center justify-center gap-2 animate-chest-glow"
                  >
                    <Gift className="w-4 h-4" />
                    <span>Claim Chest (+75 XP · +50 🪙 · ❤️ Refill)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveTab('challenges')}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 flex items-center justify-center gap-2"
                  >
                    <Sparkles className="w-4 h-4 text-amber-600" />
                    <span>View All 4 Challenge Modes</span>
                  </button>
                )}
              </div>
            </section>

            {/* Stage 1 & Stage 2 Learning Stage */}
            <LearnStage
              language={activeLanguage}
              progress={activeProgress}
              onMasterLetter={handleMasterLetter}
              onMasterWord={handleMasterWord}
              onVoiceSuccess={handleVoiceSuccess}
              onCompleteSoundMatch={handleCompleteSoundMatch}
              onWrongAnswer={handleLoseHeart}
              onOpenLanguageModal={() => setLangModalOpen(true)}
              onGoToChallenges={() => setActiveTab('challenges')}
            />
          </>
        )}

        {activeTab === 'challenges' && (
          <ChallengesView
            language={activeLanguage}
            progress={activeProgress}
            daily={store.daily}
            streak={store.streak}
            onClaimDailyChest={handleClaimDailyChest}
            onCompleteEarChallenge={handleCompleteEarChallenge}
            onCompleteVoiceChallenge={handleCompleteVoiceChallenge}
            onCompleteBlitz={handleCompleteBlitz}
            onWrongAnswer={handleLoseHeart}
            onGoToLearn={() => setActiveTab('learn')}
          />
        )}

        {activeTab === 'certificates' && (
          <CertificatesView
            store={store}
            onUpdateLearnerName={handleUpdateLearnerName}
            onSelectLanguageAndLearn={(langId) => {
              handleSelectLanguage(langId);
              setActiveTab('learn');
            }}
          />
        )}

        {activeTab === 'achievements' && (
          <AchievementsView store={store} onToggleReminders={handleToggleReminders} />
        )}
      </main>

      {/* Mobile Bottom Thumb Navigation Bar (56px fixed -> <9% of viewport height) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center"
      >
        {(
          [
            { id: 'learn', label: 'Arcade', Icon: BookOpen },
            { id: 'challenges', label: 'Challenges', Icon: Swords },
            { id: 'certificates', label: 'Certificates', Icon: Award },
            { id: 'achievements', label: 'Trophies', Icon: Trophy },
          ] as Array<{ id: TabId; label: string; Icon: React.ComponentType<{ className?: string }> }>
        ).map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                playChime('tap');
                setActiveTab(id);
              }}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                active ? 'text-blue-600' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Animated Achievement & Level-Up Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)]"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="bg-slate-900 text-white rounded-2xl p-4 shadow-xl border border-slate-700 flex items-start gap-3 transition-all"
            >
              <span className="text-2xl leading-none shrink-0" aria-hidden="true">
                {toast.icon}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold">{toast.title}</div>
                <div className="text-xs text-slate-300 mt-0.5">{toast.subtitle}</div>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 36-Language Selector Modal (Iraq Featured First) */}
      <LanguageSelectorModal
        isOpen={langModalOpen}
        onClose={() => setLangModalOpen(false)}
        store={store}
        onSelectLanguage={handleSelectLanguage}
      />
    </div>
  );
}
