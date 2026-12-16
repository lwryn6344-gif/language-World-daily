import React, { useMemo, useState } from 'react';
import { Award, Printer, CheckCircle2, Lock, X, User } from 'lucide-react';
import { LANGUAGES } from '../data/languages';
import { LanguageData, UserStore } from '../types/lingua';
import { getLanguageProgress, getLevelInfo } from '../utils/storage';

interface CertificatesViewProps {
  store: UserStore;
  onUpdateLearnerName: (name: string) => void;
  onSelectLanguageAndLearn: (languageId: string) => void;
}

export const CertificatesView: React.FC<CertificatesViewProps> = ({
  store,
  onUpdateLearnerName,
  onSelectLanguageAndLearn,
}) => {
  const [selectedLangId, setSelectedLangId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'unlocked'>('all');

  const unlockedCount = useMemo(
    () =>
      LANGUAGES.filter((l) => getLanguageProgress(store, l.id).certificateUnlocked).length,
    [store]
  );

  const displayLanguages = useMemo(() => {
    const withProgress = LANGUAGES.map((lang) => ({
      lang,
      prog: getLanguageProgress(store, lang.id),
    }));

    const filtered =
      filterMode === 'unlocked'
        ? withProgress.filter((item) => item.prog.certificateUnlocked)
        : withProgress.filter(
            (item) =>
              item.prog.certificateUnlocked ||
              item.prog.xp > 0 ||
              item.lang.id === store.activeLanguageId
          );

    return filtered.sort((a, b) => {
      if (a.prog.certificateUnlocked !== b.prog.certificateUnlocked) {
        return a.prog.certificateUnlocked ? -1 : 1;
      }
      return b.prog.xp - a.prog.xp;
    });
  }, [store, filterMode]);

  const previewLang: LanguageData | null = useMemo(
    () => LANGUAGES.find((l) => l.id === selectedLangId) || null,
    [selectedLangId]
  );

  const previewProgress = previewLang ? getLanguageProgress(store, previewLang.id) : null;

  return (
    <div className="space-y-6">
      {/* Header & Learner Name */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Certificates &amp; Rewards · الشهادات والجوائز
          </h1>
          <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
            {unlockedCount} Official Certificates unlocked · Master all 6 letters and 6 words (or reach 350 XP Master tier) in any language to unlock.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 h-11">
            <User className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="sr-only">Certificate Holder Name</span>
            <input
              type="text"
              value={store.learnerName}
              onChange={(e) => onUpdateLearnerName(e.target.value)}
              placeholder="Your Name on Certificate"
              maxLength={40}
              className="bg-transparent text-sm font-medium text-slate-900 focus:outline-none w-44"
            />
          </label>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                filterMode === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Active Languages
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('unlocked')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                filterMode === 'unlocked' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Unlocked ({unlockedCount})
            </button>
          </div>
        </div>
      </div>

      {/* Certificates Grid */}
      {displayLanguages.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
          <Award className="w-10 h-10 text-slate-400 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900">No Certificates Unlocked Yet</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Master the 6 letters and 6 words in your chosen language to earn your first printable Official Certificate of Mastery.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {displayLanguages.map(({ lang, prog }) => {
            const levelInfo = getLevelInfo(prog.xp);
            const totalItems = lang.letters.length + lang.words.length;
            const masteredItems = prog.masteredLetters.length + prog.masteredWords.length;
            const pct = Math.min(100, Math.round((masteredItems / totalItems) * 100));

            return (
              <div
                key={lang.id}
                className={`bg-white rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                  prog.certificateUnlocked ? 'border-amber-300' : 'border-slate-200'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="text-3xl leading-none" aria-hidden="true">
                        {lang.flag}
                      </span>
                      <div>
                        <h2 className="font-bold text-base text-slate-900">{lang.name}</h2>
                        <div className="text-xs text-slate-500" dir={lang.dir}>
                          {lang.nativeName} · Level {levelInfo.level} {levelInfo.tier}
                        </div>
                      </div>
                    </div>

                    {prog.certificateUnlocked ? (
                      <CheckCircle2 className="w-5 h-5 text-amber-600 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                  </div>

                  <div className="space-y-1.5 text-xs tabular-nums">
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Mastery Progress</span>
                      <span className="font-semibold text-slate-900">
                        {masteredItems}/{totalItems} ({pct}%) · {prog.xp} XP
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          prog.certificateUnlocked ? 'bg-amber-500' : 'bg-blue-600'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {prog.certificateUnlocked ? (
                  <button
                    type="button"
                    onClick={() => setSelectedLangId(lang.id)}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 flex items-center justify-center gap-2 transition-colors"
                  >
                    <Award className="w-4 h-4" />
                    <span>View &amp; Print Certificate</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelectLanguageAndLearn(lang.id)}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 transition-colors"
                  >
                    Continue {lang.name} ({totalItems - masteredItems} left)
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Interactive Printable Certificate Modal */}
      {previewLang && previewProgress && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cert-title"
        >
          <div className="w-full max-w-3xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
            {/* Modal Controls */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <span className="text-sm font-bold text-slate-900">
                Official Certificate of Mastery
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Certificate</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedLangId(null)}
                  aria-label="Close certificate preview"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Certificate Canvas */}
            <div id="printable-certificate" className="p-6 sm:p-10 bg-white">
              <div className="border-4 border-double border-amber-500 rounded-xl p-6 sm:p-10 text-center space-y-6 bg-slate-50/40">
                <div className="space-y-1">
                  <div className="text-xs font-semibold tracking-widest uppercase text-amber-700">
                    LinguaWorld Daily Academy
                  </div>
                  <h2
                    id="cert-title"
                    className="font-certificate text-2xl sm:text-4xl font-bold text-slate-900"
                  >
                    Certificate of Mastery
                  </h2>
                  <div className="text-xs text-slate-500">شهادة إتقان اللغة</div>
                </div>

                <div className="space-y-2 py-2">
                  <p className="text-sm text-slate-600">This certifies that</p>
                  <div className="font-certificate text-2xl sm:text-3xl font-bold text-blue-700 border-b border-slate-300 inline-block px-8 pb-1">
                    {store.learnerName || 'World Explorer'}
                  </div>
                  <p className="text-sm text-slate-600 pt-2">
                    has successfully demonstrated foundational mastery of
                  </p>
                  <div className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center justify-center gap-2">
                    <span>{previewLang.flag}</span>
                    <span>{previewLang.name}</span>
                    <span className="text-slate-500 font-normal" dir={previewLang.dir}>
                      ({previewLang.nativeName})
                    </span>
                  </div>
                </div>

                {/* Gold Seal & Verification Footer */}
                <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-6">
                  <div className="text-left text-xs text-slate-600 space-y-1 tabular-nums">
                    <div>
                      Completion Date:{' '}
                      <span className="font-semibold text-slate-900">
                        {previewProgress.certificateDate || new Date().toISOString().slice(0, 10)}
                      </span>
                    </div>
                    <div>
                      Total Earned:{' '}
                      <span className="font-semibold text-slate-900">
                        {previewProgress.xp} XP · Level {getLevelInfo(previewProgress.xp).level}{' '}
                        {getLevelInfo(previewProgress.xp).tier}
                      </span>
                    </div>
                  </div>

                  {/* Official SVG Gold Seal */}
                  <svg
                    width="88"
                    height="88"
                    viewBox="0 0 88 88"
                    aria-label="Official Gold Mastery Seal"
                    className="shrink-0"
                  >
                    <circle cx="44" cy="44" r="38" fill="#FEF3C7" stroke="#D97706" strokeWidth="3" />
                    <circle
                      cx="44"
                      cy="44"
                      r="30"
                      fill="none"
                      stroke="#B45309"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                    />
                    <text
                      x="44"
                      y="39"
                      textAnchor="middle"
                      fill="#92400E"
                      fontSize="9"
                      fontWeight="bold"
                    >
                      OFFICIAL
                    </text>
                    <text
                      x="44"
                      y="52"
                      textAnchor="middle"
                      fill="#B45309"
                      fontSize="11"
                      fontWeight="bold"
                    >
                      MASTER
                    </text>
                  </svg>

                  <div className="text-right text-xs text-slate-600 space-y-1 tabular-nums">
                    <div>Certificate ID</div>
                    <div className="font-mono font-semibold text-slate-900">
                      LW-{previewLang.id.slice(0, 3).toUpperCase()}-{previewProgress.xp}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
