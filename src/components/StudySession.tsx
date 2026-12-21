import React, { useEffect, useMemo, useState } from 'react';
import {
  Volume2,
  Eye,
  EyeOff,
  Sparkles,
  Loader2,
  CheckCircle2,
  RotateCcw,
  Zap,
  Layers,
  ChevronRight,
  MessageSquareQuote,
} from 'lucide-react';
import type { AIExampleResult, CardProgress, Rating, UserSettings, VocabItem } from '../types/vocab';
import { previewIntervals } from '../utils/srs';
import { speakChinese } from '../utils/speech';
import { formatPosList, HSK_COLORS } from '../utils/hskMeta';
import { generateAIExamples } from '../utils/aiHelper';

interface StudySessionProps {
  mode: 'flashcard' | 'quiz';
  onModeChange: (m: 'flashcard' | 'quiz') => void;
  queue: VocabItem[];
  allVocab: VocabItem[];
  progress: Record<number, CardProgress>;
  aiCache: Record<number, AIExampleResult>;
  settings: UserSettings;
  today: string;
  onRateCard: (word: VocabItem, rating: Rating, isNew: boolean) => void;
  onSaveAICache: (id: number, res: AIExampleResult) => void;
  onRequestExtraNew: (count: number) => void;
  onGoSettings: () => void;
}

export const StudySession: React.FC<StudySessionProps> = ({
  mode,
  onModeChange,
  queue,
  allVocab,
  progress,
  aiCache,
  settings,
  today,
  onRateCard,
  onSaveAICache,
  onRequestExtraNew,
  onGoSettings,
}) => {
  const [flipped, setFlipped] = useState(false);
  const [showFrontPinyin, setShowFrontPinyin] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  // Quiz state
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizSelected, setQuizSelected] = useState<number | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizSeed, setQuizSeed] = useState(0);

  const currentWord = queue[0];
  const currentProgress = currentWord ? progress[currentWord.id] : undefined;
  const isNewCard = !currentProgress || currentProgress.repetitions === 0;

  // Reset flip when top card changes
  useEffect(() => {
    setFlipped(false);
    setAiError('');
    if (mode === 'flashcard' && currentWord && settings.autoSpeak) {
      speakChinese(currentWord.hanzi, settings.speechRate, { userInitiated: false });
    }
  }, [currentWord?.id, mode]);

  // Keyboard shortcuts for desktop testing convenience
  useEffect(() => {
    if (mode !== 'flashcard' || !currentWord) return;
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key.toLowerCase() === 'a') {
        speakChinese(currentWord.hanzi, settings.speechRate);
      } else if (flipped) {
        if (e.key === '1') onRateCard(currentWord, 5, isNewCard);
        if (e.key === '2') onRateCard(currentWord, 4, isNewCard);
        if (e.key === '3') onRateCard(currentWord, 3, isNewCard);
        if (e.key === '4') onRateCard(currentWord, 1, isNewCard);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [mode, currentWord, flipped, isNewCard, settings.speechRate, onRateCard]);

  const intervals = useMemo(() => {
    if (!currentWord) return null;
    return previewIntervals(currentProgress, currentWord.id, today);
  }, [currentWord, currentProgress, today]);

  // Quiz deck (10 questions from queue or learned/filtered words)
  const quizQuestions = useMemo(() => {
    const pool = queue.length >= 4
      ? queue.slice(0, 10)
      : allVocab.filter((v) => (settings.hskFilter === 0 ? true : v.hsk === settings.hskFilter)).slice(0, 10);

    return pool.map((target, idx) => {
      const distractors: VocabItem[] = [];
      const sameHsk = allVocab.filter((v) => v.id !== target.id && v.hsk === target.hsk);
      const source = sameHsk.length >= 10 ? sameHsk : allVocab;
      let step = (target.id * 37 + idx * 13 + quizSeed * 7) % source.length;
      while (distractors.length < 3) {
        const cand = source[step % source.length];
        if (cand.id !== target.id && !distractors.some((d) => d.id === cand.id)) {
          distractors.push(cand);
        }
        step += 17;
      }
      const options = [target, ...distractors].sort(
        (a, b) => ((a.id * 31 + idx + quizSeed) % 97) - ((b.id * 31 + idx + quizSeed) % 97)
      );
      return { target, options };
    });
  }, [queue, allVocab, settings.hskFilter, quizSeed]);

  const currentQuiz = quizQuestions[quizIndex];

  useEffect(() => {
    if (mode === 'quiz' && currentQuiz && settings.autoSpeak) {
      speakChinese(currentQuiz.target.hanzi, settings.speechRate, { userInitiated: false });
    }
  }, [mode, quizIndex, quizSeed]);

  const handleGenerateAI = async () => {
    if (!currentWord) return;
    if (!settings.aiApiKey.trim()) {
      setAiError('Bạn chưa nhập API Key. Vào mục Cài đặt để thêm Gemini hoặc OpenAI key.');
      return;
    }
    setAiLoading(true);
    setAiError('');
    try {
      const result = await generateAIExamples(currentWord, settings);
      onSaveAICache(currentWord.id, result);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Không thể tạo ví dụ AI.');
    } finally {
      setAiLoading(false);
    }
  };

  // Mode Toggle Header
  const header = (
    <div className="mb-3 flex items-center justify-between gap-2">
      <div className="flex rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-800">
        <button
          onClick={() => onModeChange('flashcard')}
          className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
            mode === 'flashcard'
              ? 'bg-white text-teal-700 shadow-sm dark:bg-slate-700 dark:text-teal-300'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Flashcard ({queue.length})
        </button>
        <button
          onClick={() => {
            onModeChange('quiz');
            setQuizIndex(0);
            setQuizSelected(null);
            setQuizScore(0);
          }}
          className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
            mode === 'quiz'
              ? 'bg-white text-teal-700 shadow-sm dark:bg-slate-700 dark:text-teal-300'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          Trắc nghiệm
        </button>
      </div>

      {mode === 'flashcard' && currentWord && (
        <button
          onClick={() => setShowFrontPinyin((v) => !v)}
          className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          {showFrontPinyin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          Pinyin
        </button>
      )}
    </div>
  );

  // QUIZ MODE UI
  if (mode === 'quiz') {
    if (!currentQuiz) {
      return (
        <div>
          {header}
          <div className="rounded-3xl bg-white p-6 text-center shadow-sm dark:bg-slate-900">
            <CheckCircle2 className="mx-auto h-12 w-12 text-teal-500" />
            <h2 className="mt-3 text-xl font-extrabold text-slate-900 dark:text-white">
              Hoàn thành bài trắc nghiệm!
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Bạn trả lời đúng <span className="font-bold text-teal-600">{quizScore}/{quizQuestions.length}</span> câu.
            </p>
            <button
              onClick={() => {
                setQuizIndex(0);
                setQuizSelected(null);
                setQuizScore(0);
                setQuizSeed((s) => s + 1);
              }}
              className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-teal-600 px-5 py-3 text-sm font-bold text-white shadow-sm active:scale-95"
            >
              <RotateCcw className="h-4 w-4" /> Làm lượt mới
            </button>
          </div>
        </div>
      );
    }

    const answered = quizSelected !== null;
    return (
      <div className="pb-6">
        {header}
        <div className="mb-3 flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
          <span>Câu {quizIndex + 1}/{quizQuestions.length}</span>
          <span>Đúng: {quizScore}</span>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${HSK_COLORS[currentQuiz.target.hsk].badge}`}>
            HSK {currentQuiz.target.hsk} · #{currentQuiz.target.id}
          </span>
          <button
            onClick={() => speakChinese(currentQuiz.target.hanzi, settings.speechRate)}
            className="mt-4 block w-full text-center"
          >
            <div className="font-hanzi text-5xl font-black tracking-wide text-slate-900 dark:text-white">
              {currentQuiz.target.hanzi}
            </div>
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
              <Volume2 className="h-3.5 w-3.5" />
              {answered ? currentQuiz.target.pinyin : 'Chạm để nghe phát âm'}
            </div>
          </button>

          <div className="mt-6 space-y-2.5 text-left">
            {currentQuiz.options.map((opt) => {
              const isCorrect = opt.id === currentQuiz.target.id;
              const isChosen = quizSelected === opt.id;
              let cls =
                'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100';
              if (answered) {
                if (isCorrect) {
                  cls = 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200';
                } else if (isChosen) {
                  cls = 'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200';
                } else {
                  cls = 'border-slate-200 opacity-50 dark:border-slate-800';
                }
              }
              return (
                <button
                  key={opt.id}
                  disabled={answered}
                  onClick={() => {
                    setQuizSelected(opt.id);
                    if (isCorrect) setQuizScore((s) => s + 1);
                  }}
                  className={`w-full rounded-2xl border p-3.5 text-sm font-semibold transition active:scale-[0.99] ${cls}`}
                >
                  {opt.meaning}
                </button>
              );
            })}
          </div>

          {answered && (
            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-left dark:border-slate-800">
              <div className="rounded-2xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                <div className="font-semibold text-teal-700 dark:text-teal-300">Ví dụ thực tế:</div>
                <div className="mt-1 font-hanzi text-sm font-bold text-slate-900 dark:text-white">
                  {currentQuiz.target.example.zh}
                </div>
                <div className="text-slate-500 dark:text-slate-400">{currentQuiz.target.example.py}</div>
                <div className="mt-0.5 text-slate-700 dark:text-slate-200">{currentQuiz.target.example.vi}</div>
              </div>
              <button
                onClick={() => {
                  setQuizIndex((i) => i + 1);
                  setQuizSelected(null);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-teal-600 py-3.5 text-sm font-bold text-white active:scale-[0.98]"
              >
                Câu tiếp theo <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // FLASHCARD MODE - EMPTY QUEUE
  if (!currentWord) {
    return (
      <div>
        {header}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-7 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <h2 className="mt-4 text-xl font-extrabold text-slate-900 dark:text-white">
            Tuyệt vời! Đã xong phiên hôm nay
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Tất cả từ đến hạn ôn SM-2 và chỉ tiêu từ mới hôm nay đã hoàn tất. Bạn có thể nghỉ ngơi hoặc học thêm từ mới.
          </p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <button
              onClick={() => onRequestExtraNew(10)}
              className="rounded-2xl bg-teal-600 px-5 py-3.5 text-sm font-bold text-white shadow-sm active:scale-95"
            >
              + Học thêm 10 từ mới
            </button>
            <button
              onClick={() => onModeChange('quiz')}
              className="rounded-2xl border border-slate-200 px-5 py-3.5 text-sm font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              Làm bài trắc nghiệm
            </button>
          </div>
        </div>
      </div>
    );
  }

  const posTags = formatPosList(currentWord.pos);
  const aiResult = aiCache[currentWord.id];

  return (
    <div className="flex flex-col pb-24">
      {header}

      {/* Card Container */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-md dark:border-slate-800 dark:bg-slate-900">
        {/* Card Meta Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${HSK_COLORS[currentWord.hsk].badge}`}>
              HSK {currentWord.hsk}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                isNewCard
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
              }`}
            >
              {isNewCard ? 'Từ mới' : `Ôn tập · Lần ${currentProgress?.repetitions ?? 0}`}
            </span>
          </div>
          <span className="text-xs font-medium text-slate-400">#{currentWord.id}</span>
        </div>

        {/* Front / Word Display */}
        <div
          onClick={() => {
            if (!flipped) setFlipped(true);
          }}
          className={`mt-4 flex flex-col items-center text-center ${!flipped ? 'cursor-pointer py-8' : 'pb-4'}`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              speakChinese(currentWord.hanzi, settings.speechRate);
            }}
            className="group relative inline-flex flex-col items-center"
            title="Nhấn để nghe phát âm"
          >
            <span className="font-hanzi text-5xl font-black tracking-wide text-slate-900 transition group-active:scale-95 sm:text-6xl dark:text-white">
              {currentWord.hanzi}
            </span>
            {(flipped || showFrontPinyin) && (
              <span className="mt-2 text-lg font-bold text-teal-600 dark:text-teal-400">
                {currentWord.pinyin}
              </span>
            )}
          </button>

          {/* Audio Controls */}
          <div className="mt-3 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => speakChinese(currentWord.hanzi, Math.max(0.55, settings.speechRate - 0.25))}
              className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Volume2 className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              Đọc chậm
            </button>
            <button
              onClick={() => speakChinese(currentWord.hanzi, settings.speechRate)}
              className="flex items-center gap-1 rounded-full bg-teal-50 px-3.5 py-1.5 text-xs font-bold text-teal-700 active:scale-95 dark:bg-teal-950/60 dark:text-teal-300"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Phát âm
            </button>
          </div>

          {!flipped && (
            <div className="mt-8 flex flex-col items-center gap-1 text-xs text-slate-400">
              {currentWord.radical && (
                <span>Bộ thủ: <strong className="font-hanzi text-slate-600 dark:text-slate-300">{currentWord.radical}</strong></span>
              )}
              <span className="mt-2 rounded-full bg-slate-100 px-4 py-1.5 font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Chạm vào thẻ để xem nghĩa & ví dụ thực tế
              </span>
            </div>
          )}
        </div>

        {/* Back / Meaning & Real-life Usage */}
        {flipped && (
          <div className="mt-2 space-y-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            {/* Vietnamese Meaning + POS + Classifiers */}
            <div className="text-center">
              <div className="text-xl font-extrabold text-slate-900 dark:text-white">
                {currentWord.meaning}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                {posTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {tag}
                  </span>
                ))}
                {currentWord.radical && (
                  <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    Bộ: <span className="font-hanzi font-bold">{currentWord.radical}</span>
                  </span>
                )}
                {currentWord.classifiers && currentWord.classifiers.length > 0 && (
                  <span className="rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                    Lượng từ: <span className="font-hanzi">{currentWord.classifiers.join(', ')}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Real-Life Usage Box */}
            <div className="rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800/70">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                  <MessageSquareQuote className="h-4 w-4" />
                  Ví dụ thực tế
                  {currentWord.example.topic ? ` · ${currentWord.example.topic}` : ''}
                </span>
                <button
                  onClick={() => speakChinese(currentWord.example.zh, settings.speechRate)}
                  className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-teal-700 shadow-xs active:scale-95 dark:bg-slate-700 dark:text-teal-300"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Nghe câu
                </button>
              </div>

              <div className="mt-2 font-hanzi text-base font-bold leading-relaxed text-slate-900 dark:text-white">
                {currentWord.example.zh}
              </div>
              <div className="mt-0.5 text-xs font-medium text-teal-700 dark:text-teal-300">
                {currentWord.example.py}
              </div>
              <div className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                {currentWord.example.vi}
              </div>

              {currentWord.usageNote && (
                <div className="mt-2.5 border-t border-slate-200/80 pt-2 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
                  <span className="font-bold">Lưu ý dùng từ:</span> {currentWord.usageNote}
                </div>
              )}
            </div>

            {/* AI Contextual Examples Block */}
            <div className="rounded-2xl border border-indigo-200/70 bg-indigo-50/50 p-3.5 dark:border-indigo-900/60 dark:bg-indigo-950/25">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                  <Sparkles className="h-4 w-4" />
                  Tình huống thực tế mở rộng (AI)
                </span>
                <button
                  onClick={handleGenerateAI}
                  disabled={aiLoading}
                  className="flex items-center gap-1 rounded-full bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white shadow-xs transition active:scale-95 disabled:opacity-60"
                >
                  {aiLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                  {aiResult ? 'Tạo mới' : 'Tạo ví dụ AI'}
                </button>
              </div>

              {aiError && (
                <div className="mt-2 rounded-xl bg-rose-50 p-2.5 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                  {aiError}{' '}
                  {!settings.aiApiKey.trim() && (
                    <button onClick={onGoSettings} className="font-bold underline">
                      Mở Cài đặt
                    </button>
                  )}
                </div>
              )}

              {aiResult ? (
                <div className="mt-2.5 space-y-2.5 text-xs">
                  {aiResult.usageSummary && (
                    <p className="leading-relaxed text-slate-700 dark:text-slate-200">
                      {aiResult.usageSummary}
                    </p>
                  )}
                  {aiResult.collocations.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {aiResult.collocations.map((c, i) => (
                        <span
                          key={i}
                          className="rounded-lg bg-white/90 px-2 py-1 font-medium text-indigo-800 ring-1 ring-indigo-200/80 dark:bg-slate-800 dark:text-indigo-200 dark:ring-indigo-800"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="space-y-2">
                    {aiResult.examples.map((ex, idx) => (
                      <div key={idx} className="rounded-xl bg-white/90 p-2.5 dark:bg-slate-800/80">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                            {ex.context}
                          </span>
                          <button
                            onClick={() => speakChinese(ex.zh, settings.speechRate)}
                            className="text-indigo-600 dark:text-indigo-300"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="mt-1 font-hanzi text-sm font-bold text-slate-900 dark:text-white">
                          {ex.zh}
                        </div>
                        <div className="text-[11px] text-teal-700 dark:text-teal-300">{ex.py}</div>
                        <div className="mt-0.5 text-slate-700 dark:text-slate-200">{ex.vi}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                !aiError && (
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Bấm "Tạo ví dụ AI" để xem thêm 3 tình huống giao tiếp thực tế & cụm từ đi kèm (dùng API key của bạn trong Cài đặt).
                  </p>
                )
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action Bar anchored directly above bottom nav */}
      <div className="fixed left-0 right-0 bottom-[var(--nav-height)] z-20 border-t border-slate-200/80 bg-white/95 px-4 py-2.5 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto max-w-xl">
          {!flipped ? (
            <button
              onClick={() => setFlipped(true)}
              className="w-full rounded-2xl bg-teal-600 py-3.5 text-base font-extrabold text-white shadow-md shadow-teal-600/20 transition active:scale-[0.98]"
            >
              Xem đáp án & Ví dụ thực tế
            </button>
          ) : (
            intervals && (
              <div className="grid grid-cols-4 gap-2">
                <button
                  onClick={() => onRateCard(currentWord, 5, isNewCard)}
                  className="flex flex-col items-center rounded-2xl border border-sky-200 bg-sky-50 px-1.5 py-2.5 text-sky-800 transition active:scale-95 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300"
                >
                  <span className="text-sm font-extrabold">Dễ</span>
                  <span className="mt-0.5 text-[10px] font-medium opacity-80">{intervals[5]}</span>
                </button>
                <button
                  onClick={() => onRateCard(currentWord, 4, isNewCard)}
                  className="flex flex-col items-center rounded-2xl border border-emerald-200 bg-emerald-50 px-1.5 py-2.5 text-emerald-800 transition active:scale-95 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                >
                  <span className="text-sm font-extrabold">Tốt</span>
                  <span className="mt-0.5 text-[10px] font-medium opacity-80">{intervals[4]}</span>
                </button>
                <button
                  onClick={() => onRateCard(currentWord, 3, isNewCard)}
                  className="flex flex-col items-center rounded-2xl border border-amber-200 bg-amber-50 px-1.5 py-2.5 text-amber-800 transition active:scale-95 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
                >
                  <span className="text-sm font-extrabold">Khó</span>
                  <span className="mt-0.5 text-[10px] font-medium opacity-80">{intervals[3]}</span>
                </button>
                <button
                  onClick={() => onRateCard(currentWord, 1, isNewCard)}
                  className="flex flex-col items-center rounded-2xl border border-rose-200 bg-rose-50 px-1.5 py-2.5 text-rose-700 transition active:scale-95 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                >
                  <span className="text-sm font-extrabold">Quên</span>
                  <span className="mt-0.5 text-[10px] font-medium opacity-80">{intervals[1]}</span>
                </button>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
