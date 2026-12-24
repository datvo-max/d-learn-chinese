import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpenText,
  CheckCircle2,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  Flag,
  HelpCircle,
  Layers,
  Loader2,
  MessageCircle,
  PenLine,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  XCircle,
} from 'lucide-react';
import type {
  CardProgress,
  HskLevel,
  StoryCompletion,
  StoryLesson,
  StoryWordBreakdown,
  UserSettings,
  VocabItem,
} from '../types/vocab';
import { formatHskBadge, HSK_COLORS, HSK_LEVELS } from '../utils/hskMeta';
import { speakChinese } from '../utils/speech';
import { generateAIStoryLesson } from '../utils/aiHelper';

interface RoadmapViewProps {
  lessons: StoryLesson[];
  vocab: VocabItem[];
  progress: Record<number, CardProgress>;
  storyProgress: Record<string, StoryCompletion>;
  settings: UserSettings;
  onCompleteLesson: (lesson: StoryLesson, score: number, total: number) => void;
  onSaveCustomStory: (lesson: StoryLesson) => void;
  onStudyWord: (word: VocabItem) => void;
  onOpenFeedback: (word: VocabItem) => void;
  onGoSettings: () => void;
}

type LessonTab = 'read' | 'breakdown' | 'cloze';

interface TextRun {
  text: string;
  word?: StoryWordBreakdown;
}

/**
 * Splits a Chinese sentence into plain and interactive vocabulary runs (longest match first).
 */
function tokenizeSentence(zh: string, breakdown: StoryWordBreakdown[]): TextRun[] {
  if (!zh || breakdown.length === 0) return [{ text: zh }];
  const sorted = [...breakdown]
    .filter((w) => w.hanzi && w.hanzi.length > 0)
    .sort((a, b) => b.hanzi.length - a.hanzi.length);

  const runs: TextRun[] = [];
  let i = 0;
  let plainBuf = '';

  while (i < zh.length) {
    let matched: StoryWordBreakdown | undefined;
    for (const item of sorted) {
      if (zh.startsWith(item.hanzi, i)) {
        matched = item;
        break;
      }
    }
    if (matched) {
      if (plainBuf) {
        runs.push({ text: plainBuf });
        plainBuf = '';
      }
      runs.push({ text: matched.hanzi, word: matched });
      i += matched.hanzi.length;
    } else {
      plainBuf += zh[i];
      i += 1;
    }
  }
  if (plainBuf) runs.push({ text: plainBuf });
  return runs;
}

export const RoadmapView: React.FC<RoadmapViewProps> = ({
  lessons,
  vocab,
  progress,
  storyProgress,
  settings,
  onCompleteLesson,
  onSaveCustomStory,
  onStudyWord,
  onOpenFeedback,
  onGoSettings,
}) => {
  const [activeLevel, setActiveLevel] = useState<HskLevel>(() =>
    settings.hskFilter >= 1 && settings.hskFilter <= 7 ? (settings.hskFilter as HskLevel) : 1
  );
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [lessonTab, setLessonTab] = useState<LessonTab>('read');

  // Reader state
  const [showPinyin, setShowPinyin] = useState(true);
  const [showVi, setShowVi] = useState(true);
  const [activePopoverWord, setActivePopoverWord] = useState<{
    segIdx: number;
    word: StoryWordBreakdown;
  } | null>(null);
  const [playingAll, setPlayingAll] = useState(false);
  const playCancelRef = useRef(false);

  // Cloze quiz state
  const [clozeIndex, setClozeIndex] = useState(0);
  const [pickedOption, setPickedOption] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [clozeScore, setClozeScore] = useState(0);
  const [clozeFinished, setClozeFinished] = useState(false);
  const [showClozePinyin, setShowClozePinyin] = useState(false);
  const [showClozeMeaning, setShowClozeMeaning] = useState(true);

  // Custom AI story generation state
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');

  const vocabMap = useMemo(() => {
    const m = new Map<number, VocabItem>();
    for (const v of vocab) m.set(v.id, v);
    return m;
  }, [vocab]);

  const selectedLesson = useMemo(
    () => lessons.find((l) => l.id === selectedLessonId) || null,
    [lessons, selectedLessonId]
  );

  // Stop sequential TTS playback if user navigates away
  const stopPlayAll = () => {
    playCancelRef.current = true;
    setPlayingAll(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  useEffect(() => {
    return () => {
      playCancelRef.current = true;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const resetLessonUi = (nextTab: LessonTab = 'read') => {
    stopPlayAll();
    setLessonTab(nextTab);
    setActivePopoverWord(null);
    setClozeIndex(0);
    setPickedOption(null);
    setChecked(false);
    setClozeScore(0);
    setClozeFinished(false);
  };

  const openLesson = (lesson: StoryLesson) => {
    setSelectedLessonId(lesson.id);
    resetLessonUi('read');
  };

  const handleTogglePlayAll = () => {
    if (!selectedLesson) return;
    if (playingAll) {
      stopPlayAll();
      return;
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    playCancelRef.current = false;
    setPlayingAll(true);
    window.speechSynthesis.cancel();

    const segments = selectedLesson.segments;
    let idx = 0;

    const speakNext = () => {
      if (playCancelRef.current || idx >= segments.length) {
        setPlayingAll(false);
        return;
      }
      const seg = segments[idx];
      idx += 1;
      const utter = new SpeechSynthesisUtterance(seg.zh);
      utter.lang = 'zh-CN';
      utter.rate = settings.speechRate;
      utter.onend = () => {
        if (!playCancelRef.current) {
          window.setTimeout(speakNext, 260);
        }
      };
      utter.onerror = () => setPlayingAll(false);
      window.speechSynthesis.speak(utter);
    };

    speakNext();
  };

  const handleGenerateCustomStory = async () => {
    if (!settings.aiApiKey.trim()) {
      setAiError('Hãy nhập Gemini hoặc OpenAI Key trong Cài đặt để AI viết thêm câu chuyện từ kho từ của bạn.');
      return;
    }
    setAiBusy(true);
    setAiError('');
    try {
      const levelPool = vocab.filter((v) => v.hsk === activeLevel);
      const priorityPool = levelPool.filter((v) => !progress[v.id] || progress[v.id].state !== 'mastered');
      const source = priorityPool.length >= 6 ? priorityPool : levelPool;
      const offset = (lessons.filter((l) => l.hsk === activeLevel && l.isCustom).length * 6) % Math.max(1, source.length);
      const picked = [...source.slice(offset), ...source.slice(0, offset)].slice(0, 6);

      const levelLessons = lessons.filter((l) => l.hsk === activeLevel);
      // Maintain 80% story / 20% dialogue ratio (every 5th lesson is a dialogue)
      const nextOrder = levelLessons.length + 1;
      const kind: 'story' | 'dialogue' = nextOrder % 5 === 0 ? 'dialogue' : 'story';

      const created = await generateAIStoryLesson(activeLevel, picked, kind, nextOrder, settings);
      onSaveCustomStory(created);
      openLesson(created);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Không thể tạo bài học mới.');
    } finally {
      setAiBusy(false);
    }
  };

  // Summary metrics
  const completedCount = useMemo(
    () => lessons.filter((l) => Boolean(storyProgress[l.id])).length,
    [lessons, storyProgress]
  );
  const storyRatioPct = useMemo(() => {
    if (lessons.length === 0) return { story: 80, dialogue: 20 };
    const stories = lessons.filter((l) => l.kind === 'story').length;
    const sPct = Math.round((stories / lessons.length) * 100);
    return { story: sPct, dialogue: 100 - sPct };
  }, [lessons]);

  const levelLessons = useMemo(
    () => lessons.filter((l) => l.hsk === activeLevel).sort((a, b) => a.order - b.order),
    [lessons, activeLevel]
  );

  const levelVocabStats = useMemo(() => {
    const levelVocabIds = new Set(vocab.filter((v) => v.hsk === activeLevel).map((v) => v.id));
    const coveredIds = new Set<number>();
    for (const lesson of lessons) {
      for (const wb of lesson.breakdown) {
        if (wb.vocabId && levelVocabIds.has(wb.vocabId)) {
          coveredIds.add(wb.vocabId);
        }
      }
    }
    const total = levelVocabIds.size;
    const covered = coveredIds.size;
    const pct = total > 0 ? Math.round((covered / total) * 100) : 0;
    const storyCount = levelLessons.filter((l) => l.kind === 'story').length;
    const dialogueCount = levelLessons.length - storyCount;
    return { total, covered, pct, storyCount, dialogueCount };
  }, [vocab, lessons, levelLessons, activeLevel]);

  // ==================== LESSON DETAIL VIEW ====================
  if (selectedLesson) {
    const completion = storyProgress[selectedLesson.id];
    const currentQuiz = selectedLesson.clozeQuiz[clozeIndex];
    const levelPool = lessons.filter((l) => l.hsk === selectedLesson.hsk).sort((a, b) => a.order - b.order);
    const currentOrderIdx = levelPool.findIndex((l) => l.id === selectedLesson.id);
    const nextLesson = currentOrderIdx >= 0 ? levelPool[currentOrderIdx + 1] : undefined;

    const handleCheckAnswer = () => {
      if (!pickedOption || checked || !currentQuiz) return;
      setChecked(true);
      if (pickedOption === currentQuiz.answer) {
        setClozeScore((s) => s + 1);
      }
    };

    const handleNextCloze = () => {
      if (clozeIndex + 1 >= selectedLesson.clozeQuiz.length) {
        setClozeFinished(true);
        onCompleteLesson(selectedLesson, clozeScore, selectedLesson.clozeQuiz.length);
      } else {
        setClozeIndex((i) => i + 1);
        setPickedOption(null);
        setChecked(false);
      }
    };

    return (
      <div className="space-y-3 pb-8">
        {/* Top Back + Play All Bar */}
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => {
              stopPlayAll();
              setSelectedLessonId(null);
            }}
            className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-xs ring-1 ring-slate-200/80 active:scale-95 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Lộ trình
          </button>

          <button
            onClick={handleTogglePlayAll}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold shadow-xs transition active:scale-95 ${
              playingAll
                ? 'bg-rose-600 text-white'
                : 'bg-teal-600 text-white'
            }`}
          >
            {playingAll ? <Square className="h-3.5 w-3.5 fill-white" /> : <Volume2 className="h-3.5 w-3.5" />}
            {playingAll ? 'Dừng đọc' : 'Nghe cả bài'}
          </button>
        </div>

        {/* Lesson Header Card */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${HSK_COLORS[selectedLesson.hsk].badge}`}>
              {formatHskBadge(selectedLesson.hsk)} · Bài {selectedLesson.order}
            </span>
            <span
              className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                selectedLesson.kind === 'story'
                  ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                  : 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
              }`}
            >
              {selectedLesson.kind === 'story' ? (
                <>
                  <BookOpenText className="h-3 w-3" /> Câu chuyện
                </>
              ) : (
                <>
                  <MessageCircle className="h-3 w-3" /> Hội thoại
                </>
              )}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {selectedLesson.theme}
            </span>
            {completion && (
              <span className="ml-auto flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <CheckCircle2 className="h-3 w-3" /> {completion.bestScore}/{completion.totalQuestions}
              </span>
            )}
          </div>

          <h1 className="mt-2.5 font-hanzi text-xl font-black text-slate-900 dark:text-white">
            {selectedLesson.titleZh}
          </h1>
          <div className="text-sm font-bold text-teal-700 dark:text-teal-400">
            {selectedLesson.titleVi}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {selectedLesson.summaryVi}
          </p>

          {/* Lesson 3-Tab Switcher */}
          <div className="mt-3.5 grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                { id: 'read', label: '1. Đọc bài', Icon: BookOpenText },
                { id: 'breakdown', label: `2. Bóc tách (${selectedLesson.breakdown.length})`, Icon: Layers },
                { id: 'cloze', label: `3. Điền từ (${selectedLesson.clozeQuiz.length})`, Icon: PenLine },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => {
                  if (id !== 'read') stopPlayAll();
                  setLessonTab(id);
                }}
                className={`flex items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-[10.5px] font-bold whitespace-nowrap transition ${
                  lessonTab === id
                    ? 'bg-white text-teal-700 shadow-xs dark:bg-slate-700 dark:text-teal-300'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Icon className="h-3 w-3 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* SUB-TAB 1: INTERACTIVE STORY / DIALOGUE READER */}
        {lessonTab === 'read' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Chạm vào từ gạch chân để nghe & xem giải thích nhanh
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowPinyin((v) => !v)}
                  className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                    showPinyin
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                      : 'border-slate-200 bg-white text-slate-500 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  {showPinyin ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />} Pinyin
                </button>
                <button
                  onClick={() => setShowVi((v) => !v)}
                  className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                    showVi
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                      : 'border-slate-200 bg-white text-slate-500 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  {showVi ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />} Dịch
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {selectedLesson.segments.map((seg, segIdx) => {
                const runs = tokenizeSentence(seg.zh, selectedLesson.breakdown);
                const isPopoverHere = activePopoverWord?.segIdx === segIdx;
                return (
                  <div
                    key={segIdx}
                    className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {seg.speaker && (
                          <span className="mb-1.5 inline-block rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                            {seg.speaker}
                          </span>
                        )}
                        <div className="font-hanzi text-lg font-bold leading-relaxed text-slate-900 dark:text-white">
                          {runs.map((r, idx) =>
                            r.word ? (
                              <button
                                type="button"
                                key={idx}
                                onClick={() => {
                                  speakChinese(r.word!.hanzi, settings.speechRate);
                                  setActivePopoverWord({ segIdx, word: r.word! });
                                }}
                                className="mx-0.5 inline rounded-md bg-amber-50/90 px-1 text-teal-800 underline decoration-amber-400 decoration-2 underline-offset-4 transition active:scale-95 dark:bg-amber-950/50 dark:text-teal-300"
                              >
                                {r.text}
                              </button>
                            ) : (
                              <span key={idx}>{r.text}</span>
                            )
                          )}
                        </div>
                        {showPinyin && (
                          <div className="mt-1 text-xs font-medium text-teal-700 dark:text-teal-300">
                            {seg.py}
                          </div>
                        )}
                        {showVi && (
                          <div className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                            {seg.vi}
                          </div>
                        )}
                      </div>

                      <button
                        onClick={() => speakChinese(seg.zh, settings.speechRate)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 active:scale-90 dark:bg-teal-950/60 dark:text-teal-300"
                        title="Nghe câu này"
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Inline Word Explanation Popover when user taps a highlighted word */}
                    {isPopoverHere && activePopoverWord && (
                      <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-baseline gap-2">
                            <span className="font-hanzi text-base font-black text-slate-900 dark:text-white">
                              {activePopoverWord.word.hanzi}
                            </span>
                            <span className="font-bold text-teal-700 dark:text-teal-300">
                              {activePopoverWord.word.pinyin}
                            </span>
                            {activePopoverWord.word.pos && (
                              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                ({activePopoverWord.word.pos})
                              </span>
                            )}
                          </div>
                          <button
                            onClick={() => setActivePopoverWord(null)}
                            className="text-[11px] font-bold text-slate-400"
                          >
                            Đóng
                          </button>
                        </div>
                        <div className="mt-1 font-bold text-slate-900 dark:text-white">
                          Nghĩa: {activePopoverWord.word.contextMeaning}
                        </div>
                        <div className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">
                          {activePopoverWord.word.explanation}
                        </div>
                        {activePopoverWord.word.usagePattern && (
                          <div className="mt-1.5 inline-block rounded-lg bg-white px-2 py-0.5 text-[11px] font-bold text-teal-800 dark:bg-slate-800 dark:text-teal-300">
                            Cấu trúc: {activePopoverWord.word.usagePattern}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              onClick={() => {
                stopPlayAll();
                setLessonTab('breakdown');
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 py-3.5 text-sm font-extrabold text-white shadow-sm active:scale-[0.98]"
            >
              Chuyển sang Bóc tách từng từ ({selectedLesson.breakdown.length} từ)
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* SUB-TAB 2: WORD-BY-WORD BREAKDOWN & USAGE EXPLANATION */}
        {lessonTab === 'breakdown' && (
          <div className="space-y-3">
            {selectedLesson.breakdown.map((wb, idx) => {
              const linkedVocab = wb.vocabId ? vocabMap.get(wb.vocabId) : undefined;
              const prog = linkedVocab ? progress[linkedVocab.id] : undefined;
              const isLearned = Boolean(prog && prog.repetitions > 0);
              return (
                <div
                  key={`${wb.hanzi}-${idx}`}
                  className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-xs font-extrabold text-slate-400">#{idx + 1}</span>
                        <span className="font-hanzi text-2xl font-black text-slate-900 dark:text-white">
                          {wb.hanzi}
                        </span>
                        <span className="text-sm font-bold text-teal-600 dark:text-teal-400">
                          {wb.pinyin}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {wb.pos && (
                          <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {wb.pos}
                          </span>
                        )}
                        {linkedVocab && (
                          <span
                            className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                              isLearned
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {isLearned ? 'Đã trong lộ trình SM-2' : `Kho từ #${linkedVocab.id}`}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      onClick={() => speakChinese(wb.hanzi, settings.speechRate)}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 active:scale-90 dark:bg-teal-950/60 dark:text-teal-300"
                      title="Nghe phát âm"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-2.5 text-sm font-extrabold text-slate-900 dark:text-white">
                    Nghĩa trong bài: <span className="text-teal-700 dark:text-teal-300">{wb.contextMeaning}</span>
                  </div>

                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {wb.explanation}
                  </p>

                  {wb.usagePattern && (
                    <div className="mt-2 rounded-xl bg-teal-50/70 px-3 py-2 text-xs font-semibold text-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
                      <span className="font-bold">Kết hợp / Mẫu dùng:</span> {wb.usagePattern}
                    </div>
                  )}

                  {wb.sentenceQuote && (
                    <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/70">
                      <span className="font-hanzi font-semibold text-slate-800 dark:text-slate-200">
                        “{wb.sentenceQuote}”
                      </span>
                      <button
                        onClick={() => speakChinese(wb.sentenceQuote!, settings.speechRate)}
                        className="shrink-0 text-teal-600 dark:text-teal-400"
                        aria-label="Nghe câu trích"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {linkedVocab && (
                    <div className="mt-2.5 flex items-center gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                      <button
                        onClick={() => onStudyWord(linkedVocab)}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2 text-xs font-bold text-slate-700 active:scale-95 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <Layers className="h-3.5 w-3.5 text-teal-600" /> Học thẻ từ này
                      </button>
                      <button
                        onClick={() => onOpenFeedback(linkedVocab)}
                        className="flex items-center justify-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 active:scale-95 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300"
                      >
                        <Flag className="h-3.5 w-3.5" /> Góp ý
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            <button
              onClick={() => setLessonTab('cloze')}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 py-3.5 text-sm font-extrabold text-white shadow-sm active:scale-[0.98]"
            >
              Làm bài kiểm tra Điền từ ({selectedLesson.clozeQuiz.length} câu)
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* SUB-TAB 3: FILL-IN-THE-BLANK CLOZE QUIZ */}
        {lessonTab === 'cloze' && (
          <div className="space-y-3">
            {clozeFinished ? (
              <div className="rounded-3xl border border-slate-200/80 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
                <h2 className="mt-2 text-xl font-black text-slate-900 dark:text-white">
                  Hoàn thành bài lộ trình!
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {selectedLesson.titleVi}
                </p>

                <div className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-teal-50 px-5 py-3 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200">
                  <span className="text-2xl font-black">
                    {clozeScore} / {selectedLesson.clozeQuiz.length}
                  </span>
                  <span className="text-xs font-bold">câu điền đúng</span>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-2.5">
                  <button
                    onClick={() => resetLessonUi('cloze')}
                    className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 py-3 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    <RotateCcw className="h-4 w-4" /> Làm lại
                  </button>
                  {nextLesson ? (
                    <button
                      onClick={() => openLesson(nextLesson)}
                      className="flex items-center justify-center gap-1.5 rounded-2xl bg-teal-600 py-3 text-xs font-extrabold text-white shadow-sm"
                    >
                      Bài tiếp theo <ChevronRight className="h-4 w-4" />
                    </button>
                  ) : (
                    <button
                      onClick={() => setSelectedLessonId(null)}
                      className="rounded-2xl bg-teal-600 py-3 text-xs font-extrabold text-white shadow-sm"
                    >
                      Về lộ trình
                    </button>
                  )}
                </div>
              </div>
            ) : currentQuiz ? (
              <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-500 dark:text-slate-400">
                    Câu {clozeIndex + 1} / {selectedLesson.clozeQuiz.length}
                  </span>
                  <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                    Đúng: {clozeScore}
                  </span>
                </div>

                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-teal-500 transition-all"
                    style={{ width: `${((clozeIndex + 1) / selectedLesson.clozeQuiz.length) * 100}%` }}
                  />
                </div>

                {/* Hint toggles */}
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                    Điền từ thích hợp vào chỗ trống
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => setShowClozePinyin((v) => !v)}
                      className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {showClozePinyin ? 'Ẩn Pinyin' : 'Pinyin'}
                    </button>
                    <button
                      onClick={() => setShowClozeMeaning((v) => !v)}
                      className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {showClozeMeaning ? 'Ẩn gợi ý' : 'Gợi ý nghĩa'}
                    </button>
                  </div>
                </div>

                {/* Cloze sentence with interactive blank slot */}
                <div className="mt-3 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/70">
                  <div className="font-hanzi text-xl font-bold leading-relaxed text-slate-900 dark:text-white">
                    {(() => {
                      const parts = currentQuiz.promptZh.split('____');
                      const isCorrect = pickedOption === currentQuiz.answer;
                      return (
                        <>
                          <span>{parts[0]}</span>
                          <span
                            className={`mx-1 inline-flex min-w-[68px] items-center justify-center rounded-xl border-2 px-2.5 py-0.5 text-lg font-black transition ${
                              checked
                                ? isCorrect
                                  ? 'border-emerald-500 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                                  : 'border-rose-500 bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200'
                                : pickedOption
                                ? 'border-teal-500 bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200'
                                : 'border-dashed border-slate-400 bg-white text-slate-400 dark:border-slate-600 dark:bg-slate-900'
                            }`}
                          >
                            {pickedOption || '____'}
                          </span>
                          <span>{parts.slice(1).join('____')}</span>
                        </>
                      );
                    })()}
                  </div>

                  {showClozePinyin && currentQuiz.promptPy && (
                    <div className="mt-1.5 text-xs font-medium text-teal-700 dark:text-teal-300">
                      {currentQuiz.promptPy}
                    </div>
                  )}
                  {showClozeMeaning && (
                    <div className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      💡 {currentQuiz.promptVi}
                    </div>
                  )}

                  {checked && (
                    <button
                      onClick={() =>
                        speakChinese(
                          currentQuiz.promptZh.replace('____', currentQuiz.answer),
                          settings.speechRate
                        )
                      }
                      className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-teal-700 shadow-xs dark:bg-slate-700 dark:text-teal-300"
                    >
                      <Volume2 className="h-3.5 w-3.5" /> Nghe câu hoàn chỉnh
                    </button>
                  )}
                </div>

                {/* 4 Option Chips */}
                <div className="mt-3.5 grid grid-cols-2 gap-2">
                  {currentQuiz.options.map((opt) => {
                    const isPicked = pickedOption === opt;
                    const isRight = opt === currentQuiz.answer;
                    let cls =
                      'border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
                    if (checked) {
                      if (isRight) {
                        cls =
                          'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200';
                      } else if (isPicked) {
                        cls =
                          'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200';
                      } else {
                        cls = 'border-slate-200 opacity-50 dark:border-slate-800';
                      }
                    } else if (isPicked) {
                      cls =
                        'border-teal-600 bg-teal-50 text-teal-900 ring-2 ring-teal-500/20 dark:bg-teal-950/60 dark:text-teal-200';
                    }

                    return (
                      <button
                        key={opt}
                        disabled={checked}
                        onClick={() => {
                          setPickedOption(opt);
                          speakChinese(opt, settings.speechRate);
                        }}
                        className={`flex items-center justify-between rounded-2xl border px-3.5 py-3 font-hanzi text-lg font-black transition active:scale-[0.98] ${cls}`}
                      >
                        <span>{opt}</span>
                        {checked && isRight && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
                        {checked && isPicked && !isRight && (
                          <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Explanation */}
                {checked && (
                  <div
                    className={`mt-3 rounded-2xl p-3 text-xs leading-relaxed ${
                      pickedOption === currentQuiz.answer
                        ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : 'bg-amber-50 text-amber-950 dark:bg-amber-950/40 dark:text-amber-200'
                    }`}
                  >
                    <strong>
                      {pickedOption === currentQuiz.answer
                        ? 'Chính xác!'
                        : `Đáp án đúng là “${currentQuiz.answer}”.`}
                    </strong>{' '}
                    {currentQuiz.explanation}
                  </div>
                )}

                {!checked ? (
                  <button
                    disabled={!pickedOption}
                    onClick={handleCheckAnswer}
                    className="mt-4 w-full rounded-2xl bg-teal-600 py-3.5 text-sm font-extrabold text-white shadow-sm active:scale-[0.98] disabled:opacity-45"
                  >
                    Kiểm tra đáp án
                  </button>
                ) : (
                  <button
                    onClick={handleNextCloze}
                    className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-slate-900 py-3.5 text-sm font-extrabold text-white active:scale-[0.98] dark:bg-slate-100 dark:text-slate-900"
                  >
                    {clozeIndex + 1 >= selectedLesson.clozeQuiz.length ? 'Hoàn thành & Lưu điểm' : 'Câu tiếp theo'}
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            ) : null}
          </div>
        )}
      </div>
    );
  }

  // ==================== ROADMAP OVERVIEW VIEW ====================
  return (
    <div className="space-y-4 pb-6">
      {/* Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-teal-700 via-teal-600 to-emerald-600 p-5 text-white shadow-lg shadow-teal-900/15">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-100">
              <Compass className="h-4 w-4" /> Học theo lộ trình thực tế
            </div>
            <h1 className="mt-1 text-xl font-black tracking-tight">
              Câu chuyện & Hội thoại HSK 3.0
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-teal-50/90">
              {storyRatioPct.story}% câu chuyện đời sống · {storyRatioPct.dialogue}% hội thoại thực tế, bóc tách từng từ & kiểm tra điền từ.
            </p>
          </div>
          <div className="shrink-0 rounded-2xl bg-white/15 px-3 py-2 text-center backdrop-blur-sm">
            <div className="text-lg font-black">
              {completedCount}/{lessons.length}
            </div>
            <div className="text-[10px] font-semibold text-teal-50">Bài xong</div>
          </div>
        </div>

        <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-white/20">
          <div
            className="h-full rounded-full bg-amber-300 transition-all duration-500"
            style={{ width: `${lessons.length > 0 ? Math.round((completedCount / lessons.length) * 100) : 0}%` }}
          />
        </div>
      </div>

      {/* HSK Level Selector Strip */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {HSK_LEVELS.map((lvl) => {
          const inLvl = lessons.filter((l) => l.hsk === lvl);
          const doneInLvl = inLvl.filter((l) => Boolean(storyProgress[l.id])).length;
          const active = activeLevel === lvl;
          return (
            <button
              key={lvl}
              onClick={() => {
                setActiveLevel(lvl);
                setAiError('');
              }}
              className={`shrink-0 rounded-2xl border px-3 py-2 text-left transition ${
                active
                  ? 'border-teal-600 bg-teal-600 text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <div className="text-xs font-extrabold">{formatHskBadge(lvl)}</div>
              <div className={`text-[10px] font-semibold ${active ? 'text-teal-100' : 'text-slate-400'}`}>
                {doneInLvl}/{inLvl.length} bài
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Level Coverage Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
              levelVocabStats.pct === 100
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300'
            }`}
          >
            {levelVocabStats.pct === 100 && <CheckCircle2 className="h-3 w-3" />}
            Phủ {levelVocabStats.covered.toLocaleString('vi-VN')}/{levelVocabStats.total.toLocaleString('vi-VN')} từ ({levelVocabStats.pct}%)
          </span>
        </div>
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          {levelVocabStats.storyCount} câu chuyện · {levelVocabStats.dialogueCount} hội thoại
        </span>
      </div>

      {/* Lessons List for Active Level */}
      <div className="space-y-2.5">
        {levelLessons.map((lesson) => {
          const done = storyProgress[lesson.id];
          return (
            <button
              key={lesson.id}
              onClick={() => openLesson(lesson)}
              className="flex w-full items-center justify-between gap-3 rounded-3xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition active:scale-[0.99] dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    Bài {lesson.order}
                  </span>
                  <span
                    className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      lesson.kind === 'story'
                        ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                        : 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                    }`}
                  >
                    {lesson.kind === 'story' ? (
                      <>
                        <BookOpenText className="h-3 w-3" /> Câu chuyện
                      </>
                    ) : (
                      <>
                        <MessageCircle className="h-3 w-3" /> Hội thoại
                      </>
                    )}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-400">· {lesson.theme}</span>
                  {lesson.isCustom && (
                    <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                      AI tạo
                    </span>
                  )}
                </div>

                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="font-hanzi text-base font-black text-slate-900 dark:text-white">
                    {lesson.titleZh}
                  </span>
                </div>
                <div className="text-xs font-bold text-teal-700 dark:text-teal-400">
                  {lesson.titleVi}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {lesson.breakdown.length} từ bóc tách · {lesson.clozeQuiz.length} câu điền từ
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1.5">
                {done ? (
                  <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" /> {done.bestScore}/{done.totalQuestions}
                  </span>
                ) : (
                  <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                    <Play className="h-4 w-4 fill-current" />
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Optional AI Dynamic Story Builder from User's Own HSK Vocab */}
      <div className="rounded-3xl border border-indigo-200/80 bg-indigo-50/50 p-4 dark:border-indigo-900/50 dark:bg-indigo-950/20">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-indigo-950 dark:text-indigo-200">
              <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Viết thêm câu chuyện từ kho {formatHskBadge(activeLevel)}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Tự động chọn 6 từ chưa thành thạo ở {formatHskBadge(activeLevel)} để tạo bài đọc đời sống kèm bóc tách từ và bài điền từ vào chỗ trống.
            </p>
          </div>
        </div>

        {aiError && (
          <div className="mt-2.5 flex items-start justify-between gap-2 rounded-2xl bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
            <span className="flex items-start gap-1.5">
              <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {aiError}
            </span>
            {!settings.aiApiKey.trim() && (
              <button
                onClick={onGoSettings}
                className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                Cài đặt
              </button>
            )}
          </div>
        )}

        <button
          disabled={aiBusy}
          onClick={handleGenerateCustomStory}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 py-3 text-xs font-extrabold text-white shadow-xs transition active:scale-[0.98] disabled:opacity-60"
        >
          {aiBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {aiBusy ? 'Đang sáng tác câu chuyện & bài tập...' : `AI tạo thêm Bài ${levelLessons.length + 1} (${formatHskBadge(activeLevel)})`}
        </button>
      </div>
    </div>
  );
};
