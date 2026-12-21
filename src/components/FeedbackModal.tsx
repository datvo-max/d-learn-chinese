import React, { useState } from 'react';
import { X, Flag, Send, CheckCircle2, Loader2 } from 'lucide-react';
import type { FeedbackCategory, VocabItem } from '../types/vocab';
import { FEEDBACK_CATEGORY_LABELS } from '../utils/feedback';
import { HSK_COLORS } from '../utils/hskMeta';

interface FeedbackModalProps {
  word: VocabItem | null;
  hasWebhook: boolean;
  onClose: () => void;
  onSubmit: (word: VocabItem, category: FeedbackCategory, suggestion: string) => Promise<{
    sentToSheet: boolean;
  }>;
}

const PLACEHOLDERS: Record<FeedbackCategory, string> = {
  meaning: 'Ví dụ: Nghĩa đúng nên là "...", bỏ chữ "..."',
  pinyin_hanzi: 'Ví dụ: Pinyin đúng phải là "...", hoặc chữ Hán đúng là "..."',
  example: 'Ví dụ: Câu ví dụ tiếng Việt dịch chưa mượt, nên sửa thành "..."',
  other: 'Nhập nội dung bạn muốn góp ý hoặc chỉnh sửa cho từ này...',
};

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  word,
  hasWebhook,
  onClose,
  onSubmit,
}) => {
  const [category, setCategory] = useState<FeedbackCategory>('meaning');
  const [suggestion, setSuggestion] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [doneInfo, setDoneInfo] = useState<{ sentToSheet: boolean } | null>(null);
  const [error, setError] = useState('');

  if (!word) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suggestion.trim()) {
      setError('Vui lòng nhập nội dung bạn muốn góp ý hoặc sửa chữa.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await onSubmit(word, category, suggestion);
      setDoneInfo(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu góp ý.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setSuggestion('');
    setCategory('meaning');
    setDoneInfo(null);
    setError('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={handleClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 shadow-2xl sm:rounded-3xl dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/70 dark:text-amber-400">
              <Flag className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Góp ý sửa chữa từ vựng
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Tổng hợp về Google Sheet để nâng cấp kho 5.078 từ
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="rounded-full bg-slate-100 p-1.5 text-slate-500 dark:bg-slate-800 dark:text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Word Snapshot */}
        <div className="mt-3 rounded-2xl bg-slate-50 p-3 text-xs dark:bg-slate-800/70">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="font-hanzi text-xl font-black text-slate-900 dark:text-white">
                {word.hanzi}
              </span>
              <span className="font-bold text-teal-600 dark:text-teal-400">{word.pinyin}</span>
            </div>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${HSK_COLORS[word.hsk].badge}`}>
              HSK {word.hsk} · #{word.id}
            </span>
          </div>
          <div className="mt-1 text-slate-700 dark:text-slate-200">
            <strong>Nghĩa:</strong> {word.meaning}
          </div>
          <div className="mt-1 text-slate-500 dark:text-slate-400">
            <strong>Ví dụ:</strong> {word.example.zh} — {word.example.vi}
          </div>
        </div>

        {doneInfo ? (
          <div className="mt-5 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
            <h3 className="mt-2 text-base font-extrabold text-slate-900 dark:text-white">
              {doneInfo.sentToSheet ? 'Đã gửi lên Google Sheet!' : 'Đã lưu góp ý trên máy!'}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {doneInfo.sentToSheet
                ? 'Cảm ơn bạn! Góp ý cho từ #' + word.id + ' đã được ghi vào bảng tổng hợp để sửa kho từ vựng.'
                : 'Góp ý đã được lưu vào bộ nhớ máy. Khi có mạng và kết nối Apps Script URL trong Cài đặt, mục này sẽ tự gửi lên Google Sheet (hoặc bạn có thể xuất CSV).'}
            </p>
            <button
              onClick={handleClose}
              className="mt-5 w-full rounded-2xl bg-teal-600 py-3.5 text-sm font-bold text-white"
            >
              Đóng & Tiếp tục học
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Loại vấn đề cần sửa
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(Object.keys(FEEDBACK_CATEGORY_LABELS) as FeedbackCategory[]).map((cat) => (
                  <button
                    type="button"
                    key={cat}
                    onClick={() => setCategory(cat)}
                    className={`rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition ${
                      category === cat
                        ? 'border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                        : 'border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {FEEDBACK_CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Nội dung sửa chữa đề xuất
              </label>
              <textarea
                rows={4}
                value={suggestion}
                onChange={(e) => setSuggestion(e.target.value)}
                placeholder={PLACEHOLDERS[category]}
                className="w-full rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            {!hasWebhook && (
              <div className="rounded-xl bg-slate-100 px-3 py-2 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Chưa gắn link Apps Script của Google Sheet — góp ý vẫn được lưu vào danh sách chờ trên máy và có thể gửi lên Sheet/xuất CSV sau trong <strong>Cài đặt</strong>.
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 py-3.5 text-sm font-bold text-white shadow-sm active:scale-[0.98] disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Gửi góp ý sửa từ
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
