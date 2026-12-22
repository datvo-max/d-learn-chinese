export const HSK_LEVELS = [1, 2, 3, 4, 5, 6, 7] as const;

export function formatHskBadge(hsk: number, compact = false): string {
  if (hsk === 7) return compact ? 'HSK7-9' : 'HSK 7-9';
  return compact ? `HSK${hsk}` : `HSK ${hsk}`;
}

export const HSK_COLORS: Record<number, { badge: string; bar: string; ring: string; label: string }> = {
  1: {
    badge: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600',
    bar: 'bg-slate-500',
    ring: 'ring-slate-400',
    label: 'HSK 1 · Cơ bản',
  },
  2: {
    badge: 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
    bar: 'bg-orange-500',
    ring: 'ring-orange-400',
    label: 'HSK 2 · Sơ cấp',
  },
  3: {
    badge: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    bar: 'bg-amber-500',
    ring: 'ring-amber-400',
    label: 'HSK 3 · Trung sơ cấp',
  },
  4: {
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    bar: 'bg-emerald-500',
    ring: 'ring-emerald-400',
    label: 'HSK 4 · Trung cấp',
  },
  5: {
    badge: 'bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
    bar: 'bg-violet-500',
    ring: 'ring-violet-400',
    label: 'HSK 5 · Trung cao cấp',
  },
  6: {
    badge: 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    bar: 'bg-sky-500',
    ring: 'ring-sky-400',
    label: 'HSK 6 · Cao cấp',
  },
  7: {
    badge: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    bar: 'bg-rose-500',
    ring: 'ring-rose-400',
    label: 'HSK 7-9 · Cao cấp mở rộng',
  },
};

export const POS_LABELS: Record<string, string> = {
  n: 'Danh từ',
  nr: 'Tên riêng',
  ns: 'Địa danh',
  nt: 'Tổ chức',
  nz: 'Danh từ riêng',
  v: 'Động từ',
  vd: 'Phó động từ',
  vn: 'Danh động từ',
  a: 'Tính từ',
  ad: 'Phó tính từ',
  an: 'Danh tính từ',
  d: 'Phó từ',
  m: 'Số từ',
  q: 'Lượng từ',
  r: 'Đại từ',
  p: 'Giới từ',
  c: 'Liên từ',
  u: 'Trợ từ',
  e: 'Thán từ',
  o: 'Tượng thanh',
  i: 'Thành ngữ',
  l: 'Quán dụng ngữ',
  f: 'Phương vị từ',
  t: 'Thời gian từ',
  s: 'Xứ sở từ',
  b: 'Khu biệt từ',
  z: 'Trạng thái từ',
  y: 'Ngữ khí từ',
};

export function formatPosList(pos?: string[]): string[] {
  if (!pos || pos.length === 0) return [];
  const seen = new Set<string>();
  const res: string[] = [];
  for (const p of pos) {
    const label = POS_LABELS[p.toLowerCase()];
    if (label && !seen.has(label)) {
      seen.add(label);
      res.push(label);
    }
  }
  return res.slice(0, 3);
}

export function normalizeSearch(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/ü/g, 'u')
    .replace(/\s+/g, '');
}
