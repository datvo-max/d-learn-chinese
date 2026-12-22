import React from 'react';
import {
  X,
  BookOpen,
  Sparkles,
  Volume2,
  Repeat,
  ShieldCheck,
  Target,
  CheckCircle2,
} from 'lucide-react';

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
}

export const GuideModal: React.FC<GuideModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 shadow-2xl sm:rounded-3xl dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
              <BookOpen className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Hướng dẫn & Nguyên tắc học tập
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Phương pháp lặp lại ngắt quãng SM-2 cho kho từ vựng HSK 3.0
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-full bg-slate-100 p-1.5 text-slate-500 dark:bg-slate-800 dark:text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
          {/* Section 1: 4-step daily flow */}
          <section className="rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800/70">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-teal-700 dark:text-teal-400">
              <Target className="h-4 w-4" /> Quy trình học 4 bước mỗi ngày
            </h3>
            <ol className="mt-2.5 space-y-2">
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-600 text-[11px] font-bold text-white">1</span>
                <span>
                  <strong>Ưu tiên ôn từ đến hạn trước:</strong> Hệ thống tự xếp các từ đến hạn ôn SM-2 lên đầu phiên, sau đó mới đến số từ mới theo chỉ tiêu ngày (mặc định 20 từ/ngày).
                </span>
              </li>
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-600 text-[11px] font-bold text-white">2</span>
                <span>
                  <strong>Nhìn chữ Hán & nghe phát âm trước:</strong> Tự nhớ lại nghĩa và thanh điệu trong 2–3 giây, bấm <em>Đọc chậm</em> hoặc <em>Phát âm</em> để luyện tai.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-600 text-[11px] font-bold text-white">3</span>
                <span>
                  <strong>Lật thẻ & đọc câu ví dụ thực tế:</strong> Kiểm tra Pinyin, nghĩa tiếng Việt, từ loại và bấm <em>Nghe câu</em> để học cách dùng trong giao tiếp thật.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-600 text-[11px] font-bold text-white">4</span>
                <span>
                  <strong>Chấm điểm trung thực ở thanh neo bên dưới:</strong> Chọn 1 trong 4 mức <strong>Dễ / Tốt / Khó / Quên</strong> để app tự tính ngày ôn tiếp theo.
                </span>
              </li>
            </ol>
          </section>

          {/* Section 2: SM-2 Rating Guide */}
          <section className="rounded-2xl border border-slate-200/80 p-3.5 dark:border-slate-800">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-white">
              <Repeat className="h-4 w-4 text-teal-600" /> Ý nghĩa 4 mức đánh giá (SM-2)
            </h3>
            <div className="mt-2.5 grid grid-cols-1 gap-2">
              <div className="rounded-xl bg-sky-50 p-2.5 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200">
                <strong>Dễ:</strong> Nhớ ngay lập tức cả chữ, thanh điệu và nghĩa → Giãn chu kỳ ôn rất nhanh (4 ngày → 8 ngày → nhân hệ số dễ).
              </div>
              <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                <strong>Tốt:</strong> Nhớ chính xác sau khi suy nghĩ một chút → Chu kỳ chuẩn (1 ngày → 6 ngày → nhân hệ số Ease).
              </div>
              <div className="rounded-xl bg-amber-50 p-2.5 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                <strong>Khó:</strong> Nhớ lờ mờ, nhầm thanh điệu hoặc mất nhiều sức nhớ → Rút ngắn thời gian ôn để gặp lại sớm hơn.
              </div>
              <div className="rounded-xl bg-rose-50 p-2.5 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
                <strong>Quên:</strong> Không nhớ nghĩa/cách đọc → Reset tiến độ thẻ và <strong>đưa lại vào hàng đợi học ngay trong phiên</strong> (sau 3 thẻ) đến khi bạn nhớ được.
              </div>
            </div>
          </section>

          {/* Section 3: 5 Core Learning Principles */}
          <section className="rounded-2xl bg-teal-50/60 p-3.5 dark:bg-teal-950/30">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-teal-800 dark:text-teal-300">
              <CheckCircle2 className="h-4 w-4" /> 5 Nguyên tắc ghi nhớ lâu kho từ vựng HSK 3.0
            </h3>
            <ul className="mt-2.5 space-y-2">
              <li>
                <strong>1. Đều đặn quan trọng hơn số lượng:</strong> Duy trì 15–25 từ mới/ngày để giữ chuỗi Streak. Nếu học quá nhiều (50–100 từ/ngày), lượng từ ôn tập sau 1 tuần sẽ dồn rất nặng.
              </li>
              <li>
                <strong>2. Không "ăn gian" khi bấm điểm:</strong> Nếu quên thanh điệu hoặc đoán mò, hãy bấm <em>Khó</em> hoặc <em>Quên</em>. Thuật toán SM-2 chỉ hiệu quả khi bạn đánh giá đúng trí nhớ thật.
              </li>
              <li>
                <strong>3. Học qua ngữ cảnh thực tế:</strong> Luôn đọc to câu ví dụ đi kèm. Với từ khó/trừu tượng ở HSK 5–6, có thể nhập Gemini/OpenAI Key trong <em>Cài đặt</em> để dùng nút <Sparkles className="inline h-3 w-3 text-indigo-500" /> <em>Tạo ví dụ AI</em>.
              </li>
              <li>
                <strong>4. Đi từ HSK 1 → HSK 9:</strong> Nên giữ lộ trình mặc định từ dễ đến khó để nắm chắc từ vựng cốt lõi trước khi học từ cao cấp.
              </li>
              <li>
                <strong>5. Phát âm & Sao lưu:</strong> Trên iPhone, hãy tắt cần gạt im lặng và tăng âm lượng khi bấm <Volume2 className="inline h-3 w-3" />. Định kỳ vào <em>Cài đặt → Xuất JSON</em> để sao lưu tiến độ.
              </li>
            </ul>
          </section>

          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 p-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 shrink-0 text-teal-600" />
            <span>
              Mẹo: Khi dùng lâu dài trên iOS/Android, dữ liệu được lưu offline ngay trên máy (IndexedDB), không cần tài khoản.
            </span>
          </div>
        </div>

        <button
          onClick={onClose}
          className="mt-5 w-full rounded-2xl bg-teal-600 py-3.5 text-sm font-bold text-white shadow-sm active:scale-[0.98]"
        >
          Đã hiểu, bắt đầu học ngay
        </button>
      </div>
    </div>
  );
};
