import type { FeedbackCategory, VocabFeedbackItem, VocabItem } from '../types/vocab';

export const FEEDBACK_SHEET_ID = '1aEiO2-NUk_hYwn3xHvdphDEh6hQc1TqKvFABxgC6w8U';
export const FEEDBACK_SHEET_URL = `https://docs.google.com/spreadsheets/d/${FEEDBACK_SHEET_ID}/edit`;

export const DEFAULT_FEEDBACK_WEBHOOK_URL = (
  import.meta.env.VITE_FEEDBACK_SHEET_URL ||
  import.meta.env.feedbackSheetUrl ||
  ''
).trim();

export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  meaning: 'Sai nghĩa tiếng Việt',
  pinyin_hanzi: 'Sai Pinyin / Chữ Hán',
  example: 'Ví dụ chưa tự nhiên / sai',
  other: 'Góp ý khác',
};

export function resolveFeedbackWebhookUrl(settingUrl?: string): string {
  return (settingUrl || DEFAULT_FEEDBACK_WEBHOOK_URL || '').trim();
}

export function buildFeedbackItem(
  word: VocabItem,
  category: FeedbackCategory,
  suggestion: string,
  senderEmail?: string | null
): VocabFeedbackItem {
  const now = Date.now();
  const timeDisplay = new Date(now).toLocaleString('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return {
    id: `fb-${word.id}-${now}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: now,
    timeDisplay,
    wordId: word.id,
    hanzi: word.hanzi,
    pinyin: word.pinyin,
    hsk: word.hsk,
    currentMeaning: word.meaning,
    currentExample: `${word.example.zh} (${word.example.py}) — ${word.example.vi}`,
    category,
    suggestion: suggestion.trim(),
    sender: senderEmail || 'Khách (Offline)',
    syncedToSheet: false,
  };
}

export async function sendFeedbackToGoogleSheet(
  item: VocabFeedbackItem,
  webhookUrl: string
): Promise<boolean> {
  const url = webhookUrl.trim();
  if (!url) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;

  const payload = {
    timeDisplay: item.timeDisplay,
    wordId: item.wordId,
    hanzi: item.hanzi,
    pinyin: item.pinyin,
    hsk: `HSK${item.hsk}`,
    currentMeaning: item.currentMeaning,
    currentExample: item.currentExample,
    category: FEEDBACK_CATEGORY_LABELS[item.category],
    suggestion: item.suggestion,
    sender: item.sender,
    status: 'Chờ xử lý',
  };

  try {
    await fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });
    return true;
  } catch {
    return false;
  }
}

export function exportFeedbackCsv(items: VocabFeedbackItem[]): string {
  const headers = [
    'Thời gian',
    'STT',
    'Chữ Hán',
    'Pinyin',
    'Cấp HSK',
    'Nghĩa hiện tại',
    'Ví dụ hiện tại',
    'Loại góp ý',
    'Nội dung sửa chữa',
    'Người gửi',
    'Trạng thái',
  ];
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = items.map((it) =>
    [
      it.timeDisplay,
      it.wordId,
      it.hanzi,
      it.pinyin,
      `HSK${it.hsk}`,
      it.currentMeaning,
      it.currentExample,
      FEEDBACK_CATEGORY_LABELS[it.category],
      it.suggestion,
      it.sender,
      it.syncedToSheet ? 'Đã gửi lên Sheet' : 'Chờ xử lý',
    ]
      .map(esc)
      .join(',')
  );
  return '\uFEFF' + [headers.map(esc).join(','), ...rows].join('\n');
}
