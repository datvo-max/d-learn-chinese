import type {
  AIExampleResult,
  HskLevel,
  StoryClozeQuestion,
  StoryLesson,
  StorySegment,
  StoryWordBreakdown,
  UserSettings,
  VocabItem,
} from '../types/vocab';
import { formatHskBadge } from './hskMeta';

const PROMPT_TEMPLATE = (word: VocabItem) => `Bạn là giáo viên tiếng Trung thực tế cho người Việt.
Hãy giải thích ngắn gọn cách sử dụng từ vựng sau vào các trường hợp thực tế đời sống/công việc:
- Chữ Hán: ${word.hanzi}
- Pinyin: ${word.pinyin}
- Nghĩa tiếng Việt: ${word.meaning}
- Cấp độ: ${formatHskBadge(word.hsk, true)}

Trả về DUY NHẤT JSON hợp lệ (không markdown) theo mẫu:
{
  "usageSummary": "Giải thích ngắn gọn 1-2 câu về ngữ cảnh dùng, sắc thái (trang trọng/khẩu ngữ), lưu ý ngữ pháp.",
  "collocations": ["cụm từ hay đi kèm 1 (pinyin - nghĩa)", "cụm từ 2 (pinyin - nghĩa)"],
  "examples": [
    {
      "context": "Tình huống thực tế (vd: Ở công ty / Giao tiếp bạn bè)",
      "zh": "Câu tiếng Trung tự nhiên chứa từ ${word.hanzi}",
      "py": "Pinyin đầy đủ thanh điệu",
      "vi": "Dịch tiếng Việt tự nhiên"
    }
  ]
}
Hãy cung cấp đúng 3 ví dụ thực tế đa dạng tình huống.`;

function extractJsonRecord(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const jsonSlice = start >= 0 && end >= start ? cleaned.slice(start, end + 1) : cleaned;
  return JSON.parse(jsonSlice) as Record<string, unknown>;
}

async function callLLMJson(prompt: string, settings: UserSettings): Promise<Record<string, unknown>> {
  const apiKey = settings.aiApiKey.trim();
  if (!apiKey) {
    throw new Error('Chưa nhập API Key trong phần Cài đặt.');
  }

  if (settings.aiProvider === 'gemini') {
    const model = settings.aiModel.trim() || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.7 },
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Lỗi Gemini API (${res.status}): ${errText.slice(0, 180)}`);
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!text) throw new Error('Gemini không trả về nội dung.');
    return extractJsonRecord(text);
  }

  const model = settings.aiModel.trim() || 'gpt-4o-mini';
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
      temperature: 0.7,
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Lỗi OpenAI API (${res.status}): ${errText.slice(0, 180)}`);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || '';
  if (!text) throw new Error('OpenAI không trả về nội dung.');
  return extractJsonRecord(text);
}

export async function generateAIExamples(word: VocabItem, settings: UserSettings): Promise<AIExampleResult> {
  const parsed = await callLLMJson(PROMPT_TEMPLATE(word), settings);
  return {
    usageSummary: String(parsed.usageSummary || ''),
    collocations: Array.isArray(parsed.collocations) ? parsed.collocations.map(String) : [],
    examples: Array.isArray(parsed.examples)
      ? parsed.examples.map((ex: Record<string, unknown>) => ({
          context: String(ex.context || 'Thực tế'),
          zh: String(ex.zh || ''),
          py: String(ex.py || ''),
          vi: String(ex.vi || ''),
        }))
      : [],
    createdAt: new Date().toISOString(),
  };
}

export async function generateAIStoryLesson(
  level: HskLevel,
  targetWords: VocabItem[],
  kind: 'story' | 'dialogue',
  order: number,
  settings: UserSettings
): Promise<StoryLesson> {
  const wordLines = targetWords
    .map((w) => `- ${w.hanzi} (${w.pinyin}): ${w.meaning}`)
    .join('\n');
  const styleRule =
    kind === 'dialogue'
      ? 'Viết dạng HỘI THOẠI đời sống (2 nhân vật, mỗi câu ghi speaker ngắn gọn).'
      : 'Viết dạng CÂU CHUYỆN đời sống mạch lạc, gần gũi (không cần speaker).';

  const prompt = `Bạn là giáo viên biên soạn giáo trình tiếng Trung cho người Việt.
Hãy tạo 1 bài học trình độ ${formatHskBadge(level)} lồng ghép tự nhiên CÁC TỪ VỰNG SAU:
${wordLines}

Yêu cầu:
1. ${styleRule} Gồm 5 câu tiếng Trung tự nhiên sát trình độ ${formatHskBadge(level)}.
2. Bóc tách đầy đủ từng từ vựng mục tiêu ở trên, giải thích nghĩa trong ngữ cảnh và cách dùng thực tế.
3. Tạo đúng 4 câu kiểm tra điền từ vào chỗ trống ("____") dùng từ vựng trong bài, mỗi câu có đúng 4 đáp án chữ Hán.

Trả về DUY NHẤT JSON hợp lệ:
{
  "titleZh": "Tiêu đề tiếng Trung",
  "titleVi": "Tiêu đề tiếng Việt hấp dẫn",
  "theme": "Chủ đề ngắn (2-3 từ)",
  "summaryVi": "Tóm tắt 1 câu tiếng Việt",
  "segments": [
    ${kind === 'dialogue' ? '{"speaker": "Tên", "zh": "...", "py": "...", "vi": "..."}' : '{"zh": "...", "py": "...", "vi": "..."}'}
  ],
  "breakdown": [
    {
      "hanzi": "Chữ Hán đúng như danh sách",
      "pinyin": "pinyin",
      "pos": "Loại từ tiếng Việt",
      "contextMeaning": "Nghĩa trong bài",
      "explanation": "Giải thích cách dùng, sắc thái, lưu ý ngữ pháp",
      "usagePattern": "Cụm kết hợp hay dùng",
      "sentenceQuote": "Câu trích trong bài"
    }
  ],
  "clozeQuiz": [
    {
      "promptZh": "Câu tiếng Trung có ____ thay cho đáp án",
      "promptPy": "Pinyin câu có ____",
      "promptVi": "Dịch nghĩa tiếng Việt",
      "answer": "Đáp án đúng (chữ Hán)",
      "options": ["Đáp án đúng", "Nhiễu 1", "Nhiễu 2", "Nhiễu 3"],
      "explanation": "Giải thích ngắn gọn vì sao chọn đáp án này"
    }
  ]
}`;

  const parsed = await callLLMJson(prompt, settings);
  const vocabByHanzi = new Map(targetWords.map((w) => [w.hanzi, w]));
  const lessonId = `custom-${level}-${Date.now()}`;

  const segments: StorySegment[] = Array.isArray(parsed.segments)
    ? parsed.segments.map((s: Record<string, unknown>) => ({
        ...(kind === 'dialogue' && s.speaker ? { speaker: String(s.speaker) } : {}),
        zh: String(s.zh || ''),
        py: String(s.py || ''),
        vi: String(s.vi || ''),
      }))
    : [];

  const breakdown: StoryWordBreakdown[] = Array.isArray(parsed.breakdown)
    ? parsed.breakdown.map((b: Record<string, unknown>) => {
        const hz = String(b.hanzi || '');
        const matched = vocabByHanzi.get(hz);
        return {
          ...(matched ? { vocabId: matched.id } : {}),
          hanzi: hz,
          pinyin: String(b.pinyin || matched?.pinyin || ''),
          pos: String(b.pos || ''),
          contextMeaning: String(b.contextMeaning || matched?.meaning || ''),
          explanation: String(b.explanation || ''),
          usagePattern: b.usagePattern ? String(b.usagePattern) : undefined,
          sentenceQuote: b.sentenceQuote ? String(b.sentenceQuote) : undefined,
        };
      })
    : [];

  const clozeQuiz: StoryClozeQuestion[] = Array.isArray(parsed.clozeQuiz)
    ? parsed.clozeQuiz
        .map((q: Record<string, unknown>, idx: number) => {
          const ans = String(q.answer || '');
          const rawOpts = Array.isArray(q.options) ? q.options.map(String) : [];
          const opts = rawOpts.includes(ans) ? rawOpts.slice(0, 4) : [ans, ...rawOpts].slice(0, 4);
          return {
            id: `${lessonId}-q${idx + 1}`,
            promptZh: String(q.promptZh || ''),
            promptPy: q.promptPy ? String(q.promptPy) : undefined,
            promptVi: String(q.promptVi || ''),
            answer: ans,
            options: opts,
            explanation: String(q.explanation || ''),
          };
        })
        .filter((q) => q.promptZh.includes('____') && q.answer && q.options.length >= 2)
    : [];

  if (segments.length === 0 || clozeQuiz.length === 0) {
    throw new Error('AI tạo bài học chưa đủ câu hợp lệ, vui lòng thử lại.');
  }

  return {
    id: lessonId,
    hsk: level,
    order,
    kind,
    titleZh: String(parsed.titleZh || '生活故事'),
    titleVi: String(parsed.titleVi || 'Câu chuyện thực tế'),
    theme: String(parsed.theme || 'Đời sống'),
    summaryVi: String(parsed.summaryVi || ''),
    segments,
    breakdown,
    clozeQuiz,
    isCustom: true,
    createdAt: Date.now(),
  };
}
