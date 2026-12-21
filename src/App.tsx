import { useCallback, useEffect, useMemo, useState } from 'react';
import { Home, Layers, BookOpen, BarChart2, Settings, HelpCircle, VolumeX, X } from 'lucide-react';
import type {
  AIExampleResult,
  CardProgress,
  DailyStat,
  Rating,
  UserSettings,
  VocabItem,
} from './types/vocab';
import {
  buildBackupPayload,
  EMPTY_STATE,
  loadPersistedState,
  parseBackupPayload,
  savePersistedState,
  type PersistedState,
} from './utils/storage';
import { calculateStreak, computeNextSM2, getLocalDateStr } from './utils/srs';
import { TodayView } from './components/TodayView';
import { StudySession } from './components/StudySession';
import { VocabBrowser } from './components/VocabBrowser';
import { StatsView } from './components/StatsView';
import { SettingsView } from './components/SettingsView';
import { GuideModal } from './components/GuideModal';
import { subscribeSpeechIssue } from './utils/speech';

type Tab = 'today' | 'study' | 'vocab' | 'stats' | 'settings';

export function App() {
  const [vocab, setVocab] = useState<VocabItem[]>([]);
  const [loadingVocab, setLoadingVocab] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [state, setState] = useState<PersistedState>(EMPTY_STATE);
  const [hydrated, setHydrated] = useState(false);

  const [tab, setTab] = useState<Tab>('today');
  const [studyMode, setStudyMode] = useState<'flashcard' | 'quiz'>('flashcard');
  const [extraNewAllowance, setExtraNewAllowance] = useState(0);
  const [sessionQueueIds, setSessionQueueIds] = useState<number[] | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [audioWarning, setAudioWarning] = useState('');

  const today = getLocalDateStr();

  // Listen for speech playback failures (e.g. muted/silent mode/blocked audio)
  useEffect(() => {
    const unsub = subscribeSpeechIssue((msg) => {
      setAudioWarning(msg);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!audioWarning) return;
    const t = window.setTimeout(() => setAudioWarning(''), 6500);
    return () => window.clearTimeout(t);
  }, [audioWarning]);

  // Load vocabulary JSON + persisted state
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [vocabRes, saved] = await Promise.all([
          fetch('/data/vocab.json'),
          loadPersistedState(),
        ]);
        if (!vocabRes.ok) throw new Error('Không tải được dữ liệu từ vựng.');
        const data = (await vocabRes.json()) as VocabItem[];
        if (!active) return;
        setVocab(data);
        setState(saved);
        setHydrated(true);
      } catch (err) {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Lỗi tải dữ liệu.');
      } finally {
        if (active) setLoadingVocab(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Persist state on change
  useEffect(() => {
    if (!hydrated) return;
    savePersistedState(state);
  }, [state, hydrated]);

  // Apply theme
  useEffect(() => {
    const root = document.documentElement;
    const apply = (dark: boolean) => {
      root.classList.toggle('dark', dark);
    };
    if (state.settings.theme === 'dark') {
      apply(true);
    } else if (state.settings.theme === 'light') {
      apply(false);
    } else {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      apply(mq.matches);
      const listener = (e: MediaQueryListEvent) => apply(e.matches);
      mq.addEventListener('change', listener);
      return () => mq.removeEventListener('change', listener);
    }
  }, [state.settings.theme]);

  const vocabMap = useMemo(() => {
    const m = new Map<number, VocabItem>();
    for (const v of vocab) m.set(v.id, v);
    return m;
  }, [vocab]);

  const todayStat: DailyStat = state.dailyStats[today] ?? {
    date: today,
    newLearned: 0,
    reviewed: 0,
    correct: 0,
    totalAttempts: 0,
  };

  const streak = useMemo(() => calculateStreak(state.dailyStats, today), [state.dailyStats, today]);

  // Calculate due review items & eligible new items
  const { dueItems, newItemsPool, newRemainingToday } = useMemo(() => {
    const due: VocabItem[] = [];
    const newPool: VocabItem[] = [];
    const hskF = state.settings.hskFilter;

    for (const item of vocab) {
      const prog = state.progress[item.id];
      if (prog && prog.repetitions > 0) {
        if (prog.dueDate <= today) {
          due.push(item);
        }
      } else {
        if (hskF === 0 || item.hsk === hskF) {
          newPool.push(item);
        }
      }
    }

    due.sort((a, b) => {
      const pa = state.progress[a.id];
      const pb = state.progress[b.id];
      return (pa?.dueDate || '').localeCompare(pb?.dueDate || '') || a.id - b.id;
    });

    newPool.sort((a, b) => {
      if (state.settings.studyOrder === 'hsk') {
        return a.hsk - b.hsk || a.id - b.id;
      }
      return a.id - b.id;
    });

    const cappedDue = due.slice(0, state.settings.dailyReviewLimit);
    const remainingNew = Math.max(0, state.settings.dailyNewGoal - todayStat.newLearned) + extraNewAllowance;
    return {
      dueItems: cappedDue,
      newItemsPool: newPool,
      newRemainingToday: Math.min(newPool.length, remainingNew),
    };
  }, [vocab, state.progress, state.settings, today, todayStat.newLearned, extraNewAllowance]);

  // Build active study queue
  const activeQueue = useMemo(() => {
    if (sessionQueueIds !== null) {
      return sessionQueueIds.map((id) => vocabMap.get(id)).filter((x): x is VocabItem => Boolean(x));
    }
    const newSlice = newItemsPool.slice(0, newRemainingToday);
    // Interleave slightly or reviews first then new words
    return [...dueItems, ...newSlice];
  }, [sessionQueueIds, vocabMap, dueItems, newItemsPool, newRemainingToday]);

  const startFreshSession = useCallback(
    (mode: 'flashcard' | 'quiz', customFirstWord?: VocabItem) => {
      const newSlice = newItemsPool.slice(0, newRemainingToday);
      let ids = [...dueItems.map((x) => x.id), ...newSlice.map((x) => x.id)];
      if (customFirstWord) {
        ids = [customFirstWord.id, ...ids.filter((id) => id !== customFirstWord.id)];
      }
      setSessionQueueIds(ids);
      setStudyMode(mode);
      setTab('study');
    },
    [dueItems, newItemsPool, newRemainingToday]
  );

  // Sync queue when user taps "Study" tab directly
  const handleSelectTab = (nextTab: Tab) => {
    if (nextTab === 'study' && sessionQueueIds === null) {
      const newSlice = newItemsPool.slice(0, newRemainingToday);
      setSessionQueueIds([...dueItems.map((x) => x.id), ...newSlice.map((x) => x.id)]);
    }
    setTab(nextTab);
  };

  const handleUpdateSettings = (patch: Partial<UserSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
    // Reset session queue if order/filter changes while not actively studying
    if (patch.studyOrder !== undefined || patch.hskFilter !== undefined || patch.dailyNewGoal !== undefined) {
      setSessionQueueIds(null);
    }
  };

  const handleRateCard = useCallback(
    (word: VocabItem, rating: Rating, isNew: boolean) => {
      setState((prev) => {
        const prevProg: CardProgress | undefined = prev.progress[word.id];
        const { next, reQueueInSession } = computeNextSM2(prevProg, word.id, rating, today);

        const curDay: DailyStat = prev.dailyStats[today] ?? {
          date: today,
          newLearned: 0,
          reviewed: 0,
          correct: 0,
          totalAttempts: 0,
        };

        const updatedDay: DailyStat = {
          ...curDay,
          totalAttempts: curDay.totalAttempts + 1,
          correct: curDay.correct + (rating >= 3 ? 1 : 0),
          newLearned: curDay.newLearned + (!reQueueInSession && isNew ? 1 : 0),
          reviewed: curDay.reviewed + (!reQueueInSession && !isNew ? 1 : 0),
        };

        return {
          ...prev,
          progress: { ...prev.progress, [word.id]: next },
          dailyStats: { ...prev.dailyStats, [today]: updatedDay },
        };
      });

      setSessionQueueIds((prevIds) => {
        const base = prevIds ?? activeQueue.map((w) => w.id);
        const rest = base.slice(1);
        if (rating === 1) {
          // Re-insert 3 cards later in session so user immediately practices again
          const insertPos = Math.min(3, rest.length);
          return [...rest.slice(0, insertPos), word.id, ...rest.slice(insertPos)];
        }
        return rest;
      });
    },
    [today, activeQueue]
  );

  const handleRequestExtraNew = (count: number) => {
    setExtraNewAllowance((x) => x + count);
    const alreadyIds = new Set(activeQueue.map((w) => w.id));
    const extra = newItemsPool.filter((w) => !alreadyIds.has(w.id)).slice(0, count);
    setSessionQueueIds([...activeQueue.map((w) => w.id), ...extra.map((w) => w.id)]);
  };

  const handleSaveAICache = (id: number, res: AIExampleResult) => {
    setState((prev) => ({
      ...prev,
      aiCache: { ...prev.aiCache, [id]: res },
    }));
  };

  const handleExportBackup = () => {
    const payload = buildBackupPayload(state);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hsk5000-backup-${today}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (file: File) => {
    const text = await file.text();
    const restored = parseBackupPayload(text);
    setState(restored);
    setSessionQueueIds(null);
  };

  const handleResetAll = () => {
    setState((prev) => ({
      ...EMPTY_STATE,
      settings: prev.settings,
    }));
    setExtraNewAllowance(0);
    setSessionQueueIds(null);
  };

  if (loadingVocab) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center dark:bg-slate-950">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-teal-200 border-t-teal-600" />
        <p className="mt-4 text-sm font-bold text-slate-700 dark:text-slate-200">
          Đang tải kho 5.078 từ vựng HSK...
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center dark:bg-slate-950">
        <p className="text-sm font-bold text-rose-600">{loadError}</p>
      </div>
    );
  }

  const badgeCount = dueItems.length + newRemainingToday;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Compact Bar - solid background avoids iOS Chrome PWA status bar haze */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 pb-3 pt-safe dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-600 font-hanzi text-base font-black text-white">
              汉
            </span>
            <div>
              <div className="text-sm font-extrabold leading-tight tracking-tight">HSK 5000</div>
              <div className="text-[10px] font-medium text-slate-400">Lặp lại ngắt quãng SM-2</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="text-right text-xs font-bold text-teal-700 dark:text-teal-400">
              {todayStat.newLearned}/{state.settings.dailyNewGoal} mới · {todayStat.reviewed} ôn
            </div>
            <button
              onClick={() => setGuideOpen(true)}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600 transition active:scale-95 dark:bg-slate-800 dark:text-slate-300"
              title="Hướng dẫn & Nguyên tắc học"
              aria-label="Hướng dẫn & Nguyên tắc học"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Audio Warning Toast */}
      {audioWarning && (
        <div className="fixed left-4 right-4 top-20 z-40 mx-auto max-w-lg">
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-semibold text-amber-950 shadow-lg dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
            <VolumeX className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="flex-1 leading-relaxed">{audioWarning}</span>
            <button
              onClick={() => setAudioWarning('')}
              className="rounded-lg p-1 text-amber-700 hover:bg-amber-200/60 dark:text-amber-300"
              aria-label="Đóng thông báo"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className={`mx-auto max-w-xl px-4 pt-4 ${tab === 'study' ? 'pb-36' : 'pb-24'}`}>
        {tab === 'today' && (
          <TodayView
            vocab={vocab}
            progress={state.progress}
            todayStat={todayStat}
            streak={streak}
            settings={state.settings}
            dueCount={dueItems.length}
            newRemainingToday={newRemainingToday}
            onUpdateSettings={handleUpdateSettings}
            onStartStudy={(m) => startFreshSession(m)}
            onOpenGuide={() => setGuideOpen(true)}
          />
        )}

        {tab === 'study' && (
          <StudySession
            mode={studyMode}
            onModeChange={setStudyMode}
            queue={activeQueue}
            allVocab={vocab}
            progress={state.progress}
            aiCache={state.aiCache}
            settings={state.settings}
            today={today}
            onRateCard={handleRateCard}
            onSaveAICache={handleSaveAICache}
            onRequestExtraNew={handleRequestExtraNew}
            onGoSettings={() => setTab('settings')}
          />
        )}

        {tab === 'vocab' && (
          <VocabBrowser
            vocab={vocab}
            progress={state.progress}
            aiCache={state.aiCache}
            settings={state.settings}
            onStudyWord={(w) => startFreshSession('flashcard', w)}
            onSaveAICache={handleSaveAICache}
            onGoSettings={() => setTab('settings')}
          />
        )}

        {tab === 'stats' && (
          <StatsView
            vocab={vocab}
            progress={state.progress}
            dailyStats={state.dailyStats}
            streak={streak}
          />
        )}

        {tab === 'settings' && (
          <SettingsView
            settings={state.settings}
            onUpdateSettings={handleUpdateSettings}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetAll={handleResetAll}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 h-[var(--nav-height)] border-t border-slate-200 bg-white pb-safe dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-xl items-center justify-around px-1 pt-2">
          {(
            [
              { id: 'today', label: 'Hôm nay', Icon: Home },
              { id: 'study', label: 'Học thẻ', Icon: Layers, badge: badgeCount },
              { id: 'vocab', label: 'Kho từ', Icon: BookOpen },
              { id: 'stats', label: 'Thống kê', Icon: BarChart2 },
              { id: 'settings', label: 'Cài đặt', Icon: Settings },
            ] as const
          ).map(({ id, label, Icon, ...rest }) => {
            const active = tab === id;
            const badge = 'badge' in rest ? rest.badge : 0;
            return (
              <button
                key={id}
                onClick={() => handleSelectTab(id)}
                className={`relative flex flex-1 flex-col items-center gap-0.5 py-1 transition ${
                  active ? 'text-teal-600 dark:text-teal-400' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                <div className="relative">
                  <Icon className={`h-5 w-5 ${active ? 'stroke-[2.5]' : 'stroke-[2]'}`} />
                  {badge > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 min-w-[16px] rounded-full bg-rose-500 px-1 text-center text-[9px] font-extrabold leading-4 text-white">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-bold">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <GuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}

export default App;
