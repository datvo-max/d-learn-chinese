import React, { useMemo } from 'react';
import { Flame, Award, Calendar, BarChart3, CheckCircle2, Zap } from 'lucide-react';
import type { CardProgress, DailyStat, QuizStats, VocabItem } from '../types/vocab';
import { addDays, getLocalDateStr } from '../utils/srs';
import { HSK_COLORS, HSK_LEVELS } from '../utils/hskMeta';

interface StatsViewProps {
  vocab: VocabItem[];
  progress: Record<number, CardProgress>;
  dailyStats: Record<string, DailyStat>;
  quizStats: QuizStats;
  streak: { current: number; best: number };
}

export const StatsView: React.FC<StatsViewProps> = ({
  vocab,
  progress,
  dailyStats,
  quizStats,
  streak,
}) => {
  const today = getLocalDateStr();

  const summary = useMemo(() => {
    const progList = Object.values(progress);
    const mastered = progList.filter((p) => p.state === 'mastered').length;
    const reviewing = progList.filter((p) => p.state === 'review').length;
    const learning = progList.filter((p) => p.state === 'learning').length;
    const totalReviews = Object.values(dailyStats).reduce((s, d) => s + d.newLearned + d.reviewed, 0);
    const totalCorrect = Object.values(dailyStats).reduce((s, d) => s + d.correct, 0);
    const totalAttempts = Object.values(dailyStats).reduce((s, d) => s + d.totalAttempts, 0);
    const accuracy = totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : 0;
    return { mastered, reviewing, learning, totalReviews, accuracy };
  }, [progress, dailyStats]);

  // Last 7 days bar chart
  const last7Days = useMemo(() => {
    const arr = [];
    let maxVal = 10;
    for (let i = -6; i <= 0; i++) {
      const dt = addDays(today, i);
      const st = dailyStats[dt];
      const total = st ? st.newLearned + st.reviewed : 0;
      if (total > maxVal) maxVal = total;
      const [, m, d] = dt.split('-');
      arr.push({
        date: dt,
        label: `${d}/${m}`,
        newCount: st?.newLearned ?? 0,
        revCount: st?.reviewed ?? 0,
        total,
      });
    }
    return { arr, maxVal };
  }, [dailyStats, today]);

  // 70-day heatmap (10 weeks)
  const heatmap = useMemo(() => {
    const cells = [];
    for (let i = -69; i <= 0; i++) {
      const dt = addDays(today, i);
      const st = dailyStats[dt];
      const count = st ? st.newLearned + st.reviewed : 0;
      cells.push({ date: dt, count });
    }
    return cells;
  }, [dailyStats, today]);

  // HSK breakdown
  const hskBreakdown = useMemo(() => {
    const map: Record<number, { total: number; mastered: number; learning: number }> = {
      1: { total: 0, mastered: 0, learning: 0 },
      2: { total: 0, mastered: 0, learning: 0 },
      3: { total: 0, mastered: 0, learning: 0 },
      4: { total: 0, mastered: 0, learning: 0 },
      5: { total: 0, mastered: 0, learning: 0 },
      6: { total: 0, mastered: 0, learning: 0 },
      7: { total: 0, mastered: 0, learning: 0 },
    };
    for (const v of vocab) {
      if (!map[v.hsk]) map[v.hsk] = { total: 0, mastered: 0, learning: 0 };
      map[v.hsk].total += 1;
      const p = progress[v.id];
      if (p) {
        if (p.state === 'mastered') map[v.hsk].mastered += 1;
        else if (p.repetitions > 0) map[v.hsk].learning += 1;
      }
    }
    return map;
  }, [vocab, progress]);

  // Upcoming 7-day forecast
  const forecast = useMemo(() => {
    const days = [];
    let maxDue = 5;
    for (let i = 0; i < 7; i++) {
      const dt = addDays(today, i);
      const due = Object.values(progress).filter(
        (p) => p.repetitions > 0 && (i === 0 ? p.dueDate <= dt : p.dueDate === dt)
      ).length;
      if (due > maxDue) maxDue = due;
      const [, m, d] = dt.split('-');
      days.push({
        label: i === 0 ? 'Nay' : i === 1 ? 'Mai' : `${d}/${m}`,
        due,
      });
    }
    return { days, maxDue };
  }, [progress, today]);

  return (
    <div className="space-y-4 pb-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Thành thạo
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900 dark:text-white">
            {summary.mastered}
            <span className="ml-1 text-xs font-semibold text-slate-400">/ {vocab.length}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Đang học/ôn: {summary.learning + summary.reviewing} từ
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Flame className="h-4 w-4 text-amber-500" /> Chuỗi ngày (Streak)
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900 dark:text-white">
            {streak.current} <span className="text-sm font-bold text-slate-500">ngày</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Kỷ lục: {streak.best} ngày
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <BarChart3 className="h-4 w-4 text-teal-500" /> Tổng lượt học & ôn
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900 dark:text-white">
            {summary.totalReviews}
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Award className="h-4 w-4 text-sky-500" /> Tỷ lệ nhớ đúng
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900 dark:text-white">
            {summary.accuracy}%
          </div>
        </div>
      </div>

      {/* 7-Day Activity Bar Chart */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Hoạt động 7 ngày qua</h3>
          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-400" /> Từ mới
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-teal-500" /> Ôn tập
            </span>
          </div>
        </div>
        <div className="mt-4 flex h-36 items-end justify-between gap-2">
          {last7Days.arr.map((d) => {
            const newH = Math.round((d.newCount / last7Days.maxVal) * 100);
            const revH = Math.round((d.revCount / last7Days.maxVal) * 100);
            return (
              <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[10px] font-bold text-slate-500">{d.total > 0 ? d.total : ''}</span>
                <div className="flex h-24 w-full max-w-[28px] flex-col justify-end overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
                  {d.newCount > 0 && (
                    <div className="w-full bg-amber-400" style={{ height: `${Math.max(4, newH)}%` }} />
                  )}
                  {d.revCount > 0 && (
                    <div className="w-full bg-teal-500" style={{ height: `${Math.max(4, revH)}%` }} />
                  )}
                </div>
                <span className="text-[10px] font-medium text-slate-400">{d.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* HSK 3.0 Breakdown */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Tiến độ theo cấp độ HSK 3.0</h3>
        <div className="mt-3 space-y-3">
          {HSK_LEVELS.map((lvl) => {
            const d = hskBreakdown[lvl];
            const mPct = d.total > 0 ? (d.mastered / d.total) * 100 : 0;
            const lPct = d.total > 0 ? (d.learning / d.total) * 100 : 0;
            return (
              <div key={lvl}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    {HSK_COLORS[lvl].label}
                  </span>
                  <span className="font-semibold text-slate-500 dark:text-slate-400">
                    {d.mastered + d.learning} / {d.total}
                  </span>
                </div>
                <div className="mt-1.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="bg-emerald-500 transition-all" style={{ width: `${mPct}%` }} />
                  <div className="bg-amber-400 transition-all" style={{ width: `${lPct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 70-day Heatmap */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
            <Calendar className="h-4 w-4 text-teal-600" /> Nhật ký 70 ngày gần nhất
          </h3>
        </div>
        <div className="mt-3 grid grid-cols-10 gap-1.5">
          {heatmap.map((c) => {
            let color = 'bg-slate-100 dark:bg-slate-800';
            if (c.count >= 40) color = 'bg-teal-600 dark:bg-teal-500';
            else if (c.count >= 20) color = 'bg-teal-400 dark:bg-teal-600';
            else if (c.count >= 1) color = 'bg-teal-200 dark:bg-teal-800';
            return (
              <div
                key={c.date}
                title={`${c.date}: ${c.count} thẻ`}
                className={`aspect-square rounded-md ${color}`}
              />
            );
          })}
        </div>
      </div>

      {/* 7-day Upcoming Review Forecast */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Dự báo lịch ôn tập 7 ngày tới</h3>
        <div className="mt-3 flex h-24 items-end justify-between gap-2">
          {forecast.days.map((d, i) => {
            const h = Math.round((d.due / forecast.maxDue) * 100);
            return (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[10px] font-bold text-slate-500">{d.due > 0 ? d.due : ''}</span>
                <div className="flex h-14 w-full max-w-[26px] items-end overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
                  {d.due > 0 && (
                    <div className="w-full rounded-t-md bg-sky-500" style={{ height: `${Math.max(8, h)}%` }} />
                  )}
                </div>
                <span className="text-[10px] font-medium text-slate-400">{d.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quiz Stats Summary */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
          <Zap className="h-4 w-4 text-amber-500" /> Thành tích Trắc nghiệm
        </h3>
        <div className="mt-3 grid grid-cols-4 gap-2 text-center">
          <div className="rounded-2xl bg-slate-50 p-2.5 dark:bg-slate-800/70">
            <div className="text-base font-black text-teal-600 dark:text-teal-400">
              {quizStats.totalQuizzes}
            </div>
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Số lần</div>
          </div>
          <div className="rounded-2xl bg-slate-50 p-2.5 dark:bg-slate-800/70">
            <div className="text-base font-black text-amber-600 dark:text-amber-400">
              {quizStats.totalPoints}
            </div>
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Điểm</div>
          </div>
          <div className="rounded-2xl bg-slate-50 p-2.5 dark:bg-slate-800/70">
            <div className="text-base font-black text-emerald-600 dark:text-emerald-400">
              {quizStats.totalQuestions > 0
                ? Math.round((quizStats.totalCorrect / quizStats.totalQuestions) * 100)
                : 0}
              %
            </div>
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Đúng</div>
          </div>
          <div className="rounded-2xl bg-slate-50 p-2.5 dark:bg-slate-800/70">
            <div className="text-base font-black text-rose-600 dark:text-rose-400">
              x{quizStats.bestCombo}
            </div>
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Combo</div>
          </div>
        </div>
      </div>
    </div>
  );
};
