import React, { useEffect, useState } from 'react';
import {
  Trophy,
  Bell,
  Share2,
  Clock,
  CheckCircle2,
  Lock,
  Copy,
  Check,
} from 'lucide-react';
import { ACHIEVEMENTS } from '../data/achievements';
import { LANGUAGES } from '../data/languages';
import { UserStore } from '../types/lingua';
import {
  getTimeUntilMidnight,
  getTotalXpAcrossAllLanguages,
  isDailyQuotaComplete,
} from '../utils/storage';

interface AchievementsViewProps {
  store: UserStore;
  onToggleReminders: (enabled: boolean) => void;
}

export const AchievementsView: React.FC<AchievementsViewProps> = ({
  store,
  onToggleReminders,
}) => {
  const [midnight, setMidnight] = useState(() => getTimeUntilMidnight().formatted);
  const [reminderFeedback, setReminderFeedback] = useState<string | null>(null);
  const [copiedScorecard, setCopiedScorecard] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      setMidnight(getTimeUntilMidnight().formatted);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const totalXp = getTotalXpAcrossAllLanguages(store);
  const activeLanguagesCount = Object.values(store.languages).filter((l) => l.xp > 0).length;
  const certCount = Object.values(store.languages).filter((l) => l.certificateUnlocked).length;
  const activeLang = LANGUAGES.find((l) => l.id === store.activeLanguageId) || LANGUAGES[0];
  const quotaDone = isDailyQuotaComplete(store.daily);

  const scorecardText = [
    `🌍 LinguaWorld Daily — ${store.daily.date}`,
    `🔥 Streak: ${store.streak} day(s) | ⚡ Total XP: ${totalXp}`,
    `🗣️ Active Languages: ${activeLanguagesCount} | 📜 Certificates: ${certCount}`,
    `🎯 Today's Quota: ${
      store.daily.lettersDone >= 3 ? '🟩' : '⬜'
    } Letters (${Math.min(3, store.daily.lettersDone)}/3) ${
      store.daily.wordsDone >= 3 ? '🟩' : '⬜'
    } Words (${Math.min(3, store.daily.wordsDone)}/3) ${
      store.daily.miniGamesDone >= 1 ? '🟩' : '⬜'
    } Mini-Game (${Math.min(1, store.daily.miniGamesDone)}/1)`,
    `${store.daily.chestClaimed ? '🏆 Daily Treasure Chest Claimed!' : quotaDone ? '🎁 Chest Ready to Claim!' : `📚 Studying ${activeLang.flag} ${activeLang.name}`}`,
  ].join('\n');

  const handleEnableReminders = async () => {
    try {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        onToggleReminders(true);
        setReminderFeedback(
          'Browser notifications are not supported here. Daily reminder preference saved locally!'
        );
        return;
      }

      if (Notification.permission === 'granted') {
        onToggleReminders(true);
        new Notification('LinguaWorld Daily Reminders Active', {
          body: `Keep your ${store.streak}-day streak alive! Complete 3 letters + 3 words today.`,
        });
        setReminderFeedback('Daily reminders enabled! Test notification sent.');
        return;
      }

      if (Notification.permission === 'denied') {
        setReminderFeedback(
          'Notification permission was previously blocked in browser settings. Enable notifications in site settings to receive alerts.'
        );
        return;
      }

      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        onToggleReminders(true);
        new Notification('LinguaWorld Daily', {
          body: 'Daily language practice reminders are now enabled!',
        });
        setReminderFeedback('Daily reminders enabled!');
      } else {
        setReminderFeedback('Notification permission declined. No changes made.');
      }
    } catch {
      onToggleReminders(true);
      setReminderFeedback('Reminder preference saved locally for this browser.');
    }
  };

  const handleCopyScorecard = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(scorecardText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = scorecardText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedScorecard(true);
      window.setTimeout(() => setCopiedScorecard(false), 2400);
    } catch {
      setCopiedScorecard(true);
      window.setTimeout(() => setCopiedScorecard(false), 2400);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            My Achievements · إنجازاتي
          </h1>
          <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
            {store.unlockedAchievements.length} of {ACHIEVEMENTS.length} Trophy Room badges unlocked ·{' '}
            {totalXp} total XP
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 tabular-nums">
          <Clock className="w-4 h-4 text-blue-600 shrink-0" />
          <span>Midnight Reset:</span>
          <span className="font-mono font-bold text-slate-900">{midnight}</span>
        </div>
      </div>

      {/* Retention Controls: Share Scorecard + Daily Reminders */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Shareable Emoji Scorecard */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Share2 className="w-4 h-4 text-blue-600" />
              <span>Shareable Daily Scorecard</span>
            </h2>
            <button
              type="button"
              onClick={handleCopyScorecard}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 flex items-center gap-1.5 transition-colors"
            >
              {copiedScorecard ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copiedScorecard ? 'Copied!' : 'Copy Scorecard'}</span>
            </button>
          </div>
          <pre className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
            {scorecardText}
          </pre>
        </div>

        {/* Daily Reminders & Midnight Countdown */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-600" />
              <span>Daily Streak Reminders</span>
            </h2>
            <p className="text-sm text-slate-600">
              Enable browser reminders so you never miss your daily 3-letter &amp; 3-word quota before the midnight reset.
            </p>
          </div>

          {reminderFeedback && (
            <div className="text-xs px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700">
              {reminderFeedback}
            </div>
          )}

          <button
            type="button"
            onClick={handleEnableReminders}
            className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
              store.remindersEnabled
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            <Bell className="w-4 h-4" />
            <span>
              {store.remindersEnabled ? 'Daily Reminders Enabled (Test Alert)' : 'Enable Daily Reminders'}
            </span>
          </button>
        </div>
      </div>

      {/* Trophy Room Grid */}
      <section aria-label="Trophy Room Badges">
        <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
          <Trophy className="w-5 h-5 text-amber-600" />
          <span>Trophy Room ({store.unlockedAchievements.length}/{ACHIEVEMENTS.length})</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {ACHIEVEMENTS.map((ach) => {
            const unlocked = store.unlockedAchievements.includes(ach.id);
            return (
              <div
                key={ach.id}
                className={`rounded-2xl border p-5 flex items-start gap-4 transition-colors ${
                  unlocked
                    ? 'bg-white border-amber-300'
                    : 'bg-slate-50/70 border-slate-200 opacity-80'
                }`}
              >
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0 border ${
                    unlocked
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-white border-slate-200 grayscale'
                  }`}
                  aria-hidden="true"
                >
                  {ach.icon}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-sm text-slate-900 truncate">{ach.title}</h3>
                    {unlocked ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                  </div>
                  <div className="text-xs text-slate-500">{ach.titleAr}</div>
                  <p className="text-xs text-slate-600 leading-relaxed">{ach.description}</p>
                  <div
                    className={`text-xs font-semibold pt-1 ${
                      unlocked ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  >
                    {unlocked ? 'Unlocked' : 'Locked'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
