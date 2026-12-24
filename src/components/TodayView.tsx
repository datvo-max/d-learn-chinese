import React, { useMemo } from 'react';
import { Flame, Play, Sparkles, Trophy, BookOpen, RefreshCw, Zap, HelpCircle, ChevronRight, Cloud, Compass } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CardProgress, CloudSyncStatus, DailyStat, HskFilterLevel, UserSettings, VocabItem } from '../types/vocab';
import { formatHskBadge, HSK_COLORS, HSK_LEVELS } from '../utils/hskMeta';

interface TodayViewProps {
  vocab: VocabItem[];
  progress: Record<number, CardProgress>;
  todayStat: DailyStat;
  streak: { current: number; best: number };
  settings: UserSettings;
  dueCount: number;
  newRemainingToday: number;
  eligibleNewCount: number;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onStartStudy: (mode: 'flashcard' | 'quiz') => void;
  onStartExtraStudy: (count: number) => void;
  onOpenGuide: () => void;
  onOpenRoadmap: () => void;
  storyDoneCount: number;
  storyTotalCount: number;
  user: User | null;
  cloudStatus: CloudSyncStatus;
  deviceCount: number;
  onOpenAccountSettings: () => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  vocab,
  progress,
  todayStat,
  streak,
  settings,
  dueCount,
  newRemainingToday,
  eligibleNewCount,
  onUpdateSettings,
  onStartStudy,
  onStartExtraStudy,
  onOpenGuide,
  onOpenRoadmap,
  storyDoneCount,
  storyTotalCount,
  user,
  cloudStatus,
  deviceCount,
  onOpenAccountSettings,
}) => {
  const { learnedTotal, masteredTotal, levelStats, coreTotal, coreLearned, coreMastered } = useMemo(() => {
    const stats: Record<number, { total: number; learned: number; mastered: number; learningOnly: number }> = {
      1: { total: 0, learned: 0, mastered: 0, learningOnly: 0 },
      2: { total: 0, learned: 0, mastered: 0, learningOnly: 0 },
      3: { total: 0, learned: 0, mastered: 0, learningOnly: 0 },
      4: { total: 0, learned: 0, mastered: 0, learningOnly: 0 },
      5: { total: 0, learned: 0, mastered: 0, learningOnly: 0 },
      6: { total: 0, learned: 0, mastered: 0, learningOnly: 0 },
      7: { total: 0, learned: 0, mastered: 0, learningOnly: 0 },
    };
    let learned = 0;
    let mastered = 0;
    let cTotal = 0;
    let cLearned = 0;
    let cMastered = 0;

    for (const v of vocab) {
      const bucket = stats[v.hsk] || (stats[v.hsk] = { total: 0, learned: 0, mastered: 0, learningOnly: 0 });
      bucket.total += 1;
      if (v.hsk <= 6) cTotal += 1;

      const p = progress[v.id];
      if (p && p.repetitions > 0) {
        learned += 1;
        bucket.learned += 1;
        if (v.hsk <= 6) cLearned += 1;
        if (p.state === 'mastered') {
          mastered += 1;
          bucket.mastered += 1;
          if (v.hsk <= 6) cMastered += 1;
        } else {
          bucket.learningOnly += 1;
        }
      }
    }

    return {
      learnedTotal: learned,
      masteredTotal: mastered,
      levelStats: stats,
      coreTotal: cTotal,
      coreLearned: cLearned,
      coreMastered: cMastered,
    };
  }, [vocab, progress]);

  const totalVocab = vocab.length;
  const activeFilterStat = settings.hskFilter !== 0 ? levelStats[settings.hskFilter] : null;
  const primaryTitle = activeFilterStat
    ? `Tiến độ ${formatHskBadge(settings.hskFilter)}`
    : `Tiến độ HSK 1–6 cốt lõi`;
  const primaryLearned = activeFilterStat ? activeFilterStat.learned : coreLearned;
  const primaryMastered = activeFilterStat ? activeFilterStat.mastered : coreMastered;
  const primaryTotal = activeFilterStat ? activeFilterStat.total : coreTotal;
  const primaryPct = primaryTotal > 0 ? Math.round((primaryLearned / primaryTotal) * 100) : 0;
  const primaryMasteredPct = primaryTotal > 0 ? (primaryMastered / primaryTotal) * 100 : 0;
  const primaryLearningPct = primaryTotal > 0 ? ((primaryLearned - primaryMastered) / primaryTotal) * 100 : 0;

  const newGoalPct = Math.min(100, Math.round((todayStat.newLearned / Math.max(1, settings.dailyNewGoal)) * 100));
  const totalDueInDay = dueCount + todayStat.reviewed;
  const reviewPct = totalDueInDay > 0 ? Math.min(100, Math.round((todayStat.reviewed / totalDueInDay) * 100)) : 100;

  const totalQueueCount = dueCount + newRemainingToday;
  const dailyGoalReached = todayStat.newLearned >= settings.dailyNewGoal;

  let heroTitle = '';
  let heroSubtitle = '';
  if (totalQueueCount === 0) {
    if (eligibleNewCount === 0 && dueCount === 0) {
      heroTitle = 'Đã học hết nhóm từ này!';
      heroSubtitle = 'Bạn đã hoàn thành toàn bộ từ vựng trong bộ lọc hiện tại.';
    } else {
      heroTitle = 'Hoàn thành xuất sắc!';
      heroSubtitle = `Đã đạt chỉ tiêu hôm nay (${todayStat.newLearned} từ mới · ${todayStat.reviewed} từ ôn).`;
    }
  } else if (dailyGoalReached && dueCount === 0) {
    heroTitle = `Đã đạt chỉ tiêu! Còn ${newRemainingToday} thẻ học thêm`;
    heroSubtitle = `Hôm nay đã học ${todayStat.newLearned} từ mới · đang học thêm`;
  } else {
    heroTitle = `Còn ${totalQueueCount} thẻ chờ bạn`;
    heroSubtitle = `${dueCount} từ đến hạn ôn · ${newRemainingToday} từ mới`;
  }

  return (
    <div className="space-y-4 pb-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-700 via-teal-600 to-emerald-600 p-5 text-white shadow-lg shadow-teal-900/15">
        <div className="absolute -right-8 -top-8 h-36 w-36 rounded-full bg-white/10 blur-2xl" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-100/90">
              Mục tiêu hôm nay
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight">
              {heroTitle}
            </h1>
            <p className="mt-1 text-sm text-teal-50/90">
              {heroSubtitle}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-center rounded-2xl bg-white/15 px-3 py-2 backdrop-blur-sm">
            <div className="flex items-center gap-1 text-amber-300">
              <Flame className="h-5 w-5 fill-amber-300" />
              <span className="text-xl font-extrabold text-white">{streak.current}</span>
            </div>
            <span className="text-[10px] font-medium text-teal-50">Chuỗi ngày</span>
          </div>
        </div>

        {/* Daily Progress Bars */}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-black/15 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1 font-medium text-teal-50">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" /> Từ mới
              </span>
              <span className="font-bold">
                {todayStat.newLearned}/{settings.dailyNewGoal}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-amber-300 transition-all duration-500"
                style={{ width: `${newGoalPct}%` }}
              />
            </div>
          </div>

          <div className="rounded-2xl bg-black/15 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1 font-medium text-teal-50">
                <RefreshCw className="h-3.5 w-3.5 text-emerald-200" /> Ôn tập SM-2
              </span>
              <span className="font-bold">
                {todayStat.reviewed}/{totalDueInDay}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-emerald-200 transition-all duration-500"
                style={{ width: `${reviewPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Primary Action Buttons */}
        <div className="mt-5 flex gap-2.5">
          <button
            onClick={() =>
              totalQueueCount > 0 ? onStartStudy('flashcard') : onStartExtraStudy(10)
            }
            disabled={totalQueueCount === 0 && eligibleNewCount === 0}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-white px-4 py-3.5 text-sm font-bold text-teal-800 shadow-md transition active:scale-[0.98] disabled:opacity-60"
          >
            <Play className="h-4 w-4 fill-teal-800" />
            {totalQueueCount > 0
              ? dailyGoalReached && dueCount === 0
                ? 'Tiếp tục học thêm'
                : 'Bắt đầu học thẻ'
              : 'Học thêm 10 từ mới'}
          </button>
          <button
            onClick={() => onStartStudy('quiz')}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-teal-900/40 px-4 py-3.5 text-sm font-semibold text-white ring-1 ring-white/25 transition active:scale-[0.98]"
            title="Trắc nghiệm nhanh"
          >
            <Zap className="h-4 w-4 text-amber-300" />
            Trắc nghiệm
          </button>
        </div>
      </div>

      {/* Multi-Bar Mastery Card */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {primaryTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {primaryLearned.toLocaleString('vi-VN')} / {primaryTotal.toLocaleString('vi-VN')} từ · Thành thạo {primaryMastered.toLocaleString('vi-VN')}
              </p>
            </div>
          </div>
          <span className="text-lg font-extrabold text-teal-600 dark:text-teal-400">
            {primaryPct}%
          </span>
        </div>

        {/* Primary Highlight Bar (Selected HSK or Core HSK 1-6) */}
        <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          {primaryMasteredPct > 0 && (
            <div
              className="h-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${Math.max(primaryMasteredPct, 2)}%` }}
            />
          )}
          {primaryLearningPct > 0 && (
            <div
              className="h-full bg-amber-400 transition-all duration-500"
              style={{ width: `${Math.max(primaryLearningPct, 2)}%` }}
            />
          )}
        </div>

        {/* Detailed Progress Bars per HSK Level */}
        <div className="mt-3.5 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          {HSK_LEVELS.map((lvl) => {
            const st = levelStats[lvl];
            const pct = st.total > 0 ? Math.round((st.learned / st.total) * 100) : 0;
            const mPct = st.total > 0 ? (st.mastered / st.total) * 100 : 0;
            const lPct = st.total > 0 ? (st.learningOnly / st.total) * 100 : 0;
            const isSelected = settings.hskFilter === lvl;

            return (
              <button
                type="button"
                key={lvl}
                onClick={() =>
                  onUpdateSettings({ hskFilter: isSelected ? 0 : (lvl as HskFilterLevel) })
                }
                className={`${lvl === 7 ? 'col-span-2 ' : ''}rounded-2xl border p-2.5 text-left transition active:scale-[0.99] ${
                  isSelected
                    ? 'border-teal-500 bg-teal-50/70 dark:border-teal-600 dark:bg-teal-950/35'
                    : 'border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="font-extrabold text-slate-800 dark:text-slate-100">
                    {formatHskBadge(lvl)}
                  </span>
                  <span className="font-semibold text-slate-500 dark:text-slate-400">
                    {st.learned}/{st.total.toLocaleString('vi-VN')} ({pct}%)
                  </span>
                </div>
                <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-700">
                  {mPct > 0 && (
                    <div
                      className="h-full bg-emerald-500 transition-all duration-500"
                      style={{ width: `${Math.max(mPct, 3)}%` }}
                    />
                  )}
                  {lPct > 0 && (
                    <div
                      className={`h-full transition-all duration-500 ${HSK_COLORS[lvl].bar}`}
                      style={{ width: `${Math.max(lPct, 3)}%` }}
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Legend + Total 1-9 Footer */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> Thành thạo ({masteredTotal})
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-400" /> Đang học ({learnedTotal - masteredTotal})
            </span>
          </div>
          <span className="font-semibold">
            Tổng HSK 1–9: {learnedTotal.toLocaleString('vi-VN')}/{totalVocab.toLocaleString('vi-VN')}
          </span>
        </div>
      </div>

      {/* Quick Study Order & HSK Filter */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <BookOpen className="h-4 w-4 text-teal-600 dark:text-teal-400" />
          Lộ trình & Bộ lọc học từ mới
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            onClick={() => onUpdateSettings({ studyOrder: 'hsk' })}
            className={`rounded-2xl border px-3 py-2.5 text-left transition ${
              settings.studyOrder === 'hsk'
                ? 'border-teal-500 bg-teal-50 text-teal-900 dark:bg-teal-950/50 dark:text-teal-200'
                : 'border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
            }`}
          >
            <div className="text-xs font-bold">HSK 1 → HSK 9</div>
            <div className="mt-0.5 text-[11px] opacity-80">Chuẩn HSK 3.0</div>
          </button>
          <button
            onClick={() => onUpdateSettings({ studyOrder: 'pdf' })}
            className={`rounded-2xl border px-3 py-2.5 text-left transition ${
              settings.studyOrder === 'pdf'
                ? 'border-teal-500 bg-teal-50 text-teal-900 dark:bg-teal-950/50 dark:text-teal-200'
                : 'border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
            }`}
          >
            <div className="text-xs font-bold">STT 1 → {vocab.length.toLocaleString('vi-VN')}</div>
            <div className="mt-0.5 text-[11px] opacity-80">Thứ tự kho từ gốc</div>
          </button>
        </div>

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          <button
            onClick={() => onUpdateSettings({ hskFilter: 0 })}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              settings.hskFilter === 0
                ? 'border-teal-600 bg-teal-600 text-white'
                : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            Tất cả HSK
          </button>
          {HSK_LEVELS.map((lvl) => (
            <button
              key={lvl}
              onClick={() => onUpdateSettings({ hskFilter: lvl as HskFilterLevel })}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                settings.hskFilter === lvl
                  ? 'border-teal-600 bg-teal-600 text-white'
                  : HSK_COLORS[lvl].badge
              }`}
            >
              {formatHskBadge(lvl)}
            </button>
          ))}
        </div>
      </div>

      {/* Story Roadmap Shortcut Card */}
      <button
        onClick={onOpenRoadmap}
        className="flex w-full items-center justify-between gap-3 rounded-3xl border border-indigo-200/80 bg-indigo-50/70 p-4 text-left shadow-xs transition active:scale-[0.99] dark:border-indigo-900/60 dark:bg-indigo-950/30"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold text-indigo-950 dark:text-indigo-200">
              Lộ trình học qua câu chuyện đời sống
            </div>
            <div className="mt-0.5 text-xs text-indigo-700/90 dark:text-indigo-300/80">
              {storyDoneCount}/{storyTotalCount} bài · 80% chuyện thực tế, 20% hội thoại & điền từ
            </div>
          </div>
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
      </button>

      {/* Guide & Study Principles Card */}
      <button
        onClick={onOpenGuide}
        className="flex w-full items-center justify-between gap-3 rounded-3xl border border-teal-200/80 bg-teal-50/70 p-4 text-left shadow-xs transition active:scale-[0.99] dark:border-teal-900/60 dark:bg-teal-950/30"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-white">
            <HelpCircle className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold text-teal-900 dark:text-teal-200">
              Hướng dẫn & Nguyên tắc học SM-2
            </div>
            <div className="mt-0.5 text-xs text-teal-700/90 dark:text-teal-300/80">
              Cách dùng 4 nút Dễ/Tốt/Khó/Quên & mẹo ghi nhớ kho HSK 3.0
            </div>
          </div>
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-teal-600 dark:text-teal-400" />
      </button>

      {/* Google Sync Status Strip */}
      <button
        onClick={onOpenAccountSettings}
        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-left shadow-xs transition active:scale-[0.99] dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Cloud className={`h-4 w-4 shrink-0 ${user ? 'text-teal-600 dark:text-teal-400' : 'text-slate-400'}`} />
          <div className="min-w-0 truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
            {user
              ? `Google Sync: ${user.email} (${deviceCount}/3 máy)`
              : cloudStatus === 'unconfigured'
              ? 'Lưu cục bộ trên IndexedDB (chưa cấu hình Cloud)'
              : 'Đăng nhập Google để đồng bộ tiến trình (tối đa 3 máy)'}
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
      </button>
    </div>
  );
};
