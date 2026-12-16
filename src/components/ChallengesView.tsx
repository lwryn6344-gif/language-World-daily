import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Gift,
  Headphones,
  Mic,
  Zap,
  Volume2,
  CheckCircle2,
  Flame,
  Play,
  RotateCcw,
  Clock,
  ArrowLeft,
  Award,
} from 'lucide-react';
import { DailyQuotaState, LanguageData, LanguageProgress } from '../types/lingua';
import {
  evaluatePronunciation,
  isSpeechRecognitionSupported,
  playChime,
  speakText,
  startVoiceRecognition,
} from '../utils/audio';
import { getTimeUntilMidnight, isDailyQuotaComplete } from '../utils/storage';

interface ChallengesViewProps {
  language: LanguageData;
  progress: LanguageProgress;
  daily: DailyQuotaState;
  streak: number;
  onClaimDailyChest: () => void;
  onCompleteEarChallenge: (score: number, xpEarned: number) => void;
  onCompleteVoiceChallenge: (matches: number, xpEarned: number) => void;
  onCompleteBlitz: (score: number, xpEarned: number) => void;
  onWrongAnswer?: () => void;
  onGoToLearn: () => void;
}

type ChallengeModeId = 'menu' | 'daily' | 'ear' | 'voice' | 'blitz';

interface QuizPrompt {
  id: string;
  spokenText: string;
  promptLabel: string;
  answerText: string;
  answerHint: string;
  options: Array<{ id: string; label: string; sub: string }>;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildLanguageQuizPool(lang: LanguageData): QuizPrompt[] {
  const wordPrompts: QuizPrompt[] = lang.words.map((w) => {
    const others = shuffle(lang.words.filter((x) => x.id !== w.id)).slice(0, 3);
    const options = shuffle([w, ...others]).map((item) => ({
      id: item.id,
      label: item.word,
      sub: `${item.emoji} ${item.meaning}`,
    }));
    return {
      id: w.id,
      spokenText: w.word,
      promptLabel: `What does "${w.word}" (${w.phonetic}) mean, or match the sound?`,
      answerText: w.word,
      answerHint: `${w.emoji} ${w.meaning} · /${w.phonetic}/`,
      options,
    };
  });

  const letterPrompts: QuizPrompt[] = lang.letters.map((l) => {
    const others = shuffle(lang.letters.filter((x) => x.id !== l.id)).slice(0, 3);
    const options = shuffle([l, ...others]).map((item) => ({
      id: item.id,
      label: item.char,
      sub: `/${item.phonetic}/`,
    }));
    return {
      id: l.id,
      spokenText: l.exampleWord || l.char,
      promptLabel: `Match sound /${l.phonetic}/ (${l.exampleWord})`,
      answerText: l.char,
      answerHint: l.soundHint,
      options,
    };
  });

  return shuffle([...wordPrompts, ...letterPrompts]);
}

export const ChallengesView: React.FC<ChallengesViewProps> = ({
  language,
  progress,
  daily,
  streak,
  onClaimDailyChest,
  onCompleteEarChallenge,
  onCompleteVoiceChallenge,
  onCompleteBlitz,
  onWrongAnswer,
  onGoToLearn,
}) => {
  const [mode, setMode] = useState<ChallengeModeId>('menu');
  const [midnightClock, setMidnightClock] = useState(() => getTimeUntilMidnight().formatted);

  // Ear Challenge state
  const [earPool, setEarPool] = useState<QuizPrompt[]>([]);
  const [earIdx, setEarIdx] = useState(0);
  const [earScore, setEarScore] = useState(0);
  const [earPickedId, setEarPickedId] = useState<string | null>(null);
  const [earDone, setEarDone] = useState(false);

  // Voice Challenge state
  const [voiceItems, setVoiceItems] = useState<
    Array<{ id: string; text: string; phonetic: string; meaning: string; emoji: string }>
  >([]);
  const [voiceIdx, setVoiceIdx] = useState(0);
  const [voiceMatches, setVoiceMatches] = useState(0);
  const [isListening, setIsListening] = useState(false);
  const [voiceStatusMsg, setVoiceStatusMsg] = useState<string | null>(null);
  const [voiceStatusType, setVoiceStatusType] = useState<'success' | 'retry' | 'info'>('info');
  const [voiceDone, setVoiceDone] = useState(false);
  const abortVoiceRef = useRef<(() => void) | null>(null);

  // 60-Second Blitz state
  const [blitzActive, setBlitzActive] = useState(false);
  const [blitzTimeLeft, setBlitzTimeLeft] = useState(60);
  const [blitzPool, setBlitzPool] = useState<QuizPrompt[]>([]);
  const [blitzIdx, setBlitzIdx] = useState(0);
  const [blitzScore, setBlitzScore] = useState(0);
  const [blitzCombo, setBlitzCombo] = useState(0);
  const [blitzCorrectCount, setBlitzCorrectCount] = useState(0);
  const [blitzDone, setBlitzDone] = useState(false);
  const [blitzFlash, setBlitzFlash] = useState<'hit' | 'miss' | null>(null);

  const recognitionSupported = useMemo(() => isSpeechRecognitionSupported(), []);
  const quotaReady = isDailyQuotaComplete(daily);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setMidnightClock(getTimeUntilMidnight().formatted);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Reset active challenge cleanly when language changes
  useEffect(() => {
    abortVoiceRef.current?.();
    setBlitzActive(false);
    setMode('menu');
  }, [language.id]);

  // Cleanup voice & blitz on unmount
  useEffect(() => {
    return () => {
      abortVoiceRef.current?.();
    };
  }, []);

  // 60-Second Blitz countdown timer
  useEffect(() => {
    if (!blitzActive || blitzDone) return;
    const interval = window.setInterval(() => {
      setBlitzTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          setBlitzActive(false);
          setBlitzDone(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [blitzActive, blitzDone]);

  // Award blitz XP when blitzDone flips true
  const blitzReportedRef = useRef(false);
  useEffect(() => {
    if (blitzDone && !blitzReportedRef.current) {
      blitzReportedRef.current = true;
      playChime('chest');
      const xp = Math.max(15, Math.round(blitzScore / 3));
      onCompleteBlitz(blitzScore, xp);
    }
  }, [blitzDone, blitzScore, onCompleteBlitz]);

  // Start Ear Challenge
  const startEarChallenge = () => {
    playChime('tap');
    const pool = buildLanguageQuizPool(language).slice(0, 6);
    setEarPool(pool);
    setEarIdx(0);
    setEarScore(0);
    setEarPickedId(null);
    setEarDone(false);
    setMode('ear');
    if (pool[0]) {
      window.setTimeout(() => speakText(pool[0].spokenText, language.bcp47), 220);
    }
  };

  const handleEarPick = (optionId: string) => {
    if (earPickedId || earDone) return;
    const current = earPool[earIdx];
    if (!current) return;

    setEarPickedId(optionId);
    const correct = optionId === current.id;
    const nextScore = correct ? earScore + 1 : earScore;
    if (correct) {
      playChime('success');
      setEarScore(nextScore);
    } else {
      playChime('error');
      onWrongAnswer?.();
    }

    window.setTimeout(() => {
      const next = earIdx + 1;
      if (next >= earPool.length) {
        setEarDone(true);
        const xp = nextScore * 12 + 15;
        onCompleteEarChallenge(nextScore, xp);
      } else {
        setEarIdx(next);
        setEarPickedId(null);
        speakText(earPool[next].spokenText, language.bcp47);
      }
    }, 900);
  };

  // Start Voice Speaking Challenge
  const startVoiceChallenge = () => {
    playChime('tap');
    const items = shuffle(language.words)
      .slice(0, 5)
      .map((w) => ({
        id: w.id,
        text: w.word,
        phonetic: w.phonetic,
        meaning: w.meaning,
        emoji: w.emoji,
      }));
    setVoiceItems(items);
    setVoiceIdx(0);
    setVoiceMatches(0);
    setVoiceStatusMsg(null);
    setVoiceDone(false);
    setMode('voice');
  };

  const handleVoiceChallengeSpeak = () => {
    const current = voiceItems[voiceIdx];
    if (!current) return;

    if (isListening) {
      abortVoiceRef.current?.();
      setIsListening(false);
      return;
    }

    setVoiceStatusType('info');
    setVoiceStatusMsg('Listening... pronounce the word clearly.');

    const abort = startVoiceRecognition(language.bcp47, {
      onListeningStart: () => setIsListening(true),
      onTranscript: (transcript) => {
        const res = evaluatePronunciation(transcript, current.text, current.phonetic);
        if (res.matched) {
          playChime('success');
          const nextMatches = voiceMatches + 1;
          setVoiceMatches(nextMatches);
          setVoiceStatusType('success');
          setVoiceStatusMsg(`Matched! Heard "${transcript}" (+20 XP)`);
          window.setTimeout(() => advanceVoiceStep(nextMatches), 1000);
        } else {
          playChime('error');
          setVoiceStatusType('retry');
          setVoiceStatusMsg(`Heard "${transcript}". Try again or listen first!`);
        }
      },
      onError: (msg) => {
        setVoiceStatusType('info');
        setVoiceStatusMsg(msg);
      },
      onEnd: () => setIsListening(false),
    });

    abortVoiceRef.current = abort;
  };

  const advanceVoiceStep = (latestMatches: number) => {
    const next = voiceIdx + 1;
    if (next >= voiceItems.length) {
      setVoiceDone(true);
      onCompleteVoiceChallenge(latestMatches, latestMatches * 20 + 15);
    } else {
      setVoiceIdx(next);
      setVoiceStatusMsg(null);
    }
  };

  // Start 60-Second Blitz
  const startBlitz = () => {
    playChime('tap');
    blitzReportedRef.current = false;
    const pool = buildLanguageQuizPool(language);
    setBlitzPool(pool);
    setBlitzIdx(0);
    setBlitzScore(0);
    setBlitzCombo(0);
    setBlitzCorrectCount(0);
    setBlitzTimeLeft(60);
    setBlitzDone(false);
    setBlitzActive(true);
    setBlitzFlash(null);
    setMode('blitz');
  };

  const handleBlitzPick = (optionId: string) => {
    if (!blitzActive || blitzDone) return;
    const current = blitzPool[blitzIdx % blitzPool.length];
    if (!current) return;

    if (optionId === current.id) {
      playChime('success');
      const nextCombo = blitzCombo + 1;
      const multiplier = Math.min(4, 1 + Math.floor(nextCombo / 3));
      setBlitzCombo(nextCombo);
      setBlitzCorrectCount((c) => c + 1);
      setBlitzScore((s) => s + 20 * multiplier);
      setBlitzFlash('hit');
    } else {
      playChime('error');
      setBlitzCombo(0);
      setBlitzFlash('miss');
      onWrongAnswer?.();
    }

    window.setTimeout(() => {
      setBlitzFlash(null);
      setBlitzIdx((i) => i + 1);
    }, 220);
  };

  const currentEar = earPool[earIdx];
  const currentVoice = voiceItems[voiceIdx];
  const currentBlitz = blitzPool[blitzIdx % Math.max(1, blitzPool.length)];
  const blitzMultiplier = Math.min(4, 1 + Math.floor(blitzCombo / 3));

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Challenges · التحديات
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Active language: {language.flag} {language.name} ({language.nativeName}) · Resets in{' '}
            <span className="font-mono font-semibold text-slate-900 tabular-nums">{midnightClock}</span>
          </p>
        </div>

        {mode !== 'menu' && (
          <button
            type="button"
            onClick={() => {
              abortVoiceRef.current?.();
              setBlitzActive(false);
              setMode('menu');
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-2 self-start sm:self-auto"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All Challenges</span>
          </button>
        )}
      </div>

      {/* 4-MODE CHALLENGES MENU */}
      {mode === 'menu' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* 1. Today's Daily Quota */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                  <Gift className="w-6 h-6" />
                </div>
                <span className="text-xs font-semibold text-amber-700 tabular-nums flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5" />
                  <span>{streak} day streak</span>
                </span>
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  1. Today’s Daily Quota · تحدي اليوم
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Complete 3 Letters, 3 Words, and 1 Mini-Game today to unlock the Daily Treasure Chest (+75 XP).
                </p>
              </div>

              <div className="space-y-2 pt-1 text-xs tabular-nums">
                <div className="flex items-center justify-between text-slate-700">
                  <span>Letters Practiced</span>
                  <span className="font-semibold">{Math.min(3, daily.lettersDone)} / 3</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all"
                    style={{ width: `${Math.min(100, (daily.lettersDone / 3) * 100)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-slate-700 pt-1">
                  <span>Words Built</span>
                  <span className="font-semibold">{Math.min(3, daily.wordsDone)} / 3</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${Math.min(100, (daily.wordsDone / 3) * 100)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-slate-700 pt-1">
                  <span>Mini-Game / Challenge</span>
                  <span className="font-semibold">{Math.min(1, daily.miniGamesDone)} / 1</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all"
                    style={{ width: `${Math.min(100, daily.miniGamesDone * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMode('daily')}
              className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                daily.chestClaimed
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : quotaReady
                  ? 'bg-amber-600 text-white hover:bg-amber-700'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {daily.chestClaimed
                ? 'Chest Claimed Today'
                : quotaReady
                ? 'Open Daily Treasure Chest!'
                : 'View Daily Chest'}
            </button>
          </div>

          {/* 2. Audio Ear Challenge */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
                  <Headphones className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  Best: {progress.earHighScore}/6
                </span>
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  2. Audio Ear Challenge · تحدي السمع
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Listen closely to native {language.name} pronunciation and identify the matching letter or word across 6 rounds.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={startEarChallenge}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 flex items-center justify-center gap-2 transition-colors"
            >
              <Play className="w-4 h-4" />
              <span>Start Audio Ear Challenge</span>
            </button>
          </div>

          {/* 3. Voice Speaking Challenge */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                  <Mic className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  Completed: {progress.voicePracticesCompleted}
                </span>
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  3. Voice Speaking Challenge · تحدي التحدث
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Speak 5 everyday {language.name} words into your microphone with live voice wave feedback and earn bonus XP.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={startVoiceChallenge}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 flex items-center justify-center gap-2 transition-colors"
            >
              <Mic className="w-4 h-4" />
              <span>Start Voice Challenge</span>
            </button>
          </div>

          {/* 4. 60-Second Blitz */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 text-slate-900 flex items-center justify-center shrink-0">
                  <Zap className="w-6 h-6 text-amber-600" />
                </div>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  High Score: {progress.blitzHighScore}
                </span>
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  4. 60-Second Blitz · تحدي السرعة
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Race the 60-second clock! Chain consecutive right answers to build up to a 4x combo multiplier.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={startBlitz}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 flex items-center justify-center gap-2 transition-colors"
            >
              <Zap className="w-4 h-4 text-amber-400" />
              <span>Start 60-Second Blitz</span>
            </button>
          </div>
        </div>
      )}

      {/* MODE 1: DAILY QUOTA & TREASURE CHEST */}
      {mode === 'daily' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 max-w-xl mx-auto text-center space-y-6">
          <div
            className={`w-24 h-24 rounded-3xl mx-auto flex items-center justify-center border-2 ${
              daily.chestClaimed
                ? 'bg-emerald-50 border-emerald-300 text-emerald-600'
                : quotaReady
                ? 'bg-amber-50 border-amber-400 text-amber-600 animate-chest-glow'
                : 'bg-slate-50 border-slate-200 text-slate-400'
            }`}
          >
            <Gift className="w-12 h-12" />
          </div>

          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              {daily.chestClaimed
                ? 'Daily Treasure Chest Unlocked!'
                : quotaReady
                ? 'Your Daily Treasure Chest Is Ready!'
                : 'Today’s Daily Quota'}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {daily.chestClaimed
                ? 'Amazing work! Come back tomorrow or explore another language to keep building your streak.'
                : 'Complete all three daily milestones below to claim +75 Bonus XP.'}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-left">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs text-slate-500">Letters</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                {Math.min(3, daily.lettersDone)} / 3
              </div>
              <div className="text-xs text-emerald-600 font-medium mt-1">
                {daily.lettersDone >= 3 ? 'Complete' : 'In progress'}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs text-slate-500">Words</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                {Math.min(3, daily.wordsDone)} / 3
              </div>
              <div className="text-xs text-emerald-600 font-medium mt-1">
                {daily.wordsDone >= 3 ? 'Complete' : 'In progress'}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs text-slate-500">Mini-Game</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                {Math.min(1, daily.miniGamesDone)} / 1
              </div>
              <div className="text-xs text-emerald-600 font-medium mt-1">
                {daily.miniGamesDone >= 1 ? 'Complete' : 'In progress'}
              </div>
            </div>
          </div>

          {!daily.chestClaimed && quotaReady ? (
            <button
              type="button"
              onClick={() => {
                playChime('chest');
                onClaimDailyChest();
              }}
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-amber-600 text-white font-bold text-sm hover:bg-amber-700 transition-colors"
            >
              Claim Daily Treasure Chest (+75 XP)
            </button>
          ) : !daily.chestClaimed ? (
            <button
              type="button"
              onClick={onGoToLearn}
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 transition-colors"
            >
              Continue Learning to Unlock
            </button>
          ) : null}
        </div>
      )}

      {/* MODE 2: AUDIO EAR CHALLENGE */}
      {mode === 'ear' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-xl mx-auto">
          {!earDone && currentEar ? (
            <div className="space-y-6">
              <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                <span>
                  Audio Ear Challenge · {earIdx + 1} of {earPool.length}
                </span>
                <span className="font-semibold text-slate-900">Score: {earScore}</span>
              </div>

              <div className="text-center py-3 space-y-4">
                <h2 className="text-xl font-bold text-slate-900">
                  Which {language.name} item did you hear?
                </h2>
                <button
                  type="button"
                  onClick={() => speakText(currentEar.spokenText, language.bcp47)}
                  className="mx-auto min-h-[52px] px-6 py-3 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 flex items-center justify-center gap-2.5"
                >
                  <Volume2 className="w-5 h-5" />
                  <span>Replay Sound</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {currentEar.options.map((opt) => {
                  const picked = earPickedId === opt.id;
                  const isCorrect = opt.id === currentEar.id;
                  let cls = 'bg-slate-50 border-slate-200 text-slate-900 hover:bg-slate-100';
                  if (earPickedId) {
                    if (isCorrect) cls = 'bg-emerald-50 border-emerald-500 text-emerald-800';
                    else if (picked) cls = 'bg-red-50 border-red-400 text-red-800';
                    else cls = 'bg-slate-50 border-slate-200 text-slate-400';
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={Boolean(earPickedId)}
                      onClick={() => handleEarPick(opt.id)}
                      className={`min-h-[84px] p-4 rounded-xl border-2 flex flex-col items-center justify-center gap-1 transition-colors ${cls}`}
                    >
                      <span className="text-2xl font-bold" dir={language.dir}>
                        {opt.label}
                      </span>
                      {earPickedId && <span className="text-xs">{opt.sub}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="text-center py-6 space-y-4">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h2 className="text-2xl font-bold text-slate-900">Audio Ear Complete!</h2>
              <p className="text-sm text-slate-600 tabular-nums">
                You scored {earScore} / {earPool.length} and earned +{earScore * 12 + 15} XP!
              </p>
              <button
                type="button"
                onClick={startEarChallenge}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
              >
                Play Again
              </button>
            </div>
          )}
        </div>
      )}

      {/* MODE 3: VOICE SPEAKING CHALLENGE */}
      {mode === 'voice' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-xl mx-auto">
          {!voiceDone && currentVoice ? (
            <div className="space-y-6 text-center">
              <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                <span>
                  Voice Speaking Challenge · {voiceIdx + 1} of {voiceItems.length}
                </span>
                <span className="font-semibold text-slate-900">Matches: {voiceMatches}</span>
              </div>

              <div className="py-4 bg-slate-50 rounded-2xl border border-slate-200 px-4 space-y-2">
                <div className="text-4xl" aria-hidden="true">
                  {currentVoice.emoji}
                </div>
                <div className="text-3xl font-bold text-slate-900" dir={language.dir}>
                  {currentVoice.text}
                </div>
                <div className="text-sm text-slate-600">
                  {currentVoice.meaning} · /{currentVoice.phonetic}/
                </div>
              </div>

              {/* Live Visual Voice Wave */}
              {isListening && (
                <div className="flex items-center justify-center gap-1.5 h-10" aria-label="Listening wave">
                  {[0, 0.1, 0.2, 0.3, 0.15, 0.25, 0.05].map((delay, idx) => (
                    <span
                      key={idx}
                      className="w-1.5 h-full bg-amber-500 rounded-full animate-voice-wave"
                      style={{ animationDelay: `${delay}s` }}
                    />
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => speakText(currentVoice.text, language.bcp47)}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-100 flex items-center gap-2"
                >
                  <Volume2 className="w-4 h-4 text-blue-600" />
                  <span>Listen First</span>
                </button>

                {recognitionSupported ? (
                  <button
                    type="button"
                    onClick={handleVoiceChallengeSpeak}
                    className={`min-h-[48px] px-6 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 text-white transition-colors ${
                      isListening
                        ? 'bg-amber-600 hover:bg-amber-700'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    <Mic className="w-4 h-4" />
                    <span>{isListening ? 'Listening... (Tap to Stop)' : 'Speak Now'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      playChime('success');
                      const nextM = voiceMatches + 1;
                      setVoiceMatches(nextM);
                      advanceVoiceStep(nextM);
                    }}
                    className="min-h-[48px] px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
                  >
                    I Practiced Out Loud (+20 XP)
                  </button>
                )}
              </div>

              {!recognitionSupported && (
                <p className="text-xs text-slate-500">
                  Browser SpeechRecognition is unavailable on this device, so Self-Check mode is active without crashing.
                </p>
              )}

              {voiceStatusMsg && (
                <div
                  className={`text-xs px-4 py-3 rounded-xl border ${
                    voiceStatusType === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : voiceStatusType === 'retry'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  {voiceStatusMsg}
                </div>
              )}

              <button
                type="button"
                onClick={() => advanceVoiceStep(voiceMatches)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 py-2"
              >
                Skip to next word
              </button>
            </div>
          ) : (
            <div className="text-center py-6 space-y-4">
              <Award className="w-12 h-12 text-emerald-600 mx-auto" />
              <h2 className="text-2xl font-bold text-slate-900">Voice Challenge Complete!</h2>
              <p className="text-sm text-slate-600 tabular-nums">
                You completed {voiceMatches} / {voiceItems.length} voice checks and earned +{voiceMatches * 20 + 15} XP!
              </p>
              <button
                type="button"
                onClick={startVoiceChallenge}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
              >
                Practice Another Set
              </button>
            </div>
          )}
        </div>
      )}

      {/* MODE 4: 60-SECOND BLITZ */}
      {mode === 'blitz' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-xl mx-auto">
          {!blitzDone && currentBlitz ? (
            <div className="space-y-5">
              {/* Blitz HUD */}
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 tabular-nums">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Clock className={`w-4 h-4 ${blitzTimeLeft <= 10 ? 'text-red-600' : 'text-blue-600'}`} />
                  <span className={blitzTimeLeft <= 10 ? 'text-red-600' : ''}>{blitzTimeLeft}s</span>
                </div>

                <div className="text-xs font-semibold text-amber-700">
                  Combo {blitzCombo} · {blitzMultiplier}x Multiplier
                </div>

                <div className="text-sm font-bold text-slate-900">
                  {blitzScore} pts
                </div>
              </div>

              <div
                className={`p-5 rounded-xl border text-center transition-colors ${
                  blitzFlash === 'hit'
                    ? 'bg-emerald-50 border-emerald-300'
                    : blitzFlash === 'miss'
                    ? 'bg-red-50 border-red-300'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="text-xs text-slate-500 mb-1">Tap the matching answer</div>
                <div className="text-lg font-bold text-slate-900">
                  {currentBlitz.promptLabel}
                </div>
                <div className="text-xs text-slate-500 mt-1">{currentBlitz.answerHint}</div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {currentBlitz.options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleBlitzPick(opt.id)}
                    className="min-h-[80px] p-4 rounded-xl border border-slate-200 bg-white hover:border-blue-600 hover:bg-blue-50/40 flex flex-col items-center justify-center gap-1 transition-colors"
                  >
                    <span className="text-xl font-bold text-slate-900" dir={language.dir}>
                      {opt.label}
                    </span>
                    <span className="text-xs text-slate-500">{opt.sub}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-center py-6 space-y-4">
              <Zap className="w-12 h-12 text-amber-500 mx-auto" />
              <h2 className="text-2xl font-bold text-slate-900">Time’s Up! Blitz Summary</h2>
              <p className="text-sm text-slate-600 tabular-nums">
                Final Score: <span className="font-bold text-slate-900">{blitzScore} pts</span> ·{' '}
                {blitzCorrectCount} correct answers · +{Math.max(15, Math.round(blitzScore / 3))} XP
              </p>
              <button
                type="button"
                onClick={startBlitz}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 inline-flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play 60-Second Blitz Again</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
