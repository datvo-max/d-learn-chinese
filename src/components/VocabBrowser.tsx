import React, { useMemo, useState } from 'react';
import { Search, Volume2, X, Sparkles, BookOpen, Play, Loader2, Flag } from 'lucide-react';
import type { AIExampleResult, CardProgress, UserSettings, VocabItem } from '../types/vocab';
import { formatHskBadge, formatPosList, HSK_COLORS, HSK_LEVELS, normalizeSearch } from '../utils/hskMeta';
import { speakChinese } from '../utils/speech';
import { generateAIExamples } from '../utils/aiHelper';

interface VocabBrowserProps {
  vocab: VocabItem[];
  progress: Record<number, CardProgress>;
  aiCache: Record<number, AIExampleResult>;
  settings: UserSettings;
  onStudyWord: (word: VocabItem) => void;
  onOpenFeedback: (word: VocabItem) => void;
  onSaveAICache: (id: number, res: AIExampleResult) => void;
  onGoSettings: () => void;
}

const STATE_LABELS: Record<string, { label: string; cls: string }> = {
  new: { label: 'Chưa học', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400' },
  learning: { label: 'Đang học', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  review: { label: 'Đang ôn', cls: 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300' },
  mastered: { label: 'Thành thạo', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' },
};

export const VocabBrowser: React.FC<VocabBrowserProps> = ({
  vocab,
  progress,
  aiCache,
  settings,
  onStudyWord,
  onOpenFeedback,
  onSaveAICache,
  onGoSettings,
}) => {
  const [query, setQuery] = useState('');
  const [hskFilter, setHskFilter] = useState<number>(0);
  const [stateFilter, setStateFilter] = useState<'all' | 'new' | 'learning' | 'review' | 'mastered'>('all');
  const [limit, setLimit] = useState(50);
  const [selected, setSelected] = useState<VocabItem | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const filtered = useMemo(() => {
    const qRaw = query.trim().toLowerCase();
    const qNorm = normalizeSearch(qRaw);
    const numQuery = qRaw.startsWith('#') ? Number(qRaw.slice(1)) : /^\d+$/.test(qRaw) ? Number(qRaw) : NaN;

    return vocab.filter((v) => {
      if (hskFilter !== 0 && v.hsk !== hskFilter) return false;
      const st = progress[v.id]?.state ?? 'new';
      if (stateFilter !== 'all' && st !== stateFilter) return false;
      if (!qRaw) return true;
      if (!Number.isNaN(numQuery) && v.id === numQuery) return true;
      if (v.hanzi.includes(qRaw)) return true;
      if (normalizeSearch(v.pinyin).includes(qNorm)) return true;
      if (v.meaning.toLowerCase().includes(qRaw) || normalizeSearch(v.meaning).includes(qNorm)) return true;
      return false;
    });
  }, [vocab, progress, query, hskFilter, stateFilter]);

  const visible = filtered.slice(0, limit);

  const handleGenerateAI = async (word: VocabItem) => {
    if (!settings.aiApiKey.trim()) {
      setAiError('Bạn chưa nhập API Key. Vào Cài đặt để thêm Gemini hoặc OpenAI key.');
      return;
    }
    setAiLoading(true);
    setAiError('');
    try {
      const res = await generateAIExamples(word, settings);
      onSaveAICache(word.id, res);
    } catch (e) {
      setAiError(e instanceof Error ? e.message : 'Lỗi khi gọi AI.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-3 pb-6">
      {/* Search Bar */}
      <div className="sticky top-0 z-10 -mx-1 bg-slate-50/95 px-1 pb-2 pt-1 backdrop-blur-md dark:bg-slate-950/95">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(50);
            }}
            placeholder="Tìm chữ Hán, pinyin (không dấu), nghĩa Việt hoặc #STT..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-white"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* HSK Chips */}
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {[0, ...HSK_LEVELS].map((lvl) => (
            <button
              key={lvl}
              onClick={() => {
                setHskFilter(lvl);
                setLimit(50);
              }}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                hskFilter === lvl
                  ? 'border-teal-600 bg-teal-600 text-white'
                  : lvl === 0
                  ? 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                  : HSK_COLORS[lvl].badge
              }`}
            >
              {lvl === 0 ? 'Tất cả' : formatHskBadge(lvl)}
            </button>
          ))}
        </div>

        {/* State Chips */}
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                ['all', 'Mọi trạng thái'],
                ['new', 'Chưa học'],
                ['learning', 'Đang học'],
                ['review', 'Đang ôn'],
                ['mastered', 'Thành thạo'],
              ] as const
            ).map(([val, lbl]) => (
              <button
                key={val}
                onClick={() => {
                  setStateFilter(val);
                  setLimit(50);
                }}
                className={`shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-semibold transition ${
                  stateFilter === val
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <span className="shrink-0 text-[11px] font-semibold text-slate-400">
            {filtered.length} từ
          </span>
        </div>
      </div>

      {/* Results List */}
      <div className="space-y-2">
        {visible.map((item) => {
          const st = progress[item.id]?.state ?? 'new';
          const badge = STATE_LABELS[st];
          return (
            <div
              key={item.id}
              onClick={() => {
                setSelected(item);
                setAiError('');
              }}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs transition active:scale-[0.99] dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="font-hanzi text-xl font-black text-slate-900 dark:text-white">
                    {item.hanzi}
                  </span>
                  <span className="text-xs font-bold text-teal-600 dark:text-teal-400">
                    {item.pinyin}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-300">
                  {item.meaning}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <div className="flex flex-col items-end gap-1">
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${HSK_COLORS[item.hsk].badge}`}>
                    {formatHskBadge(item.hsk, true)}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                    {badge.label}
                  </span>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    speakChinese(item.hanzi, settings.speechRate);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700 active:scale-90 dark:bg-teal-950/60 dark:text-teal-300"
                  title="Nghe phát âm"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}

        {visible.length < filtered.length && (
          <button
            onClick={() => setLimit((l) => l + 60)}
            className="w-full rounded-2xl border border-slate-200 bg-white py-3 text-xs font-bold text-teal-700 dark:border-slate-800 dark:bg-slate-900 dark:text-teal-400"
          >
            Xem thêm ({filtered.length - visible.length} từ còn lại)
          </button>
        )}

        {filtered.length === 0 && (
          <div className="rounded-3xl bg-white p-8 text-center text-sm text-slate-500 dark:bg-slate-900 dark:text-slate-400">
            Không tìm thấy từ vựng phù hợp.
          </div>
        )}
      </div>

      {/* Word Detail Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 shadow-2xl sm:rounded-3xl dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${HSK_COLORS[selected.hsk].badge}`}>
                  {formatHskBadge(selected.hsk)}
                </span>
                {selected.hsk2Level && selected.hsk2Level !== selected.hsk && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    Cũ: HSK {selected.hsk2Level}
                  </span>
                )}
                {selected.hsk3Change === 'new' && (
                  <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                    Mới HSK 3.0
                  </span>
                )}
                {selected.hsk3Change === 'hsk2_only' && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    HSK 2.0 cũ
                  </span>
                )}
                <span className="text-xs font-medium text-slate-400">STT #{selected.id}</span>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="rounded-full bg-slate-100 p-1.5 text-slate-500 dark:bg-slate-800 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="font-hanzi text-4xl font-black text-slate-900 dark:text-white">
                    {selected.hanzi}
                  </span>
                  {selected.traditional && selected.traditional !== selected.hanzi && (
                    <span className="font-hanzi text-lg font-bold text-slate-400 dark:text-slate-500">
                      ({selected.traditional})
                    </span>
                  )}
                </div>
                <div className="mt-1 text-base font-bold text-teal-600 dark:text-teal-400">
                  {selected.pinyin}
                </div>
              </div>
              <button
                onClick={() => speakChinese(selected.hanzi, settings.speechRate)}
                className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-md active:scale-95"
              >
                <Volume2 className="h-6 w-6" />
              </button>
            </div>

            <div className="mt-3 text-lg font-extrabold text-slate-900 dark:text-white">
              {selected.meaning}
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {formatPosList(selected.pos).map((tag) => (
                <span
                  key={tag}
                  className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                >
                  {tag}
                </span>
              ))}
              {selected.radical && (
                <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  Bộ: <span className="font-hanzi font-bold">{selected.radical}</span>
                </span>
              )}
              {selected.classifiers && selected.classifiers.length > 0 && (
                <span className="rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                  Lượng từ: <span className="font-hanzi">{selected.classifiers.join(', ')}</span>
                </span>
              )}
            </div>

            {/* Example */}
            <div className="mt-4 rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800/70">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase text-teal-700 dark:text-teal-400">
                  <BookOpen className="h-3.5 w-3.5" />
                  Cách dùng thực tế {selected.example.topic ? `· ${selected.example.topic}` : ''}
                </span>
                <button
                  onClick={() => speakChinese(selected.example.zh, settings.speechRate)}
                  className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-teal-700 shadow-xs dark:bg-slate-700 dark:text-teal-300"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Nghe câu
                </button>
              </div>
              <div className="mt-2 font-hanzi text-base font-bold text-slate-900 dark:text-white">
                {selected.example.zh}
              </div>
              <div className="mt-0.5 text-xs font-medium text-teal-700 dark:text-teal-300">
                {selected.example.py}
              </div>
              <div className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                {selected.example.vi}
              </div>
              {selected.usageNote && (
                <div className="mt-2 border-t border-slate-200 pt-2 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
                  <strong>Ghi chú:</strong> {selected.usageNote}
                </div>
              )}
            </div>

            {/* AI Section */}
            <div className="mt-3 rounded-2xl border border-indigo-200/70 bg-indigo-50/50 p-3.5 dark:border-indigo-900/60 dark:bg-indigo-950/25">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                  <Sparkles className="h-4 w-4" /> Ví dụ mở rộng (AI)
                </span>
                <button
                  onClick={() => handleGenerateAI(selected)}
                  disabled={aiLoading}
                  className="flex items-center gap-1 rounded-full bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white disabled:opacity-60"
                >
                  {aiLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                  {aiCache[selected.id] ? 'Tạo mới' : 'Tạo ví dụ AI'}
                </button>
              </div>
              {aiError && (
                <div className="mt-2 text-xs text-rose-600 dark:text-rose-400">
                  {aiError}{' '}
                  {!settings.aiApiKey.trim() && (
                    <button
                      onClick={() => {
                        setSelected(null);
                        onGoSettings();
                      }}
                      className="font-bold underline"
                    >
                      Mở Cài đặt
                    </button>
                  )}
                </div>
              )}
              {aiCache[selected.id] && (
                <div className="mt-2.5 space-y-2 text-xs">
                  <p className="text-slate-700 dark:text-slate-200">{aiCache[selected.id].usageSummary}</p>
                  {aiCache[selected.id].examples.map((ex, i) => (
                    <div key={i} className="rounded-xl bg-white p-2.5 dark:bg-slate-800">
                      <div className="flex justify-between">
                        <span className="text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400">
                          {ex.context}
                        </span>
                        <button onClick={() => speakChinese(ex.zh, settings.speechRate)}>
                          <Volume2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-300" />
                        </button>
                      </div>
                      <div className="mt-1 font-hanzi text-sm font-bold text-slate-900 dark:text-white">{ex.zh}</div>
                      <div className="text-[11px] text-teal-700 dark:text-teal-300">{ex.py}</div>
                      <div className="text-slate-700 dark:text-slate-200">{ex.vi}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-4 flex gap-2">
              <button
                onClick={() => {
                  const w = selected;
                  setSelected(null);
                  onStudyWord(w);
                }}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-teal-600 py-3.5 text-sm font-bold text-white shadow-md active:scale-[0.98]"
              >
                <Play className="h-4 w-4 fill-white" /> Đưa vào học thẻ ngay
              </button>
              <button
                onClick={() => {
                  const w = selected;
                  setSelected(null);
                  onOpenFeedback(w);
                }}
                className="flex items-center justify-center gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-sm font-bold text-amber-800 active:scale-[0.98] dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
              >
                <Flag className="h-4 w-4" /> Góp ý sửa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
