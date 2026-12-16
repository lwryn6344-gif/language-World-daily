import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Volume2,
  Mic,
  RotateCw,
  CheckCircle2,
  Sparkles,
  Gamepad2,
  Blocks,
  BookOpen,
  RotateCcw,
  HelpCircle,
  ArrowRight,
  ChevronRight,
} from 'lucide-react';
import { LanguageData, LanguageProgress, LetterItem, WordItem } from '../types/lingua';
import {
  evaluatePronunciation,
  isSpeechRecognitionSupported,
  playChime,
  speakText,
  startVoiceRecognition,
} from '../utils/audio';

interface LearnStageProps {
  language: LanguageData;
  progress: LanguageProgress;
  onMasterLetter: (letterId: string, xpBonus: number) => void;
  onMasterWord: (wordId: string, xpBonus: number) => void;
  onVoiceSuccess: (xpBonus: number) => void;
  onCompleteSoundMatch: (score: number, xpEarned: number) => void;
  onWrongAnswer?: () => void;
  onOpenLanguageModal: () => void;
  onGoToChallenges: () => void;
}

type StageMode = 'alphabet' | 'sound_match' | 'word_builder';

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const LearnStage: React.FC<LearnStageProps> = ({
  language,
  progress,
  onMasterLetter,
  onMasterWord,
  onVoiceSuccess,
  onCompleteSoundMatch,
  onWrongAnswer,
  onOpenLanguageModal,
  onGoToChallenges,
}) => {
  const [stageMode, setStageMode] = useState<StageMode>('alphabet');
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  // Voice practice state
  const [listeningTargetId, setListeningTargetId] = useState<string | null>(null);
  const [voiceFeedback, setVoiceFeedback] = useState<
    Record<string, { status: 'success' | 'retry' | 'info'; message: string }>
  >({});
  const abortVoiceRef = useRef<(() => void) | null>(null);

  // Sound-to-Letter Matching Game state
  const [matchIndex, setMatchIndex] = useState(0);
  const [matchScore, setMatchScore] = useState(0);
  const [matchQuestions, setMatchQuestions] = useState<LetterItem[]>([]);
  const [matchOptions, setMatchOptions] = useState<LetterItem[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [matchFinished, setMatchFinished] = useState(false);

  // Word Builder state
  const [wordIndex, setWordIndex] = useState(0);
  const [availableTiles, setAvailableTiles] = useState<Array<{ uid: string; char: string; used: boolean }>>([]);
  const [placedTileUids, setPlacedTileUids] = useState<string[]>([]);
  const [wordStatus, setWordStatus] = useState<'building' | 'correct' | 'wrong'>('building');

  const recognitionSupported = useMemo(() => isSpeechRecognitionSupported(), []);

  // Reset stage internal UI cleanly when switching languages
  useEffect(() => {
    abortVoiceRef.current?.();
    setFlippedIds({});
    setSpeakingId(null);
    setListeningTargetId(null);
    setVoiceFeedback({});
    setWordIndex(0);
    setMatchFinished(false);
    setMatchIndex(0);
    setMatchScore(0);
  }, [language.id]);

  // Initialize Sound-to-Letter Game questions when entering sound_match
  useEffect(() => {
    if (stageMode !== 'sound_match') return;
    const qs = shuffleArray(language.letters).slice(0, 5);
    setMatchQuestions(qs);
    setMatchIndex(0);
    setMatchScore(0);
    setSelectedMatchId(null);
    setMatchFinished(false);
  }, [stageMode, language]);

  // Build 4 options whenever current sound-match question changes
  useEffect(() => {
    if (stageMode !== 'sound_match' || matchQuestions.length === 0 || matchFinished) return;
    const current = matchQuestions[matchIndex];
    if (!current) return;
    const distractors = shuffleArray(language.letters.filter((l) => l.id !== current.id)).slice(0, 3);
    setMatchOptions(shuffleArray([current, ...distractors]));
    setSelectedMatchId(null);
  }, [stageMode, matchQuestions, matchIndex, matchFinished, language.letters]);

  // Initialize Word Builder tiles for current word
  const currentWord: WordItem = language.words[wordIndex % language.words.length];

  useEffect(() => {
    if (!currentWord) return;
    const rawTiles = currentWord.tiles.map((char, idx) => ({
      uid: `${currentWord.id}-${idx}-${char}`,
      char,
      used: false,
    }));
    // Shuffle ensuring order isn't trivially identical if length > 1
    let shuffled = shuffleArray(rawTiles);
    if (rawTiles.length > 1 && shuffled.map((t) => t.char).join('') === currentWord.word.replace(/\s+/g, '')) {
      shuffled = [...shuffled.slice(1), shuffled[0]];
    }
    setAvailableTiles(shuffled);
    setPlacedTileUids([]);
    setWordStatus('building');
  }, [currentWord]);

  const handleListen = (id: string, textToSpeak: string) => {
    speakText(textToSpeak, language.bcp47, {
      onStart: () => setSpeakingId(id),
      onEnd: () => setSpeakingId((prev) => (prev === id ? null : prev)),
    });
  };

  const handleToggleFlip = (letterId: string) => {
    playChime('flip');
    setFlippedIds((prev) => ({ ...prev, [letterId]: !prev[letterId] }));
  };

  const handleSpeakPractice = (targetId: string, targetText: string, phonetic: string) => {
    if (listeningTargetId === targetId) {
      abortVoiceRef.current?.();
      setListeningTargetId(null);
      return;
    }

    abortVoiceRef.current?.();
    setVoiceFeedback((prev) => ({
      ...prev,
      [targetId]: { status: 'info', message: 'Listening... speak clearly now.' },
    }));

    const abort = startVoiceRecognition(language.bcp47, {
      onListeningStart: () => {
        setListeningTargetId(targetId);
      },
      onTranscript: (transcript) => {
        const evalResult = evaluatePronunciation(transcript, targetText, phonetic);
        if (evalResult.matched) {
          playChime('success');
          onVoiceSuccess(15);
          setVoiceFeedback((prev) => ({
            ...prev,
            [targetId]: {
              status: 'success',
              message: `Great pronunciation! Heard "${transcript}" (+15 XP)`,
            },
          }));
        } else {
          playChime('error');
          setVoiceFeedback((prev) => ({
            ...prev,
            [targetId]: {
              status: 'retry',
              message: `Heard "${transcript}". Listen again and try "${phonetic}"!`,
            },
          }));
        }
      },
      onError: (friendlyMessage) => {
        setVoiceFeedback((prev) => ({
          ...prev,
          [targetId]: { status: 'info', message: friendlyMessage },
        }));
      },
      onEnd: () => {
        setListeningTargetId((prev) => (prev === targetId ? null : prev));
      },
    });

    abortVoiceRef.current = abort;
  };

  const handleSelfCheckPronunciation = (targetId: string) => {
    playChime('success');
    onVoiceSuccess(10);
    setVoiceFeedback((prev) => ({
      ...prev,
      [targetId]: {
        status: 'success',
        message: 'Self-check completed! +10 XP earned.',
      },
    }));
  };

  // Sound-to-Letter Match Handler
  const handleSelectMatchOption = (option: LetterItem) => {
    if (selectedMatchId || matchFinished) return;
    const target = matchQuestions[matchIndex];
    if (!target) return;

    setSelectedMatchId(option.id);
    const isCorrect = option.id === target.id;
    const nextScore = isCorrect ? matchScore + 1 : matchScore;
    if (isCorrect) {
      playChime('success');
      setMatchScore(nextScore);
      onMasterLetter(target.id, 10);
    } else {
      playChime('error');
      onWrongAnswer?.();
    }

    window.setTimeout(() => {
      if (matchIndex + 1 >= matchQuestions.length) {
        setMatchFinished(true);
        const xpEarned = nextScore * 10 + 15;
        onCompleteSoundMatch(nextScore, xpEarned);
      } else {
        setMatchIndex((i) => i + 1);
      }
    }, 950);
  };

  const handleRestartSoundMatch = () => {
    playChime('tap');
    const qs = shuffleArray(language.letters).slice(0, 5);
    setMatchQuestions(qs);
    setMatchIndex(0);
    setMatchScore(0);
    setSelectedMatchId(null);
    setMatchFinished(false);
  };

  // Word Builder Tile Handlers
  const handlePickTile = (uid: string) => {
    if (wordStatus === 'correct') return;
    playChime('tap');

    const nextPlaced = [...placedTileUids, uid];
    setAvailableTiles((prev) => prev.map((t) => (t.uid === uid ? { ...t, used: true } : t)));
    setPlacedTileUids(nextPlaced);
    setWordStatus('building');

    if (nextPlaced.length === currentWord.tiles.length) {
      const built = nextPlaced
        .map((id) => availableTiles.find((t) => t.uid === id)?.char || '')
        .join('');
      if (built === currentWord.word.replace(/\s+/g, '')) {
        playChime('success');
        setWordStatus('correct');
        onMasterWord(currentWord.id, 25);
        speakText(currentWord.word, language.bcp47);
      } else {
        playChime('error');
        setWordStatus('wrong');
        onWrongAnswer?.();
      }
    }
  };

  const handleRemovePlacedTile = (uid: string) => {
    if (wordStatus === 'correct') return;
    playChime('tap');
    setPlacedTileUids((prev) => prev.filter((id) => id !== uid));
    setAvailableTiles((prev) => prev.map((t) => (t.uid === uid ? { ...t, used: false } : t)));
    setWordStatus('building');
  };

  const handleResetWord = () => {
    playChime('tap');
    setPlacedTileUids([]);
    setAvailableTiles((prev) => prev.map((t) => ({ ...t, used: false })));
    setWordStatus('building');
  };

  const handleHintWord = () => {
    if (wordStatus === 'correct') return;
    const nextIdx = placedTileUids.length;
    if (nextIdx >= currentWord.tiles.length) return;
    const expectedChar = currentWord.tiles[nextIdx];
    const matchTile = availableTiles.find((t) => !t.used && t.char === expectedChar);
    if (matchTile) {
      handlePickTile(matchTile.uid);
    }
  };

  const currentMatchQuestion = matchQuestions[matchIndex];

  return (
    <div className="space-y-6">
      {/* Stage Switcher Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-3 rounded-2xl border border-slate-200">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              playChime('tap');
              setStageMode('alphabet');
            }}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 flex items-center gap-2 transition-colors min-h-[40px] ${
              stageMode === 'alphabet'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-4 h-4 text-blue-600" />
            <span>Stage 1: Alphabet Cards</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playChime('tap');
              setStageMode('sound_match');
            }}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 flex items-center gap-2 transition-colors min-h-[40px] ${
              stageMode === 'sound_match'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Gamepad2 className="w-4 h-4 text-amber-600" />
            <span>Sound Match Game</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playChime('tap');
              setStageMode('word_builder');
            }}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 flex items-center gap-2 transition-colors min-h-[40px] ${
              stageMode === 'word_builder'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Blocks className="w-4 h-4 text-emerald-600" />
            <span>Stage 2: Word Builder</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 px-1 tabular-nums">
          <span>{progress.masteredLetters.length}/{language.letters.length} letters</span>
          <span aria-hidden="true">·</span>
          <span>{progress.masteredWords.length}/{language.words.length} words</span>
        </div>
      </div>

      {/* STAGE 1: 3D FLIP FLASHCARDS */}
      {stageMode === 'alphabet' && (
        <section aria-label="Stage 1 Alphabet and Sounds">
          <div className="flex items-baseline justify-between mb-4 gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Alphabet &amp; Sounds ({language.name})
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">
                Tap any card to flip in 3D, listen to native pronunciation, and test your voice.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenLanguageModal}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 py-2"
            >
              Switch Language
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {language.letters.map((letter) => {
              const isFlipped = Boolean(flippedIds[letter.id]);
              const isMastered = progress.masteredLetters.includes(letter.id);
              const isSpeaking = speakingId === letter.id;
              const isListening = listeningTargetId === letter.id;
              const feedback = voiceFeedback[letter.id];

              return (
                <div
                  key={letter.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col gap-3.5"
                >
                  {/* 3D Flip Card Area */}
                  <div
                    onClick={() => handleToggleFlip(letter.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleToggleFlip(letter.id);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Flip flashcard for ${letter.char}`}
                    className="perspective-1000 w-full h-44 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-xl"
                  >
                    <div
                      className={`relative w-full h-full transition-transform duration-500 transform-style-3d ${
                        isFlipped ? 'rotate-y-180' : ''
                      }`}
                    >
                      {/* Front Face */}
                      <div className="absolute inset-0 backface-hidden rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col items-center justify-between">
                        <div className="w-full flex items-center justify-between text-xs text-slate-500">
                          <span>{isMastered ? 'Mastered' : 'Tap to flip'}</span>
                          {isMastered ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <RotateCw className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </div>
                        <div
                          className="text-5xl font-bold text-slate-900 tracking-tight select-none"
                          dir={language.dir}
                        >
                          {letter.char}
                        </div>
                        <div className="text-xs font-medium text-slate-500">
                          /{letter.phonetic}/
                        </div>
                      </div>

                      {/* Back Face */}
                      <div className="absolute inset-0 backface-hidden rotate-y-180 rounded-xl bg-blue-50/70 border border-blue-200 p-4 flex flex-col justify-between">
                        <div className="flex items-center justify-between text-xs text-blue-700 font-medium">
                          <span>Phonetic Guide</span>
                          <RotateCw className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <div className="text-base font-bold text-slate-900">
                            “{letter.phonetic}”
                          </div>
                          <p className="text-xs text-slate-600 mt-1">{letter.soundHint}</p>
                        </div>
                        <div className="pt-2 border-t border-blue-200/70 flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-900" dir={language.dir}>
                            {letter.exampleWord}
                          </span>
                          <span className="text-slate-600">{letter.exampleMeaning}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Dual Audio Controls: Listen + Speak */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleListen(letter.id, letter.exampleWord || letter.char)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 border transition-colors ${
                        isSpeaking
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <Volume2 className={`w-4 h-4 shrink-0 ${isSpeaking ? 'scale-110' : ''}`} />
                      <span>{isSpeaking ? 'Playing...' : 'Listen'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        recognitionSupported
                          ? handleSpeakPractice(letter.id, letter.exampleWord || letter.char, letter.phonetic)
                          : handleSelfCheckPronunciation(letter.id)
                      }
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 border transition-colors ${
                        isListening
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {isListening ? (
                        <span className="flex items-center gap-0.5 h-3.5" aria-hidden="true">
                          <span className="w-0.5 h-full bg-white rounded-full animate-voice-wave" />
                          <span
                            className="w-0.5 h-full bg-white rounded-full animate-voice-wave"
                            style={{ animationDelay: '0.15s' }}
                          />
                          <span
                            className="w-0.5 h-full bg-white rounded-full animate-voice-wave"
                            style={{ animationDelay: '0.3s' }}
                          />
                        </span>
                      ) : (
                        <Mic className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {isListening
                          ? 'Listening...'
                          : recognitionSupported
                          ? 'Speak'
                          : 'Self-Check'}
                      </span>
                    </button>
                  </div>

                  {/* Voice Feedback Line */}
                  {feedback && (
                    <div
                      className={`text-xs px-3 py-2 rounded-lg border ${
                        feedback.status === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : feedback.status === 'retry'
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      {feedback.message}
                    </div>
                  )}

                  {/* Mark Mastered Button */}
                  <button
                    type="button"
                    onClick={() => {
                      if (!isMastered) {
                        playChime('success');
                        onMasterLetter(letter.id, 15);
                      }
                    }}
                    disabled={isMastered}
                    className={`w-full min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                      isMastered
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                        : 'bg-blue-600 text-white hover:bg-blue-700'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{isMastered ? 'Letter Mastered (+15 XP)' : 'Mark Letter Mastered (+15 XP)'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* STAGE 1 MINI-GAME: SOUND-TO-LETTER MATCHING */}
      {stageMode === 'sound_match' && (
        <section
          aria-label="Sound to Letter Matching Game"
          className="bg-white rounded-2xl border border-slate-200 p-6 max-w-2xl mx-auto"
        >
          {!matchFinished && currentMatchQuestion ? (
            <div className="space-y-6">
              <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                <span>
                  Sound-to-Letter Match · Question {matchIndex + 1} of {matchQuestions.length}
                </span>
                <span className="font-semibold text-slate-900">Score: {matchScore}</span>
              </div>

              <div className="text-center py-4 space-y-4">
                <h2 className="text-xl font-bold text-slate-900">
                  Listen and pick the matching letter
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    handleListen(
                      'match-audio',
                      currentMatchQuestion.exampleWord || currentMatchQuestion.char
                    )
                  }
                  className="mx-auto min-h-[52px] px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-sm flex items-center justify-center gap-2.5 hover:bg-blue-700 transition-colors"
                >
                  <Volume2 className="w-5 h-5" />
                  <span>Play Sound ({currentMatchQuestion.phonetic})</span>
                </button>
                <p className="text-xs text-slate-500">
                  Clue: {currentMatchQuestion.soundHint}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {matchOptions.map((opt) => {
                  const isPicked = selectedMatchId === opt.id;
                  const isCorrect = opt.id === currentMatchQuestion.id;
                  let btnClass =
                    'bg-slate-50 border-slate-200 text-slate-900 hover:bg-slate-100';

                  if (selectedMatchId) {
                    if (isCorrect) {
                      btnClass = 'bg-emerald-50 border-emerald-500 text-emerald-800';
                    } else if (isPicked) {
                      btnClass = 'bg-red-50 border-red-400 text-red-800';
                    } else {
                      btnClass = 'bg-slate-50 border-slate-200 text-slate-400';
                    }
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectMatchOption(opt)}
                      disabled={Boolean(selectedMatchId)}
                      className={`min-h-[88px] p-4 rounded-xl border-2 flex flex-col items-center justify-center gap-1 transition-colors ${btnClass}`}
                    >
                      <span className="text-3xl font-bold" dir={language.dir}>
                        {opt.char}
                      </span>
                      {selectedMatchId && (
                        <span className="text-xs font-medium">/{opt.phonetic}/</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="text-center py-6 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                <Sparkles className="w-6 h-6" />
              </div>
              <h2 className="text-2xl font-bold text-slate-900">
                Sound Match Complete!
              </h2>
              <p className="text-sm text-slate-600 tabular-nums">
                You matched {matchScore} out of {matchQuestions.length} sounds in {language.name}.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleRestartSoundMatch}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
                >
                  Play Another Round
                </button>
                <button
                  type="button"
                  onClick={() => setStageMode('word_builder')}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-100 text-slate-800 text-sm font-semibold hover:bg-slate-200 transition-colors"
                >
                  Go to Word Builder
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* STAGE 2: WORD BUILDER */}
      {stageMode === 'word_builder' && currentWord && (
        <section
          aria-label="Stage 2 Word Builder"
          className="bg-white rounded-2xl border border-slate-200 p-6 max-w-2xl mx-auto space-y-6"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs text-slate-500 tabular-nums">
                Word {wordIndex + 1} of {language.words.length} · {language.name}
              </div>
              <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                Build the {language.name} word
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              {language.words.map((wItem, idx) => {
                const mastered = progress.masteredWords.includes(wItem.id);
                const active = idx === wordIndex;
                return (
                  <button
                    key={wItem.id}
                    type="button"
                    onClick={() => {
                      playChime('tap');
                      setWordIndex(idx);
                    }}
                    aria-label={`Select word ${idx + 1}: ${wItem.meaning}`}
                    className={`w-8 h-8 rounded-lg text-xs font-bold transition-colors ${
                      active
                        ? 'bg-blue-600 text-white'
                        : mastered
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prompt Card */}
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <span className="text-5xl leading-none" aria-hidden="true">
                {currentWord.emoji}
              </span>
              <div>
                <div className="text-xs text-slate-500">Target Meaning</div>
                <div className="text-2xl font-bold text-slate-900">{currentWord.meaning}</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Pronunciation: /{currentWord.phonetic}/
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => handleListen(currentWord.id, currentWord.word)}
                className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-100 flex items-center justify-center gap-2"
              >
                <Volume2 className="w-4 h-4 text-blue-600" />
                <span>Listen</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  recognitionSupported
                    ? handleSpeakPractice(currentWord.id, currentWord.word, currentWord.phonetic)
                    : handleSelfCheckPronunciation(currentWord.id)
                }
                className={`flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 ${
                  listeningTargetId === currentWord.id
                    ? 'bg-amber-600 border-amber-600 text-white'
                    : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <Mic className="w-4 h-4" />
                <span>
                  {listeningTargetId === currentWord.id
                    ? 'Listening...'
                    : recognitionSupported
                    ? 'Speak'
                    : 'Self-Check'}
                </span>
              </button>
            </div>
          </div>

          {voiceFeedback[currentWord.id] && (
            <div
              className={`text-xs px-3.5 py-2.5 rounded-xl border ${
                voiceFeedback[currentWord.id].status === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : voiceFeedback[currentWord.id].status === 'retry'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              {voiceFeedback[currentWord.id].message}
            </div>
          )}

          {/* Answer Slots */}
          <div>
            <div className="text-xs font-medium text-slate-500 mb-2">
              Tap tiles below to assemble the word (tap a placed tile to remove):
            </div>
            <div
              className="flex flex-wrap items-center justify-center gap-2.5 min-h-[72px] p-4 rounded-xl bg-slate-50 border border-slate-200"
              dir={language.dir}
            >
              {currentWord.tiles.map((_, slotIdx) => {
                const placedUid = placedTileUids[slotIdx];
                const tile = placedUid ? availableTiles.find((t) => t.uid === placedUid) : null;
                return (
                  <button
                    key={slotIdx}
                    type="button"
                    disabled={!tile || wordStatus === 'correct'}
                    onClick={() => tile && handleRemovePlacedTile(tile.uid)}
                    className={`min-w-[48px] h-12 px-3 rounded-xl text-xl font-bold flex items-center justify-center border-2 transition-all ${
                      tile
                        ? wordStatus === 'correct'
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                          : wordStatus === 'wrong'
                          ? 'bg-red-50 border-red-400 text-red-800'
                          : 'bg-white border-blue-600 text-slate-900 hover:bg-blue-50'
                        : 'bg-white border-dashed border-slate-300 text-slate-300'
                    }`}
                  >
                    {tile ? tile.char : '·'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Available Scrambled Tiles */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {availableTiles.map((tile) => (
              <button
                key={tile.uid}
                type="button"
                disabled={tile.used || wordStatus === 'correct'}
                onClick={() => handlePickTile(tile.uid)}
                dir={language.dir}
                className={`min-w-[50px] h-12 px-3.5 rounded-xl text-xl font-bold border transition-all ${
                  tile.used
                    ? 'bg-slate-100 border-slate-200 text-slate-300 cursor-default'
                    : 'bg-white border-slate-300 text-slate-900 shadow-xs hover:border-blue-600 hover:-translate-y-0.5'
                }`}
              >
                {tile.char}
              </button>
            ))}
          </div>

          {/* Feedback & Action Row */}
          {wordStatus === 'wrong' && (
            <div className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-center">
              Not quite! Tap any placed tile to swap it or hit Reset.
            </div>
          )}

          {wordStatus === 'correct' && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-emerald-800">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span className="text-sm font-semibold">
                  Correct! “{currentWord.word}” means {currentWord.meaning} (+25 XP)
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  playChime('tap');
                  setWordIndex((idx) => (idx + 1) % language.words.length);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <span>Next Word</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-200 gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetWord}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={handleHintWord}
                disabled={wordStatus === 'correct'}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 flex items-center gap-1.5"
              >
                <HelpCircle className="w-3.5 h-3.5 text-amber-600" />
                <span>Hint</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onGoToChallenges}
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-blue-600 hover:bg-blue-50 flex items-center gap-1"
            >
              <span>Try Challenges</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
