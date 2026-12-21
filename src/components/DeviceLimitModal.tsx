import React, { useState } from 'react';
import { Laptop, Smartphone, Trash2, AlertTriangle, RefreshCw } from 'lucide-react';
import type { DeviceInfo } from '../types/vocab';

interface DeviceLimitModalProps {
  open: boolean;
  email: string;
  devices: DeviceInfo[];
  busy: boolean;
  onSelectEvict: (targetDeviceId: string | '__oldest__', enableAutoEvict: boolean) => void;
  onCancel: () => void;
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const DeviceLimitModal: React.FC<DeviceLimitModalProps> = ({
  open,
  email,
  devices,
  busy,
  onSelectEvict,
  onCancel,
}) => {
  const [rememberAuto, setRememberAuto] = useState(false);

  if (!open) return null;

  const sorted = [...devices].sort((a, b) => a.lastActiveAt - b.lastActiveAt);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 shadow-2xl sm:rounded-3xl dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Đã đạt giới hạn tối đa 3 thiết bị
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Tài khoản <strong>{email}</strong> hiện đang đăng nhập trên 3 máy khác. Hãy chọn 1 máy để xóa phiên đăng nhập trước khi đồng bộ máy này (dữ liệu đã học trong IndexedDB vẫn được giữ nguyên).
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-2.5">
          {sorted.map((dev, idx) => {
            const isMobile = /iPhone|iPad|Android/i.test(dev.platform || dev.deviceName);
            const Icon = isMobile ? Smartphone : Laptop;
            return (
              <div
                key={dev.deviceId}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/70"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-slate-700 shadow-xs dark:bg-slate-700 dark:text-slate-200">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {dev.deviceName}
                      </span>
                      {idx === 0 && (
                        <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                          Cũ nhất
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Hoạt động: {formatTime(dev.lastActiveAt)}
                    </div>
                  </div>
                </div>

                <button
                  disabled={busy}
                  onClick={() => onSelectEvict(dev.deviceId, rememberAuto)}
                  className="flex shrink-0 items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white transition active:scale-95 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Xóa
                </button>
              </div>
            );
          })}
        </div>

        <label className="mt-4 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
          <input
            type="checkbox"
            checked={rememberAuto}
            onChange={(e) => setRememberAuto(e.target.checked)}
            className="h-4 w-4 rounded accent-teal-600"
          />
          <span>Lần sau tự động xóa máy cũ nhất (không cần hỏi lại)</span>
        </label>

        <div className="mt-4 flex flex-col gap-2">
          <button
            disabled={busy}
            onClick={() => onSelectEvict('__oldest__', rememberAuto)}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 py-3.5 text-sm font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
            Tự động xóa máy cũ nhất & Đăng nhập
          </button>
          <button
            disabled={busy}
            onClick={onCancel}
            className="w-full rounded-2xl border border-slate-200 py-3 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
          >
            Hủy (Giữ chế độ ngoại tuyến trên máy này)
          </button>
        </div>
      </div>
    </div>
  );
};
