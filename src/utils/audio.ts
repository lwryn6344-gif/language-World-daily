// Dual Audio Engine: Web Speech Synthesis (TTS) + Web Audio API Chimes + SpeechRecognition

type ChimeKind = 'tap' | 'flip' | 'success' | 'error' | 'chest' | 'levelup' | 'listen' | 'coin' | 'fireworks';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function playChime(kind: ChimeKind): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const playTone = (
      freq: number,
      startOffset: number,
      duration: number,
      type: OscillatorType = 'sine',
      volume = 0.08
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(volume, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    switch (kind) {
      case 'tap':
        playTone(540, 0, 0.07, 'sine', 0.05);
        break;
      case 'flip':
        playTone(420, 0, 0.08, 'triangle', 0.05);
        playTone(620, 0.04, 0.09, 'triangle', 0.05);
        break;
      case 'listen':
        playTone(587.33, 0, 0.1, 'sine', 0.045);
        playTone(880, 0.06, 0.14, 'sine', 0.045);
        break;
      case 'coin':
        playTone(987.77, 0, 0.08, 'sine', 0.07);
        playTone(1318.51, 0.07, 0.18, 'sine', 0.08);
        break;
      case 'success':
        playTone(523.25, 0, 0.12, 'triangle', 0.08);
        playTone(659.25, 0.08, 0.14, 'triangle', 0.08);
        playTone(783.99, 0.16, 0.22, 'triangle', 0.09);
        break;
      case 'error':
        playTone(260, 0, 0.12, 'sawtooth', 0.04);
        playTone(200, 0.09, 0.16, 'sawtooth', 0.04);
        break;
      case 'chest':
      case 'levelup':
      case 'fireworks':
        playTone(523.25, 0, 0.12, 'triangle', 0.09);
        playTone(659.25, 0.09, 0.12, 'triangle', 0.09);
        playTone(783.99, 0.18, 0.14, 'triangle', 0.09);
        playTone(1046.5, 0.28, 0.35, 'triangle', 0.1);
        if (kind === 'fireworks') {
          playTone(1318.51, 0.42, 0.35, 'sine', 0.08);
        }
        break;
    }
  } catch {
    // Audio fallback is intentionally silent on blocked environments
  }
}

export function isSpeechSynthesisSupported(): boolean {
  try {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  } catch {
    return false;
  }
}

export function speakText(
  text: string,
  bcp47: string,
  callbacks?: { onStart?: () => void; onEnd?: () => void }
): void {
  playChime('listen');

  if (!isSpeechSynthesisSupported()) {
    callbacks?.onStart?.();
    window.setTimeout(() => callbacks?.onEnd?.(), 500);
    return;
  }

  let finished = false;
  let safetyTimer: number | null = null;

  const done = () => {
    if (finished) return;
    finished = true;
    if (safetyTimer !== null) {
      window.clearTimeout(safetyTimer);
    }
    callbacks?.onEnd?.();
  };

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = bcp47;
    utterance.rate = 0.88;
    utterance.pitch = 1.0;

    const voices = synth.getVoices();
    if (voices && voices.length > 0) {
      const exact = voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase());
      const prefix = bcp47.split('-')[0].toLowerCase();
      const partial = voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
      if (exact) utterance.voice = exact;
      else if (partial) utterance.voice = partial;
    }

    utterance.onstart = () => {
      callbacks?.onStart?.();
    };
    utterance.onend = done;
    utterance.onerror = done;

    // Fallback safety timer in case browser SpeechSynthesis hangs without firing onend
    safetyTimer = window.setTimeout(done, 3200);
    callbacks?.onStart?.();
    synth.speak(utterance);
  } catch {
    done();
  }
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  try {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    return win.SpeechRecognition || win.webkitSpeechRecognition || null;
  } catch {
    return null;
  }
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function normalizeForSpeechCompare(input: string): string {
  try {
    return input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}]/gu, '');
  } catch {
    return input.toLowerCase().replace(/[^a-z0-9]/gi, '');
  }
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function evaluatePronunciation(
  transcript: string,
  targetText: string,
  phoneticGuide?: string
): { matched: boolean; score: number } {
  const normSpoken = normalizeForSpeechCompare(transcript);
  const normTarget = normalizeForSpeechCompare(targetText);
  const normPhonetic = phoneticGuide ? normalizeForSpeechCompare(phoneticGuide) : '';

  if (!normSpoken) return { matched: false, score: 0 };
  if (normSpoken === normTarget || (normPhonetic && normSpoken === normPhonetic)) {
    return { matched: true, score: 100 };
  }
  if (
    (normTarget.length >= 1 && normSpoken.includes(normTarget)) ||
    (normSpoken.length >= 2 && normTarget.includes(normSpoken))
  ) {
    return { matched: true, score: 90 };
  }

  const maxLen = Math.max(normSpoken.length, normTarget.length);
  const dist = levenshtein(normSpoken, normTarget);
  const sim = maxLen > 0 ? 1 - dist / maxLen : 0;

  let phoneticSim = 0;
  if (normPhonetic) {
    const pMax = Math.max(normSpoken.length, normPhonetic.length);
    const pDist = levenshtein(normSpoken, normPhonetic);
    phoneticSim = pMax > 0 ? 1 - pDist / pMax : 0;
  }

  const bestSim = Math.max(sim, phoneticSim);
  const score = Math.round(bestSim * 100);
  // Single-character letters in non-Latin scripts often transcribe differently, so give forgiving threshold when spoken clearly
  return { matched: bestSim >= 0.5 || (normTarget.length <= 2 && normSpoken.length > 0 && bestSim >= 0.35), score };
}

export function startVoiceRecognition(
  bcp47: string,
  callbacks: {
    onListeningStart?: () => void;
    onTranscript: (transcript: string, confidence: number) => void;
    onError: (friendlyMessage: string) => void;
    onEnd?: () => void;
  }
): (() => void) | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    callbacks.onError(
      'Voice recognition is not supported in this browser. Try Chrome, Edge, or Safari, or use the Listen & Practice Self-Check mode.'
    );
    callbacks.onEnd?.();
    return null;
  }

  try {
    const recognition = new Ctor();
    recognition.lang = bcp47;
    recognition.interimResults = false;
    recognition.maxAlternatives = 3;
    recognition.continuous = false;

    let gotResult = false;

    recognition.onstart = () => {
      callbacks.onListeningStart?.();
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      gotResult = true;
      const firstResult = event.results?.[0];
      if (!firstResult || firstResult.length === 0) {
        callbacks.onError('Could not catch any speech. Please try speaking closer to your microphone.');
        return;
      }
      const best = firstResult[0];
      callbacks.onTranscript(best.transcript || '', best.confidence || 0.8);
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      const code = event.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        callbacks.onError('Microphone access was blocked. Allow microphone permission in your browser settings to test pronunciation.');
      } else if (code === 'no-speech') {
        callbacks.onError('No voice detected. Tap the microphone and speak clearly.');
      } else if (code === 'network') {
        callbacks.onError('Speech recognition needs an active connection in this browser. You can still use Listen & Self-Check.');
      } else if (code !== 'aborted') {
        callbacks.onError(`Voice check unavailable (${code}). You can continue practicing with Listen mode.`);
      }
    };

    recognition.onend = () => {
      if (!gotResult) {
        // Error handler already notified or user stopped cleanly
      }
      callbacks.onEnd?.();
    };

    recognition.start();

    return () => {
      try {
        recognition.abort();
      } catch {
        // Ignore abort errors
      }
    };
  } catch {
    callbacks.onError('Could not start microphone in this browser environment.');
    callbacks.onEnd?.();
    return null;
  }
}
