import React, { useRef, useState } from 'react';
import {
  Volume2,
  Download,
  Upload,
  Trash2,
  Sparkles,
  Sun,
  Moon,
  Monitor,
  Target,
  Check,
} from 'lucide-react';
import type { UserSettings } from '../types/vocab';
import { speakChinese } from '../utils/speech';

interface SettingsViewProps {
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => Promise<void>;
  onResetAll: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onExportBackup,
  onImportBackup,
  onResetAll,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [msg, setMsg] = useState('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      await onImportBackup(f);
      setMsg('Đã khôi phục dữ liệu sao lưu thành công!');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Lỗi đọc file sao lưu.');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-4 pb-8">
      {msg && (
        <div className="flex items-center justify-between rounded-2xl bg-teal-50 px-4 py-3 text-xs font-bold text-teal-800 dark:bg-teal-950/60 dark:text-teal-200">
          <span className="flex items-center gap-1.5">
            <Check className="h-4 w-4" /> {msg}
          </span>
          <button onClick={() => setMsg('')} className="underline">Đóng</button>
        </div>
      )}

      {/* Daily Goal Settings */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Target className="h-4 w-4 text-teal-600" /> Chỉ tiêu & Lộ trình mỗi ngày
        </h2>

        <div className="mt-4 space-y-4">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-slate-600 dark:text-slate-300">Số từ mới mỗi ngày</span>
              <span className="rounded-lg bg-teal-50 px-2 py-0.5 font-extrabold text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                {settings.dailyNewGoal} từ
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              value={settings.dailyNewGoal}
              onChange={(e) => onUpdateSettings({ dailyNewGoal: Number(e.target.value) })}
              className="mt-2 w-full accent-teal-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-slate-600 dark:text-slate-300">Giới hạn ôn tập tối đa/ngày</span>
              <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-extrabold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {settings.dailyReviewLimit} thẻ
              </span>
            </div>
            <input
              type="range"
              min={20}
              max={400}
              step={20}
              value={settings.dailyReviewLimit}
              onChange={(e) => onUpdateSettings({ dailyReviewLimit: Number(e.target.value) })}
              className="mt-2 w-full accent-teal-600"
            />
          </div>
        </div>
      </div>

      {/* Pronunciation Settings */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Volume2 className="h-4 w-4 text-teal-600" /> Phát âm tiếng Trung (Web Speech)
        </h2>

        <div className="mt-3 space-y-3">
          <label className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
            <span>Tự động đọc khi mở thẻ mới</span>
            <input
              type="checkbox"
              checked={settings.autoSpeak}
              onChange={(e) => onUpdateSettings({ autoSpeak: e.target.checked })}
              className="h-5 w-5 rounded accent-teal-600"
            />
          </label>

          <div>
            <div className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">Tốc độ đọc</div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { rate: 0.65, label: '0.65x Chậm' },
                { rate: 0.85, label: '0.85x Vừa' },
                { rate: 1.0, label: '1.0x Chuẩn' },
              ].map((opt) => (
                <button
                  key={opt.rate}
                  onClick={() => {
                    onUpdateSettings({ speechRate: opt.rate });
                    speakChinese('你好，欢迎学习汉语', opt.rate);
                  }}
                  className={`rounded-xl border py-2 text-xs font-bold transition ${
                    settings.speechRate === opt.rate
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Theme Settings */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">Giao diện</h2>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {(
            [
              ['light', 'Sáng', Sun],
              ['dark', 'Tối', Moon],
              ['system', 'Tự động', Monitor],
            ] as const
          ).map(([val, label, Icon]) => (
            <button
              key={val}
              onClick={() => onUpdateSettings({ theme: val })}
              className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
                settings.theme === val
                  ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200'
                  : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {/* AI Helper Config */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Sparkles className="h-4 w-4 text-indigo-500" /> Trợ lý AI tạo ví dụ thực tế
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          API Key chỉ lưu cục bộ trong trình duyệt điện thoại của bạn, không gửi đi đâu khác ngoài nhà cung cấp AI bạn chọn.
        </p>

        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => onUpdateSettings({ aiProvider: 'gemini', aiModel: 'gemini-2.5-flash' })}
              className={`rounded-xl border py-2 text-xs font-bold ${
                settings.aiProvider === 'gemini'
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200'
                  : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              Google Gemini
            </button>
            <button
              onClick={() => onUpdateSettings({ aiProvider: 'openai', aiModel: 'gpt-4o-mini' })}
              className={`rounded-xl border py-2 text-xs font-bold ${
                settings.aiProvider === 'openai'
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200'
                  : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              OpenAI
            </button>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              API Key ({settings.aiProvider === 'gemini' ? 'Gemini AI Studio' : 'OpenAI'})
            </label>
            <input
              type="password"
              value={settings.aiApiKey}
              onChange={(e) => onUpdateSettings({ aiApiKey: e.target.value })}
              placeholder={settings.aiProvider === 'gemini' ? 'AIzaSy...' : 'sk-...'}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Model
            </label>
            <input
              type="text"
              value={settings.aiModel}
              onChange={(e) => onUpdateSettings({ aiModel: e.target.value })}
              placeholder={settings.aiProvider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>
      </div>

      {/* Backup & Reset */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">Sao lưu & Dữ liệu</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Nên xuất file JSON định kỳ để lưu lại tiến độ khi đổi điện thoại hoặc xóa bộ nhớ trình duyệt.
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            onClick={onExportBackup}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-slate-900 py-3 text-xs font-bold text-white active:scale-95 dark:bg-slate-100 dark:text-slate-900"
          >
            <Download className="h-4 w-4" /> Xuất JSON
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-300 py-3 text-xs font-bold text-slate-700 active:scale-95 dark:border-slate-700 dark:text-slate-200"
          >
            <Upload className="h-4 w-4" /> Nhập JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
          {!confirmReset ? (
            <button
              onClick={() => setConfirmReset(true)}
              className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" /> Xóa toàn bộ tiến độ học
            </button>
          ) : (
            <div className="flex items-center justify-between rounded-2xl bg-rose-50 p-3 dark:bg-rose-950/50">
              <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                Xác nhận xóa hết?
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setConfirmReset(false)}
                  className="rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Hủy
                </button>
                <button
                  onClick={() => {
                    onResetAll();
                    setConfirmReset(false);
                    setMsg('Đã đặt lại toàn bộ tiến độ.');
                  }}
                  className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"
                >
                  Xóa ngay
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
