import React, { useEffect, useMemo, useState } from 'react';
import {
  Volume2,
  CheckCircle2,
  RotateCcw,
  ChevronRight,
  Trophy,
  Flame,
  SlidersHorizontal,
  Play,
  History,
  Sparkles,
  BookOpen,
  Flag,
} from 'lucide-react';
import type {
  CardProgress,
  HskFilterLevel,
  QuizAttempt,
  QuizQuestionType,
  QuizSource,
  QuizStats,
  UserSettings,
  VocabItem,
} from '../types/vocab';
import { formatHskBadge, HSK_COLORS, HSK_LEVELS } from '../utils/hskMeta';
import { speakChinese } from '../utils/speech';
import { addDays, getLocalDateStr } from '../utils/srs';

interface QuizViewProps {
  allVocab: VocabItem[];
  queue: VocabItem[];
  progress: Record<number, CardProgress>;
  settings: UserSettings;
  quizStats: QuizStats;
  today?: string;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onRecordQuizAttempt: (attempt: QuizAttempt) => void;
  onStudyWord: (word: VocabItem) => void;
  onOpenFeedback: (word: VocabItem) => void;
}

interface QuizQuestion {
  target: VocabItem;
  options: VocabItem[];
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const SOURCE_LABELS: Record<QuizSource, string> = {
  recent: 'Từ mới học',
  learned: 'Từ đã học',
  new: 'Từ chưa học',
  due: 'Phiên hôm nay',
  all: 'Toàn bộ kho HSK 3.0',
};

const TYPE_LABELS: Record<QuizQuestionType, string> = {
  hanzi_to_vi: 'Chữ Hán → Nghĩa Việt',
  vi_to_hanzi: 'Nghĩa Việt → Chữ Hán',
  audio_to_vi: 'Nghe phát âm → Nghĩa Việt',
};

export const QuizView: React.FC<QuizViewProps> = ({
  allVocab,
  queue,
  progress,
  settings,
  quizStats,
  today: todayProp,
  onUpdateSettings,
  onRecordQuizAttempt,
  onStudyWord,
  onOpenFeedback,
}) => {
  const todayStr = todayProp || getLocalDateStr();

  const learnedCount = useMemo(
    () => allVocab.filter((v) => (progress[v.id]?.repetitions ?? 0) > 0).length,
    [allVocab, progress]
  );

  // Full today session = remaining unstudied queue + words already studied/reviewed today
  const todaySessionPool = useMemo(() => {
    const seen = new Set<number>();
    const result: VocabItem[] = [];
    for (const item of queue) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        result.push(item);
      }
    }
    for (const item of allVocab) {
      if (!seen.has(item.id) && progress[item.id]?.lastReviewed === todayStr) {
        seen.add(item.id);
        result.push(item);
      }
    }
    return result;
  }, [queue, allVocab, progress, todayStr]);

  // Recently learned or reviewed words (last 3 days -> 7 days -> latest 30 studied words)
  const recentPool = useMemo(() => {
    const studied = allVocab
      .filter((v) => Boolean(progress[v.id]?.lastReviewed))
      .sort((a, b) =>
        (progress[b.id]?.lastReviewed || '').localeCompare(progress[a.id]?.lastReviewed || '') ||
        a.id - b.id
      );
    if (studied.length === 0) return [];

    const threeDaysAgo = addDays(todayStr, -2);
    const last3Days = studied.filter((v) => (progress[v.id]?.lastReviewed || '') >= threeDaysAgo);
    if (last3Days.length >= 4) return last3Days;

    const sevenDaysAgo = addDays(todayStr, -6);
    const last7Days = studied.filter((v) => (progress[v.id]?.lastReviewed || '') >= sevenDaysAgo);
    if (last7Days.length >= 4) return last7Days;

    return studied.slice(0, 30);
  }, [allVocab, progress, todayStr]);

  // Synced quiz preferences with smart initial fallback
  const source: QuizSource =
    settings.quizSource ||
    (recentPool.length >= 4
      ? 'recent'
      : learnedCount >= 4
      ? 'learned'
      : todaySessionPool.length >= 4
      ? 'due'
      : 'all');
  const hskFilter: HskFilterLevel = settings.quizHskFilter ?? settings.hskFilter;
  const questionType: QuizQuestionType = settings.quizQuestionType || 'hanzi_to_vi';
  const questionCount: number = settings.quizQuestionCount || 10;

  const setSource = (val: QuizSource) => onUpdateSettings({ quizSource: val });
  const setHskFilter = (val: HskFilterLevel) => onUpdateSettings({ quizHskFilter: val });
  const setQuestionType = (val: QuizQuestionType) => onUpdateSettings({ quizQuestionType: val });
  const setQuestionCount = (val: number) => onUpdateSettings({ quizQuestionCount: val });

  const [phase, setPhase] = useState<'setup' | 'playing' | 'result'>('setup');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [points, setPoints] = useState(0);
  const [combo, setCombo] = useState(0);
  const [bestRunCombo, setBestRunCombo] = useState(0);
  const [lastGain, setLastGain] = useState<number | null>(null);
  const [wrongWords, setWrongWords] = useState<VocabItem[]>([]);

  // Compute eligible candidate pool for current setup options
  const candidatePool = useMemo(() => {
    let base: VocabItem[] = [];
    if (source === 'recent') {
      base = recentPool;
    } else if (source === 'learned') {
      base = allVocab.filter((v) => (progress[v.id]?.repetitions ?? 0) > 0);
    } else if (source === 'new') {
      base = allVocab.filter((v) => !progress[v.id] || progress[v.id].repetitions === 0);
    } else if (source === 'due') {
      base = todaySessionPool;
    } else {
      base = allVocab;
    }
    if (hskFilter !== 0 && source !== 'due') {
      base = base.filter((v) => v.hsk === hskFilter);
    } else if (hskFilter !== 0 && source === 'due') {
      const filteredDue = base.filter((v) => v.hsk === hskFilter);
      if (filteredDue.length >= 4) base = filteredDue;
    }
    return base;
  }, [allVocab, progress, recentPool, todaySessionPool, source, hskFilter]);

  const buildQuestions = (pool: VocabItem[], count: number): QuizQuestion[] => {
    const picked = shuffleArray(pool).slice(0, Math.min(count, pool.length));
    return picked.map((target) => {
      const sameHsk = allVocab.filter(
        (v) => v.id !== target.id && v.hsk === target.hsk && v.meaning !== target.meaning
      );
      const fallbackPool =
        sameHsk.length >= 15
          ? sameHsk
          : allVocab.filter((v) => v.id !== target.id && v.meaning !== target.meaning);

      const distractors: VocabItem[] = [];
      const usedIds = new Set<number>([target.id]);
      const usedMeanings = new Set<string>([target.meaning]);
      let guard = 0;
      while (distractors.length < 3 && guard < 120) {
        guard += 1;
        const cand = fallbackPool[Math.floor(Math.random() * fallbackPool.length)];
        if (cand && !usedIds.has(cand.id) && !usedMeanings.has(cand.meaning)) {
          usedIds.add(cand.id);
          usedMeanings.add(cand.meaning);
          distractors.push(cand);
        }
      }
      return {
        target,
        options: shuffleArray([target, ...distractors]),
      };
    });
  };

  const startQuiz = () => {
    if (candidatePool.length < 4) return;
    const built = buildQuestions(candidatePool, questionCount);
    setQuestions(built);
    setQuizIndex(0);
    setSelectedId(null);
    setCorrectCount(0);
    setPoints(0);
    setCombo(0);
    setBestRunCombo(0);
    setLastGain(null);
    setWrongWords([]);
    setPhase('playing');
  };

  const currentQ = questions[quizIndex];

  // Auto-speak on question change (and always speak on audio_to_vi!)
  useEffect(() => {
    if (phase !== 'playing' || !currentQ) return;
    if (questionType === 'audio_to_vi') {
      speakChinese(currentQ.target.hanzi, settings.speechRate, { userInitiated: false });
    } else if (questionType === 'hanzi_to_vi' && settings.autoSpeak) {
      speakChinese(currentQ.target.hanzi, settings.speechRate, { userInitiated: false });
    }
  }, [phase, quizIndex, currentQ, questionType, settings.autoSpeak, settings.speechRate]);

  const handleSelectOption = (opt: VocabItem) => {
    if (selectedId !== null || !currentQ) return;
    setSelectedId(opt.id);
    const isCorrect = opt.id === currentQ.target.id;

    if (isCorrect) {
      const nextCombo = combo + 1;
      const bonus = Math.min(10, (nextCombo - 1) * 2);
      const earned = 10 + bonus;
      setCombo(nextCombo);
      setBestRunCombo((b) => Math.max(b, nextCombo));
      setCorrectCount((c) => c + 1);
      setPoints((p) => p + earned);
      setLastGain(earned);
    } else {
      setCombo(0);
      setLastGain(0);
      setWrongWords((prev) =>
        prev.some((w) => w.id === currentQ.target.id) ? prev : [...prev, currentQ.target]
      );
    }

    if (questionType === 'vi_to_hanzi' && settings.autoSpeak) {
      speakChinese(currentQ.target.hanzi, settings.speechRate, { userInitiated: true });
    }
  };

  const handleNextQuestion = () => {
    if (quizIndex + 1 >= questions.length) {
      const attempt: QuizAttempt = {
        id: `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        date: getLocalDateStr(),
        timestamp: Date.now(),
        source,
        hskFilter,
        questionType,
        score: correctCount,
        total: questions.length,
        points,
        bestCombo: bestRunCombo,
      };
      onRecordQuizAttempt(attempt);
      setPhase('result');
    } else {
      setQuizIndex((i) => i + 1);
      setSelectedId(null);
      setLastGain(null);
    }
  };

  const accuracyPct =
    quizStats.totalQuestions > 0
      ? Math.round((quizStats.totalCorrect / quizStats.totalQuestions) * 100)
      : 0;

  // SETUP SCREEN
  if (phase === 'setup') {
    const newCount = allVocab.filter(
      (v) => !progress[v.id] || progress[v.id].repetitions === 0
    ).length;

    return (
      <div className="space-y-4 pb-6">
        {/* Quiz Lifetime Scoreboard */}
        <div className="grid grid-cols-4 gap-2">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-2.5 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="text-lg font-black text-teal-600 dark:text-teal-400">
              {quizStats.totalQuizzes}
            </div>
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              Lần làm
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-2.5 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="text-lg font-black text-amber-600 dark:text-amber-400">
              {quizStats.totalPoints}
            </div>
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              Tổng điểm
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-2.5 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="text-lg font-black text-emerald-600 dark:text-emerald-400">
              {accuracyPct}%
            </div>
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              Đúng
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-2.5 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="text-lg font-black text-rose-600 dark:text-rose-400">
              {quizStats.bestCombo}
            </div>
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              Combo
            </div>
          </div>
        </div>

        {/* Quiz Configuration */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
            <SlidersHorizontal className="h-4 w-4 text-teal-600" />
            Tùy chọn bài trắc nghiệm
          </div>

          {/* Vocabulary Source */}
          <div className="mt-3">
            <div className="mb-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
              1. Chọn nguồn từ vựng
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'recent', title: 'Từ mới học', sub: `${recentPool.length} từ · vừa học/ôn`, span: false },
                  { id: 'due', title: 'Phiên hôm nay', sub: `${todaySessionPool.length} từ trong ngày`, span: false },
                  { id: 'learned', title: 'Từ đã học', sub: `${learnedCount} từ`, span: false },
                  { id: 'new', title: 'Từ chưa học', sub: `${newCount} từ`, span: false },
                  { id: 'all', title: 'Toàn bộ kho', sub: `${allVocab.length.toLocaleString('vi-VN')} từ ngẫu nhiên HSK 1-9`, span: true },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  onClick={() => setSource(item.id)}
                  className={`${item.span ? 'col-span-2 ' : ''}rounded-2xl border px-3 py-2.5 text-left transition ${
                    source === item.id
                      ? 'border-teal-600 bg-teal-50 text-teal-900 dark:bg-teal-950/60 dark:text-teal-200'
                      : 'border-slate-200 text-slate-700 dark:border-slate-800 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold">{item.title}</div>
                  <div className="text-[11px] opacity-75">{item.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* HSK Level */}
          <div className="mt-3">
            <div className="mb-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
              2. Cấp độ HSK ({candidatePool.length} từ khả dụng)
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {[0, ...HSK_LEVELS].map((lvl) => (
                <button
                  key={lvl}
                  onClick={() => setHskFilter(lvl as HskFilterLevel)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    hskFilter === lvl
                      ? 'border-teal-600 bg-teal-600 text-white'
                      : lvl === 0
                      ? 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      : HSK_COLORS[lvl].badge
                  }`}
                >
                  {lvl === 0 ? 'Tất cả' : formatHskBadge(lvl)}
                </button>
              ))}
            </div>
          </div>

          {/* Question Type */}
          <div className="mt-3">
            <div className="mb-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
              3. Hình thức kiểm tra
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {(Object.keys(TYPE_LABELS) as QuizQuestionType[]).map((qt) => (
                <button
                  key={qt}
                  onClick={() => setQuestionType(qt)}
                  className={`rounded-2xl border px-3 py-2 text-left text-xs font-bold transition ${
                    questionType === qt
                      ? 'border-teal-600 bg-teal-50 text-teal-900 dark:bg-teal-950/60 dark:text-teal-200'
                      : 'border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-300'
                  }`}
                >
                  {TYPE_LABELS[qt]}
                </button>
              ))}
            </div>
          </div>

          {/* Question Count */}
          <div className="mt-3">
            <div className="mb-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
              4. Số câu hỏi mỗi lượt
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[10, 20, 30, 50].map((cnt) => (
                <button
                  key={cnt}
                  onClick={() => setQuestionCount(cnt)}
                  className={`rounded-xl border py-2 text-xs font-extrabold transition ${
                    questionCount === cnt
                      ? 'border-teal-600 bg-teal-600 text-white'
                      : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {cnt} câu
                </button>
              ))}
            </div>
          </div>

          {candidatePool.length < 4 && (
            <div className="mt-3 rounded-2xl bg-amber-50 p-3 text-xs font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
              Nhóm từ bạn chọn hiện có {candidatePool.length} từ (cần tối thiểu 4 từ để tạo 4 đáp án). Hãy chọn "Từ chưa học", "Toàn bộ kho" hoặc bỏ lọc HSK.
            </div>
          )}

          <button
            disabled={candidatePool.length < 4}
            onClick={startQuiz}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 py-3.5 text-sm font-extrabold text-white shadow-md shadow-teal-600/20 transition active:scale-[0.98] disabled:opacity-45"
          >
            <Play className="h-4 w-4 fill-white" />
            Bắt đầu ({Math.min(questionCount, candidatePool.length)} câu ngẫu nhiên)
          </button>
        </div>

        {/* Recent Quiz History */}
        {quizStats.history.length > 0 && (
          <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              <History className="h-4 w-4 text-teal-600" /> Lịch sử làm bài gần đây
            </h3>
            <div className="mt-2.5 space-y-2">
              {quizStats.history.slice(0, 5).map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between rounded-2xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/70"
                >
                  <div>
                    <div className="font-bold text-slate-800 dark:text-slate-100">
                      {SOURCE_LABELS[h.source]}
                      {h.hskFilter ? ` · ${formatHskBadge(h.hskFilter, true)}` : ''}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {new Date(h.timestamp).toLocaleString('vi-VN', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {TYPE_LABELS[h.questionType]}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-extrabold text-teal-700 dark:text-teal-400">
                      {h.score}/{h.total} câu
                    </div>
                    <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                      +{h.points} điểm
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // RESULT SCREEN
  if (phase === 'result') {
    const pct = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
    return (
      <div className="space-y-4 pb-6">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
            <Trophy className="h-8 w-8" />
          </div>
          <h2 className="mt-3 text-xl font-extrabold text-slate-900 dark:text-white">
            {pct >= 80 ? 'Xuất sắc!' : pct >= 50 ? 'Làm tốt lắm!' : 'Cố gắng thêm nhé!'}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Lần làm bài thứ <strong>#{quizStats.totalQuizzes}</strong> · {SOURCE_LABELS[source]}
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-teal-50 p-3 dark:bg-teal-950/50">
              <div className="text-xl font-black text-teal-700 dark:text-teal-300">
                {correctCount}/{questions.length}
              </div>
              <div className="text-[11px] font-semibold text-teal-700/80 dark:text-teal-400">
                Đúng ({pct}%)
              </div>
            </div>
            <div className="rounded-2xl bg-amber-50 p-3 dark:bg-amber-950/50">
              <div className="text-xl font-black text-amber-700 dark:text-amber-300">
                +{points}
              </div>
              <div className="text-[11px] font-semibold text-amber-700/80 dark:text-amber-400">
                Điểm lượt này
              </div>
            </div>
            <div className="rounded-2xl bg-rose-50 p-3 dark:bg-rose-950/50">
              <div className="text-xl font-black text-rose-700 dark:text-rose-300">
                x{bestRunCombo}
              </div>
              <div className="text-[11px] font-semibold text-rose-700/80 dark:text-rose-400">
                Combo cao nhất
              </div>
            </div>
          </div>

          <div className="mt-5 flex gap-2.5">
            <button
              onClick={startQuiz}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-teal-600 py-3.5 text-sm font-bold text-white shadow-sm active:scale-95"
            >
              <RotateCcw className="h-4 w-4" /> Làm lượt mới
            </button>
            <button
              onClick={() => setPhase('setup')}
              className="rounded-2xl border border-slate-200 px-4 py-3.5 text-sm font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              Tùy chọn
            </button>
          </div>
        </div>

        {wrongWords.length > 0 && (
          <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-rose-600 dark:text-rose-400">
              Từ trả lời sai ({wrongWords.length} từ)
            </h3>
            <div className="mt-2.5 space-y-2">
              {wrongWords.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="font-hanzi text-lg font-black text-slate-900 dark:text-white">
                        {w.hanzi}
                      </span>
                      <span className="text-xs font-bold text-teal-600 dark:text-teal-400">
                        {w.pinyin}
                      </span>
                    </div>
                    <div className="truncate text-xs text-slate-600 dark:text-slate-300">
                      {w.meaning}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      onClick={() => speakChinese(w.hanzi, settings.speechRate)}
                      className="rounded-xl bg-white p-2 text-teal-700 shadow-xs dark:bg-slate-700 dark:text-teal-300"
                      title="Nghe phát âm"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => onStudyWord(w)}
                      className="flex items-center gap-1 rounded-xl bg-teal-600 px-2.5 py-2 text-[11px] font-bold text-white"
                      title="Học thẻ từ này"
                    >
                      <BookOpen className="h-3.5 w-3.5" /> Học
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // PLAYING SCREEN
  if (!currentQ) return null;
  const answered = selectedId !== null;
  const progressPct = Math.round(((quizIndex + (answered ? 1 : 0)) / questions.length) * 100);

  return (
    <div className="pb-6">
      {/* Quiz Header Stats */}
      <div className="mb-2 flex items-center justify-between gap-2 text-xs font-bold">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <span>
            Câu {quizIndex + 1}/{questions.length}
          </span>
          <span className="text-emerald-600 dark:text-emerald-400">Đúng: {correctCount}</span>
        </div>

        <div className="flex items-center gap-2">
          {combo >= 2 && (
            <span className="flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              <Flame className="h-3 w-3 fill-amber-500 text-amber-500" /> x{combo}
            </span>
          )}
          <span className="flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-teal-800 dark:bg-teal-950 dark:text-teal-300">
            <Sparkles className="h-3 w-3" /> {points}đ
            {lastGain !== null && lastGain > 0 && (
              <span className="text-emerald-600 dark:text-emerald-400">+{lastGain}</span>
            )}
          </span>
          <button
            onClick={() => setPhase('setup')}
            className="rounded-lg bg-slate-200/70 px-2 py-1 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          >
            Thoát
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          className="h-full rounded-full bg-teal-500 transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <span
          className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${HSK_COLORS[currentQ.target.hsk].badge}`}
        >
          {formatHskBadge(currentQ.target.hsk)} · #{currentQ.target.id}
        </span>

        {/* Prompt by QuestionType */}
        {questionType === 'vi_to_hanzi' ? (
          <div className="mt-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Chọn chữ Hán đúng với nghĩa:
            </div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
              {currentQ.target.meaning}
            </div>
            {answered && (
              <button
                onClick={() => speakChinese(currentQ.target.hanzi, settings.speechRate)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-700 dark:bg-teal-950/60 dark:text-teal-300"
              >
                <Volume2 className="h-3.5 w-3.5" /> {currentQ.target.hanzi} ({currentQ.target.pinyin})
              </button>
            )}
          </div>
        ) : questionType === 'audio_to_vi' ? (
          <div className="mt-4">
            <button
              onClick={() => speakChinese(currentQ.target.hanzi, settings.speechRate)}
              className="mx-auto flex flex-col items-center gap-2"
            >
              {answered ? (
                <div className="font-hanzi text-5xl font-black text-slate-900 dark:text-white">
                  {currentQ.target.hanzi}
                </div>
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-teal-600 text-white shadow-lg shadow-teal-600/25 active:scale-95">
                  <Volume2 className="h-9 w-9" />
                </div>
              )}
              <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                <Volume2 className="h-3.5 w-3.5" />
                {answered ? currentQ.target.pinyin : 'Chạm để nghe lại phát âm'}
              </div>
            </button>
          </div>
        ) : (
          <button
            onClick={() => speakChinese(currentQ.target.hanzi, settings.speechRate)}
            className="mt-4 block w-full text-center"
          >
            <div className="font-hanzi text-5xl font-black tracking-wide text-slate-900 dark:text-white">
              {currentQ.target.hanzi}
            </div>
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
              <Volume2 className="h-3.5 w-3.5" />
              {answered ? currentQ.target.pinyin : 'Chạm để nghe phát âm'}
            </div>
          </button>
        )}

        {/* 4 Answer Options */}
        <div className={`mt-5 ${questionType === 'vi_to_hanzi' ? 'grid grid-cols-2 gap-2.5' : 'space-y-2.5 text-left'}`}>
          {currentQ.options.map((opt) => {
            const isCorrect = opt.id === currentQ.target.id;
            const isChosen = selectedId === opt.id;
            let cls =
              'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100';
            if (answered) {
              if (isCorrect) {
                cls =
                  'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200';
              } else if (isChosen) {
                cls =
                  'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200';
              } else {
                cls = 'border-slate-200 opacity-50 dark:border-slate-800';
              }
            }
            return (
              <button
                key={opt.id}
                disabled={answered}
                onClick={() => handleSelectOption(opt)}
                className={`w-full rounded-2xl border p-3.5 transition active:scale-[0.99] ${cls}`}
              >
                {questionType === 'vi_to_hanzi' ? (
                  <div className="text-center">
                    <div className="font-hanzi text-2xl font-black">{opt.hanzi}</div>
                    {answered && <div className="mt-0.5 text-xs font-semibold opacity-80">{opt.pinyin}</div>}
                  </div>
                ) : (
                  <div className="text-sm font-semibold">{opt.meaning}</div>
                )}
              </button>
            );
          })}
        </div>

        {/* Example + Next Question */}
        {answered && (
          <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-left dark:border-slate-800">
            <div className="rounded-2xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-teal-700 dark:text-teal-300">Ví dụ thực tế:</span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => onOpenFeedback(currentQ.target)}
                    className="flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                  >
                    <Flag className="h-3 w-3" /> Góp ý
                  </button>
                  <button
                    onClick={() => speakChinese(currentQ.target.example.zh, settings.speechRate)}
                    className="flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-teal-700 shadow-xs dark:bg-slate-700 dark:text-teal-300"
                  >
                    <Volume2 className="h-3 w-3" /> Nghe
                  </button>
                </div>
              </div>
              <div className="mt-1 font-hanzi text-sm font-bold text-slate-900 dark:text-white">
                {currentQ.target.example.zh}
              </div>
              <div className="text-slate-500 dark:text-slate-400">{currentQ.target.example.py}</div>
              <div className="mt-0.5 text-slate-700 dark:text-slate-200">{currentQ.target.example.vi}</div>
            </div>
            <button
              onClick={handleNextQuestion}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-teal-600 py-3.5 text-sm font-bold text-white active:scale-[0.98]"
            >
              {quizIndex + 1 >= questions.length ? (
                <>
                  <CheckCircle2 className="h-4 w-4" /> Xem kết quả & Lưu điểm
                </>
              ) : (
                <>
                  Câu tiếp theo <ChevronRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
