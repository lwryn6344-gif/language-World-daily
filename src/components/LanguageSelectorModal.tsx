import React, { useMemo, useState } from 'react';
import { Globe, Search, X, Check } from 'lucide-react';
import { LANGUAGES } from '../data/languages';
import { Continent, UserStore } from '../types/lingua';
import { getLanguageProgress, getLevelInfo } from '../utils/storage';

interface LanguageSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: UserStore;
  onSelectLanguage: (languageId: string) => void;
}

const CONTINENTS: Array<'All' | Continent> = [
  'All',
  'Europe',
  'Asia',
  'Americas',
  'Middle East & Africa',
  'Oceania',
];

export const LanguageSelectorModal: React.FC<LanguageSelectorModalProps> = ({
  isOpen,
  onClose,
  store,
  onSelectLanguage,
}) => {
  const [query, setQuery] = useState('');
  const [continent, setContinent] = useState<'All' | Continent>('All');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return LANGUAGES.filter((lang) => {
      const matchesContinent = continent === 'All' || lang.continent === continent;
      const matchesQuery =
        !q ||
        lang.name.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.continent.toLowerCase().includes(q);
      return matchesContinent && matchesQuery;
    });
  }, [query, continent]);

  const activeStartedCount = useMemo(
    () => Object.values(store.languages).filter((l) => l.xp > 0).length,
    [store.languages]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lang-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200">
          <div>
            <h2 id="lang-modal-title" className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-5 h-5 text-blue-600 shrink-0" />
              <span>Choose Any World Language</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {LANGUAGES.length} languages across 5 continents · {activeStartedCount} active · Progress saved independently
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close language selector"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Continent Filter */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Spanish, Japanese, Arabic, Swahili..."
              className="w-full h-11 pl-10 pr-4 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {CONTINENTS.map((item) => {
              const active = continent === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setContinent(item)}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors min-h-[36px] ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>

        {/* Language Grid */}
        <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.length === 0 ? (
            <div className="col-span-full py-12 text-center text-sm text-slate-500">
              No languages match "{query}". Try another search term or continent.
            </div>
          ) : (
            filtered.map((lang) => {
              const prog = getLanguageProgress(store, lang.id);
              const levelInfo = getLevelInfo(prog.xp);
              const isActive = store.activeLanguageId === lang.id;

              return (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => {
                    onSelectLanguage(lang.id);
                    onClose();
                  }}
                  className={`text-left p-4 rounded-xl border transition-all min-h-[84px] flex items-start justify-between gap-3 ${
                    isActive
                      ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5">
                      <span className="text-2xl leading-none" aria-hidden="true">
                        {lang.flag}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 truncate">
                          {lang.name}
                          {lang.featured ? ' · Featured' : ''}
                        </div>
                        <div className="text-xs text-slate-500 truncate" dir={lang.dir}>
                          {lang.nativeName} · {lang.bcp47}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 text-xs text-slate-600 tabular-nums">
                      {prog.xp > 0 ? (
                        <span>
                          Lvl {levelInfo.level} {levelInfo.tier} · {prog.xp} XP ·{' '}
                          {prog.masteredLetters.length + prog.masteredWords.length}/
                          {lang.letters.length + lang.words.length} mastered
                        </span>
                      ) : (
                        <span className="text-slate-400">{lang.continent} · Ready to start</span>
                      )}
                    </div>
                  </div>

                  {isActive && (
                    <span className="w-6 h-6 rounded-md bg-blue-600 text-white flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
