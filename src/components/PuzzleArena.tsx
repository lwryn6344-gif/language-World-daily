import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Swords,
  Volume2,
  Clock,
  Heart,
  Coins,
  Trophy,
  RotateCcw,
  Sparkles,
  ShieldAlert,
  X,
} from 'lucide-react';
import { LanguageData, LanguageProgress } from '../types/lingua';
import { playChime, speakText } from '../utils/audio';

interface PuzzleArenaProps {
  language: LanguageData;
  progress: LanguageProgress;
  hearts: number;
  maxHearts: number;
  coins: number;
  bossDefeatedToday: boolean;
  bossOpenRequest: number; // increment from HUD button to open Boss Battle
  onLoseHeart: () => number; // returns remaining hearts
  onEarnCoins: (amount: number) => void;
  onRefillHearts: (costCoins: number) => void;
  onArenaComplete: (score: number, xpEarned: number, coinsEarned: number, won: boolean) => void;
  onBossVictory: (xpEarned: number, coinsEarned: number) => void;
}

interface ArenaCard {
  uid: string;
  id: string;
  displayTop: string;
  clue: string;
  spokenText: string;
  kind: 'Letter' | 'Word';
  options: Array<{ id: string; label: string; sub: string }>;
}

const CONFETTI_PIECES = Array.from({ length: 24 }, (_, idx) => ({
  id: idx,
  left: `${4 + ((idx * 19) % 92)}%`,
  delay: `${(idx % 6) * 0.12}s`,
  color: ['#F59E0B', '#2563EB', '#10B981', '#EF4444', '#8B5CF6'][idx % 5],
}));

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildArenaDeck(lang: LanguageData): ArenaCard[] {
  const letterCards: ArenaCard[] = lang.letters.map((l, idx) => {
    const distractors = shuffle(lang.letters.filter((x) => x.id !== l.id)).slice(0, 3);
    return {
      uid: `l-${l.id}-${idx}`,
      id: l.id,
      displayTop: l.char,
      clue: `Sound: /${l.phonetic}/ · ${l.exampleWord}`,
      spokenText: l.exampleWord || l.char,
      kind: 'Letter',
      options: shuffle([l, ...distractors]).map((o) => ({
        id: o.id,
        label: `/${o.phonetic}/`,
        sub: o.exampleMeaning,
      })),
    };
  });

  const wordCards: ArenaCard[] = lang.words.map((w, idx) => {
    const distractors = shuffle(lang.words.filter((x) => x.id !== w.id)).slice(0, 3);
    return {
      uid: `w-${w.id}-${idx}`,
      id: w.id,
      displayTop: w.word,
      clue: `Tap the meaning · /${w.phonetic}/`,
      spokenText: w.word,
      kind: 'Word',
      options: shuffle([w, ...distractors]).map((o) => ({
        id: o.id,
        label: `${o.emoji} ${o.meaning}`,
        sub: `/${o.phonetic}/`,
      })),
    };
  });

  return shuffle([...letterCards, ...wordCards]);
}

export const PuzzleArena: React.FC<PuzzleArenaProps> = ({
  language,
  progress,
  hearts,
  maxHearts,
  coins,
  bossDefeatedToday,
  bossOpenRequest,
  onLoseHeart,
  onEarnCoins,
  onRefillHearts,
  onArenaComplete,
  onBossVictory,
}) => {
  // Arena state: 'idle' | 'playing' | 'won' | 'gameover'
  const [arenaPhase, setArenaPhase] = useState<'idle' | 'playing' | 'won' | 'gameover'>('idle');
  const [timeLeft, setTimeLeft] = useState(45);
  const [deck, setDeck] = useState<ArenaCard[]>([]);
  const [cardIdx, setCardIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [hits, setHits] = useState(0);
  const [flashState, setFlashState] = useState<'hit' | 'miss' | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);

  // Boss Battle modal state
  const [bossOpen, setBossOpen] = useState(false);
  const [bossHp, setBossHp] = useState(5);
  const [bossDeck, setBossDeck] = useState<ArenaCard[]>([]);
  const [bossIdx, setBossIdx] = useState(0);
  const [bossResult, setBossResult] = useState<'fighting' | 'victory' | 'defeat'>('fighting');
  const [bossFlash, setBossFlash] = useState<'hit' | 'miss' | null>(null);

  const arenaReportedRef = useRef(false);

  // Reset cleanly on language change
  useEffect(() => {
    setArenaPhase('idle');
    setBossOpen(false);
    setShowConfetti(false);
  }, [language.id]);

  // Open Boss Battle when triggered from Game HUD bar
  useEffect(() => {
    if (bossOpenRequest > 0) {
      startBossBattle();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bossOpenRequest]);

  // 45-second Arena countdown timer
  useEffect(() => {
    if (arenaPhase !== 'playing') return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setArenaPhase('won');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [arenaPhase]);

  // Report Arena outcome once when transitioning to 'won' or 'gameover'
  useEffect(() => {
    if ((arenaPhase === 'won' || arenaPhase === 'gameover') && !arenaReportedRef.current) {
      arenaReportedRef.current = true;
      const won = arenaPhase === 'won' && hits > 0;
      const xpEarned = Math.max(10, Math.round(score / 4) + (won ? 35 : 0));
      const coinsEarned = won ? 25 : Math.min(10, hits * 2);
      if (won) {
        setShowConfetti(true);
        playChime('fireworks');
        window.setTimeout(() => setShowConfetti(false), 2600);
      }
      onArenaComplete(score, xpEarned, coinsEarned, won);
    }
  }, [arenaPhase, hits, score, onArenaComplete]);

  const startArena = () => {
    if (hearts <= 0) {
      onRefillHearts(0);
    }
    playChime('tap');
    arenaReportedRef.current = false;
    const freshDeck = buildArenaDeck(language);
    setDeck(freshDeck);
    setCardIdx(0);
    setScore(0);
    setCombo(0);
    setHits(0);
    setTimeLeft(45);
    setFlashState(null);
    setShowConfetti(false);
    setArenaPhase('playing');
    if (freshDeck[0]) {
      speakText(freshDeck[0].spokenText, language.bcp47);
    }
  };

  const handleArenaPick = (optionId: string) => {
    if (arenaPhase !== 'playing') return;
    const current = deck[cardIdx % Math.max(1, deck.length)];
    if (!current) return;

    if (optionId === current.id) {
      const nextCombo = combo + 1;
      const multiplier = Math.min(4, 1 + Math.floor(nextCombo / 2));
      const points = 15 * multiplier;
      setCombo(nextCombo);
      setHits((h) => h + 1);
      setScore((s) => s + points);
      setFlashState('hit');
      playChime('coin');
      onEarnCoins(2);
    } else {
      setCombo(0);
      setFlashState('miss');
      playChime('error');
      const remaining = onLoseHeart();
      if (remaining <= 0) {
        setArenaPhase('gameover');
        return;
      }
    }

    window.setTimeout(() => {
      setFlashState(null);
      setCardIdx((idx) => {
        const nextIdx = idx + 1;
        if (nextIdx % deck.length === 0) {
          setDeck(buildArenaDeck(language));
        }
        return nextIdx;
      });
    }, 200);
  };

  const startBossBattle = () => {
    if (hearts <= 0) {
      onRefillHearts(0);
    }
    playChime('tap');
    const pool = buildArenaDeck(language).slice(0, 8);
    setBossDeck(pool);
    setBossHp(5);
    setBossIdx(0);
    setBossResult('fighting');
    setBossFlash(null);
    setBossOpen(true);
    if (pool[0]) {
      speakText(pool[0].spokenText, language.bcp47);
    }
  };

  const handleBossPick = (optionId: string) => {
    if (bossResult !== 'fighting') return;
    const current = bossDeck[bossIdx % Math.max(1, bossDeck.length)];
    if (!current) return;

    if (optionId === current.id) {
      playChime('success');
      setBossFlash('hit');
      const nextHp = bossHp - 1;
      setBossHp(nextHp);
      if (nextHp <= 0) {
        setBossResult('victory');
        setShowConfetti(true);
        playChime('fireworks');
        onBossVictory(100, 60);
        window.setTimeout(() => setShowConfetti(false), 2600);
        return;
      }
    } else {
      playChime('error');
      setBossFlash('miss');
      const remaining = onLoseHeart();
      if (remaining <= 0) {
        setBossResult('defeat');
        return;
      }
    }

    window.setTimeout(() => {
      setBossFlash(null);
      setBossIdx((i) => i + 1);
    }, 320);
  };

  const currentCard = deck[cardIdx % Math.max(1, deck.length)];
  const multiplier = Math.min(4, 1 + Math.floor(combo / 2));
  const currentBossCard = bossDeck[bossIdx % Math.max(1, bossDeck.length)];

  const multiplierBadgeClass = useMemo(() => {
    if (multiplier >= 4) return 'bg-amber-500 text-slate-950';
    if (multiplier === 3) return 'bg-emerald-500 text-white';
    if (multiplier === 2) return 'bg-blue-600 text-white';
    return 'bg-slate-200 text-slate-800';
  }, [multiplier]);

  return (
    <>
      <section
        aria-label="Daily Puzzle Arena"
        className="relative overflow-hidden bg-slate-900 text-white rounded-2xl border border-slate-800 p-5 sm:p-6"
      >
        {/* Victory Fireworks / Confetti Layer */}
        {showConfetti && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
          >
            {CONFETTI_PIECES.map((piece) => (
              <span
                key={piece.id}
                className="absolute top-0 w-2.5 h-4 rounded-xs animate-confetti-fall"
                style={{
                  left: piece.left,
                  backgroundColor: piece.color,
                  animationDelay: piece.delay,
                }}
              />
            ))}
          </div>
        )}

        {/* IDLE / ARCADE LAUNCH VIEW */}
        {arenaPhase === 'idle' && (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-400 tabular-nums">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>45-SECOND ARCADE CHALLENGE</span>
                <span aria-hidden="true">·</span>
                <span>BEST: {progress.arenaHighScore} PTS</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white text-balance">
                Daily Puzzle Arena · {language.flag} {language.name}
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Match falling {language.name} letters and everyday words in 45 seconds! Chain hits for{' '}
                <strong className="text-amber-300">x2, x3, x4</strong> combo multipliers, earn Gold Coins, and trigger victory fireworks. Watch your 5 Red Hearts!
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={startArena}
                className="min-h-[52px] px-6 py-3 rounded-xl bg-amber-500 text-slate-950 font-extrabold text-sm hover:bg-amber-400 transition-transform active:scale-[0.98] flex items-center justify-center gap-2.5 shadow-lg"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Play Daily Puzzle Arena</span>
              </button>

              <button
                type="button"
                onClick={startBossBattle}
                className="min-h-[52px] px-5 py-3 rounded-xl bg-slate-800 text-white border border-slate-700 font-bold text-sm hover:bg-slate-700 transition-colors flex items-center justify-center gap-2"
              >
                <Swords className="w-4 h-4 text-amber-400" />
                <span>{bossDefeatedToday ? 'Rematch Boss' : 'Daily Boss Battle'}</span>
              </button>
            </div>
          </div>
        )}

        {/* ACTIVE 45-SECOND GAMEPLAY */}
        {arenaPhase === 'playing' && currentCard && (
          <div className="space-y-5">
            {/* Arena Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800 tabular-nums">
              <div className="flex items-center gap-3">
                <div
                  className={`px-3 py-1.5 rounded-lg font-mono text-sm font-extrabold flex items-center gap-1.5 ${
                    timeLeft <= 10 ? 'bg-red-600 text-white' : 'bg-slate-800 text-white'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                  <span>{timeLeft}s</span>
                </div>

                <div className={`px-3 py-1.5 rounded-lg text-xs font-extrabold ${multiplierBadgeClass}`}>
                  x{multiplier} COMBO ({combo})
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="text-sm font-extrabold text-amber-300">{score} PTS</div>
                <button
                  type="button"
                  onClick={() => setArenaPhase('idle')}
                  className="text-xs font-semibold text-slate-400 hover:text-white px-2 py-1"
                >
                  Quit
                </button>
              </div>
            </div>

            {/* Timer Progress Rail */}
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  timeLeft <= 10 ? 'bg-red-500' : 'bg-amber-400'
                }`}
                style={{ width: `${Math.round((timeLeft / 45) * 100)}%` }}
              />
            </div>

            {/* Falling / Flashing Target Tile */}
            <div
              key={currentCard.uid + '-' + cardIdx}
              className={`animate-arcade-drop rounded-2xl border-2 p-5 text-center transition-colors ${
                flashState === 'hit'
                  ? 'bg-emerald-950/70 border-emerald-400'
                  : flashState === 'miss'
                  ? 'bg-red-950/70 border-red-400'
                  : 'bg-slate-800/90 border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                <span>Falling {currentCard.kind}</span>
                <button
                  type="button"
                  onClick={() => speakText(currentCard.spokenText, language.bcp47)}
                  className="inline-flex items-center gap-1 text-blue-300 hover:text-blue-200 font-semibold"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Hear</span>
                </button>
              </div>

              <div
                className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight py-1"
                dir={language.dir}
              >
                {currentCard.displayTop}
              </div>
              <div className="text-xs text-slate-300 mt-1">{currentCard.clue}</div>
            </div>

            {/* 4 Arcade Match Options */}
            <div className="grid grid-cols-2 gap-3">
              {currentCard.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleArenaPick(opt.id)}
                  className="min-h-[76px] p-3.5 rounded-xl bg-white text-slate-900 hover:bg-amber-50 border-2 border-transparent hover:border-amber-400 transition-all active:scale-[0.98] flex flex-col items-center justify-center gap-0.5 text-center"
                >
                  <span className="text-sm sm:text-base font-extrabold">{opt.label}</span>
                  <span className="text-xs text-slate-500">{opt.sub}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* VICTORY SCREEN + FIREWORKS */}
        {arenaPhase === 'won' && (
          <div className="py-4 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400 text-amber-300 flex items-center justify-center mx-auto">
              <Trophy className="w-8 h-8" />
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
              {hits > 0 ? 'Arena Victory! Fireworks!' : 'Time Up!'}
            </h2>
            <p className="text-sm text-slate-300 tabular-nums">
              Score: <strong className="text-amber-300">{score} pts</strong> · {hits} matches ·{' '}
              {hits > 0
                ? 'All 5 Red Hearts refilled + 25 Gold Coins earned!'
                : 'Make at least 1 match to claim Arena Victory rewards.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={startArena}
                className="min-h-[46px] px-6 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-extrabold text-sm hover:bg-amber-400 flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Arena Again</span>
              </button>
              <button
                type="button"
                onClick={() => setArenaPhase('idle')}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-slate-800 text-white text-sm font-semibold hover:bg-slate-700"
              >
                Back
              </button>
            </div>
          </div>
        )}

        {/* GAME OVER: OUT OF HEARTS */}
        {arenaPhase === 'gameover' && (
          <div className="py-4 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-red-500/20 border border-red-400 text-red-400 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-extrabold text-white">Out of Hearts!</h2>
            <p className="text-sm text-slate-300 tabular-nums">
              You scored <strong className="text-amber-300">{score} pts</strong> ({hits} matches). Refill your 5 Red Hearts to jump right back in!
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  onRefillHearts(coins >= 25 ? 25 : 0);
                  startArena();
                }}
                className="min-h-[46px] px-6 py-2.5 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-500 flex items-center gap-2"
              >
                <Heart className="w-4 h-4 fill-current" />
                <span>
                  {coins >= 25 ? 'Refill 5 Hearts (25 Coins) & Retry' : 'Free Rescue Refill & Retry'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setArenaPhase('idle')}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-slate-800 text-white text-sm font-semibold hover:bg-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </section>

      {/* DAILY BOSS BATTLE MODAL */}
      {bossOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="boss-modal-title"
        >
          <div className="relative overflow-hidden w-full max-w-xl bg-slate-900 text-white rounded-2xl border border-slate-700 shadow-2xl p-6 space-y-5">
            {showConfetti && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
              >
                {CONFETTI_PIECES.map((piece) => (
                  <span
                    key={piece.id}
                    className="absolute top-0 w-2.5 h-4 rounded-xs animate-confetti-fall"
                    style={{
                      left: piece.left,
                      backgroundColor: piece.color,
                      animationDelay: piece.delay,
                    }}
                  />
                ))}
              </div>
            )}

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Swords className="w-5 h-5 text-amber-400" />
                <h2 id="boss-modal-title" className="text-lg font-extrabold">
                  Daily Boss Battle · {language.flag} {language.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setBossOpen(false)}
                aria-label="Close Boss Battle"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {bossResult === 'fighting' && currentBossCard && (
              <>
                {/* Boss HP vs Player Hearts */}
                <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-800 border border-slate-700 tabular-nums">
                  <div>
                    <div className="text-xs text-slate-400">Guardian Boss HP</div>
                    <div className="text-sm font-bold text-amber-300 mt-0.5">{bossHp} / 5</div>
                    <div className="h-2 rounded-full bg-slate-900 mt-1.5 overflow-hidden">
                      <div
                        className="h-full bg-amber-500 transition-all"
                        style={{ width: `${(bossHp / 5) * 100}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Your Lives</div>
                    <div className="text-sm font-bold text-red-400 mt-0.5">
                      {hearts} / {maxHearts} Hearts
                    </div>
                    <div className="flex items-center gap-1 mt-1.5">
                      {Array.from({ length: maxHearts }).map((_, idx) => (
                        <Heart
                          key={idx}
                          className={`w-4 h-4 ${
                            idx < hearts
                              ? 'text-red-500 fill-red-500'
                              : 'text-slate-600'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Boss Challenge Prompt */}
                <div
                  className={`p-5 rounded-xl border text-center space-y-2 transition-colors ${
                    bossFlash === 'hit'
                      ? 'bg-emerald-950/60 border-emerald-400'
                      : bossFlash === 'miss'
                      ? 'bg-red-950/60 border-red-400'
                      : 'bg-slate-800/70 border-slate-700'
                  }`}
                >
                  <div className="text-xs text-slate-400">
                    Land 5 hits to defeat the Boss &amp; refill all Hearts!
                  </div>
                  <div className="text-4xl font-extrabold text-white" dir={language.dir}>
                    {currentBossCard.displayTop}
                  </div>
                  <div className="text-xs text-slate-300">{currentBossCard.clue}</div>
                  <button
                    type="button"
                    onClick={() => speakText(currentBossCard.spokenText, language.bcp47)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-700 text-xs font-semibold text-white hover:bg-slate-600"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Pronounce</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {currentBossCard.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleBossPick(opt.id)}
                      className="min-h-[72px] p-3 rounded-xl bg-white text-slate-900 hover:bg-amber-50 font-bold flex flex-col items-center justify-center gap-0.5 transition-colors"
                    >
                      <span className="text-sm">{opt.label}</span>
                      <span className="text-xs text-slate-500 font-normal">{opt.sub}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {bossResult === 'victory' && (
              <div className="py-4 text-center space-y-4">
                <Trophy className="w-12 h-12 text-amber-400 mx-auto" />
                <h3 className="text-2xl font-extrabold text-white">Boss Defeated!</h3>
                <p className="text-sm text-slate-300">
                  Victory Rewards: <strong className="text-amber-300">+100 XP</strong>,{' '}
                  <strong className="text-amber-300">+60 Gold Coins</strong>, and all{' '}
                  <strong className="text-red-400">5 Red Hearts</strong> refilled!
                </p>
                <button
                  type="button"
                  onClick={() => setBossOpen(false)}
                  className="min-h-[46px] px-6 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-extrabold text-sm hover:bg-amber-400"
                >
                  Collect Loot &amp; Continue
                </button>
              </div>
            )}

            {bossResult === 'defeat' && (
              <div className="py-4 text-center space-y-4">
                <ShieldAlert className="w-12 h-12 text-red-400 mx-auto" />
                <h3 className="text-2xl font-extrabold text-white">You Ran Out of Hearts!</h3>
                <p className="text-sm text-slate-300">
                  Refill your 5 Red Hearts to challenge the {language.name} Guardian Boss again.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      onRefillHearts(coins >= 25 ? 25 : 0);
                      startBossBattle();
                    }}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-500 flex items-center gap-2"
                  >
                    <Coins className="w-4 h-4" />
                    <span>{coins >= 25 ? 'Refill (25 Coins) & Retry' : 'Free Rescue & Retry'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBossOpen(false)}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-slate-800 text-white text-sm font-semibold"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
