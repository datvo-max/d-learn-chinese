import type { AIExampleResult, UserSettings, VocabItem } from '../types/vocab';

const PROMPT_TEMPLATE = (word: VocabItem) => `Bạn là giáo viên tiếng Trung thực tế cho người Việt.
Hãy giải thích ngắn gọn cách sử dụng từ vựng sau vào các trường hợp thực tế đời sống/công việc:
- Chữ Hán: ${word.hanzi}
- Pinyin: ${word.pinyin}
- Nghĩa tiếng Việt: ${word.meaning}
- Cấp độ: HSK${word.hsk}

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

function extractJsonObject(raw: string): AIExampleResult {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const jsonSlice = start >= 0 && end >= start ? cleaned.slice(start, end + 1) : cleaned;
  const parsed = JSON.parse(jsonSlice);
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

export async function generateAIExamples(word: VocabItem, settings: UserSettings): Promise<AIExampleResult> {
  const apiKey = settings.aiApiKey.trim();
  if (!apiKey) {
    throw new Error('Chưa nhập API Key trong phần Cài đặt.');
  }
  const prompt = PROMPT_TEMPLATE(word);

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
    return extractJsonObject(text);
  } else {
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
    return extractJsonObject(text);
  }
}
