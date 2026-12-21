import React, { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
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
  Cloud,
  CloudOff,
  LogOut,
  Smartphone,
  Laptop,
  RefreshCw,
  Flag,
  ExternalLink,
} from 'lucide-react';
import type { CloudSyncStatus, DeviceInfo, UserSettings, VocabFeedbackItem } from '../types/vocab';
import { speakChinese } from '../utils/speech';
import {
  DEFAULT_FEEDBACK_WEBHOOK_URL,
  exportFeedbackCsv,
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_SHEET_URL,
  resolveFeedbackWebhookUrl,
} from '../utils/feedback';

interface SettingsViewProps {
  settings: UserSettings;
  user: User | null;
  cloudStatus: CloudSyncStatus;
  cloudError: string;
  devices: DeviceInfo[];
  currentDeviceId: string;
  autoEvictOldest: boolean;
  feedbackLog: VocabFeedbackItem[];
  onGoogleLogin: () => Promise<void>;
  onGoogleLogout: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onRemoveDevice: (deviceId: string) => Promise<void>;
  onToggleAutoEvict: (enabled: boolean) => Promise<void>;
  onRetryPendingFeedback: () => Promise<number>;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => Promise<void>;
  onResetAll: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  user,
  cloudStatus,
  cloudError,
  devices,
  currentDeviceId,
  autoEvictOldest,
  feedbackLog,
  onGoogleLogin,
  onGoogleLogout,
  onSyncNow,
  onRemoveDevice,
  onToggleAutoEvict,
  onRetryPendingFeedback,
  onUpdateSettings,
  onExportBackup,
  onImportBackup,
  onResetAll,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [msg, setMsg] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [retryBusy, setRetryBusy] = useState(false);

  const pendingFeedbackCount = feedbackLog.filter((f) => !f.syncedToSheet).length;
  const activeWebhookUrl = resolveFeedbackWebhookUrl(settings.feedbackWebhookUrl);

  const handleExportFeedbackCsv = () => {
    const csv = exportFeedbackCsv(feedbackLog);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hsk5000-gop-y-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRetryFeedback = async () => {
    setRetryBusy(true);
    try {
      const sent = await onRetryPendingFeedback();
      setMsg(sent > 0 ? `Đã gửi thành công ${sent} góp ý lên Google Sheet!` : 'Chưa gửi được. Kiểm tra kết nối mạng hoặc link Apps Script.');
    } finally {
      setRetryBusy(false);
    }
  };

  const handleLoginClick = async () => {
    setAuthBusy(true);
    try {
      await onGoogleLogin();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Không thể đăng nhập Google.');
    } finally {
      setAuthBusy(false);
    }
  };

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

      {/* Google Account & Max 2 Devices Cloud Sync */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            {cloudStatus === 'unconfigured' || !user ? (
              <CloudOff className="h-4 w-4 text-slate-400" />
            ) : (
              <Cloud className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            )}
            Tài khoản Google & Đồng bộ (Tối đa 3 máy)
          </h2>
          {user && (
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[10px] font-bold text-teal-700 dark:bg-teal-950 dark:text-teal-300">
              {cloudStatus === 'syncing'
                ? 'Đang đồng bộ...'
                : cloudStatus === 'synced'
                ? 'Đã đồng bộ'
                : cloudStatus === 'offline_pending'
                ? 'Chờ mạng'
                : `${devices.length}/3 máy`}
            </span>
          )}
        </div>

        {cloudError && (
          <div className="mt-2.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
            {cloudError}
          </div>
        )}

        {cloudStatus === 'unconfigured' ? (
          <div className="mt-3 rounded-2xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
            Chưa cấu hình biến môi trường Firebase. Dữ liệu học hiện tại vẫn được lưu an toàn trên <strong>IndexedDB</strong> của máy này; sau khi thêm cấu hình Firebase trên Vercel, nút đăng nhập Google sẽ kích hoạt ngay và tự gộp dữ liệu cũ.
          </div>
        ) : !user ? (
          <div className="mt-3 space-y-2.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Đăng nhập vào tài khoản Google để lưu tiến trình học tập và đồng bộ giữa các thiết bị. Tiến trình đã học trước đó sẽ được đồng bộ tiếp tục.
            </p>
            <button
              onClick={handleLoginClick}
              disabled={authBusy}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white py-3 text-xs font-extrabold text-slate-800 shadow-xs transition active:scale-[0.98] disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
              </svg>
              {authBusy ? 'Đang kết nối Google...' : 'Đăng nhập bằng tài khoản Google'}
            </button>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {/* Signed-in user profile row */}
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
              <div className="flex min-w-0 items-center gap-2.5">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Avatar'}
                    className="h-9 w-9 shrink-0 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-600 text-xs font-bold text-white">
                    {(user.displayName || user.email || 'U')[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                    {user.displayName || 'Người dùng Google'}
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {user.email}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  onClick={() => onSyncNow()}
                  disabled={cloudStatus === 'syncing'}
                  className="flex items-center gap-1 rounded-xl bg-teal-600 px-2.5 py-1.5 text-[11px] font-bold text-white active:scale-95 disabled:opacity-60"
                  title="Đồng bộ ngay"
                >
                  <RefreshCw className={`h-3 w-3 ${cloudStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  Đồng bộ
                </button>
                <button
                  onClick={() => onGoogleLogout()}
                  className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  title="Đăng xuất (vẫn giữ dữ liệu trên máy)"
                >
                  <LogOut className="h-3 w-3" />
                </button>
              </div>
            </div>

            {/* Active devices (max 2) */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                <span>Thiết bị đang đăng nhập ({devices.length}/3)</span>
              </div>
              <div className="space-y-2">
                {devices.map((dev) => {
                  const isCurrent = dev.deviceId === currentDeviceId;
                  const isMobile = /iPhone|iPad|Android/i.test(dev.platform || dev.deviceName);
                  const DevIcon = isMobile ? Smartphone : Laptop;
                  return (
                    <div
                      key={dev.deviceId}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 px-3 py-2 dark:border-slate-800"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <DevIcon className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                              {dev.deviceName}
                            </span>
                            {isCurrent && (
                              <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                Máy này
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Hoạt động:{' '}
                            {new Date(dev.lastActiveAt).toLocaleString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => onRemoveDevice(dev.deviceId)}
                        className="shrink-0 rounded-xl bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-600 active:scale-95 dark:bg-rose-950/60 dark:text-rose-300"
                      >
                        {isCurrent ? 'Đăng xuất' : 'Xóa máy'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
              <span>Tự động xóa máy cũ nhất khi đăng nhập máy thứ 4</span>
              <input
                type="checkbox"
                checked={autoEvictOldest}
                onChange={(e) => onToggleAutoEvict(e.target.checked)}
                className="h-4 w-4 shrink-0 rounded accent-teal-600"
              />
            </label>
          </div>
        )}
      </div>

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

      {/* Feedback & Google Sheet Integration */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Flag className="h-4 w-4 text-amber-500" /> Góp ý sửa từ & Google Sheet
          </h2>
          <a
            href={FEEDBACK_SHEET_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
          >
            Mở Sheet <ExternalLink className="h-3 w-3" />
          </a>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Các góp ý sửa nghĩa/ví dụ sẽ được tổng hợp vào Google Sheet của <strong>williamdat10@gmail.com</strong>.
        </p>

        <div className="mt-3 space-y-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Google Apps Script Web App URL {DEFAULT_FEEDBACK_WEBHOOK_URL ? '(đã cấu hình sẵn trên Vercel)' : '(dán link /exec)'}
            </label>
            <input
              type="url"
              value={settings.feedbackWebhookUrl ?? ''}
              onChange={(e) => onUpdateSettings({ feedbackWebhookUrl: e.target.value })}
              placeholder={DEFAULT_FEEDBACK_WEBHOOK_URL || 'https://script.google.com/macros/s/.../exec'}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pendingFeedbackCount > 0 && (
              <button
                onClick={handleRetryFeedback}
                disabled={retryBusy || !activeWebhookUrl}
                className="flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${retryBusy ? 'animate-spin' : ''}`} />
                Gửi lại {pendingFeedbackCount} mục chờ
              </button>
            )}
            {feedbackLog.length > 0 && (
              <button
                onClick={handleExportFeedbackCsv}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" /> Xuất CSV ({feedbackLog.length})
              </button>
            )}
          </div>

          {feedbackLog.length > 0 && (
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-2xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
              {feedbackLog.slice(0, 8).map((fb) => (
                <div
                  key={fb.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white px-2.5 py-2 text-[11px] dark:bg-slate-800"
                >
                  <div className="min-w-0">
                    <div className="truncate font-bold text-slate-800 dark:text-slate-100">
                      #{fb.wordId} {fb.hanzi} · {FEEDBACK_CATEGORY_LABELS[fb.category]}
                    </div>
                    <div className="truncate text-slate-500 dark:text-slate-400">{fb.suggestion}</div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      fb.syncedToSheet
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    }`}
                  >
                    {fb.syncedToSheet ? 'Đã gửi' : 'Chờ gửi'}
                  </span>
                </div>
              ))}
            </div>
          )}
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
