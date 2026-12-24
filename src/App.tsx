import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Home, Layers, Compass, BookOpen, BarChart2, Settings, HelpCircle, VolumeX, X } from 'lucide-react';
import type {
  AIExampleResult,
  CardProgress,
  CloudSyncStatus,
  DailyStat,
  DeviceInfo,
  FeedbackCategory,
  QuizAttempt,
  Rating,
  StoryCompletion,
  StoryLesson,
  UserSettings,
  VocabFeedbackItem,
  VocabItem,
} from './types/vocab';
import {
  buildBackupPayload,
  EMPTY_STATE,
  getOrCreateDeviceId,
  loadPersistedState,
  parseBackupPayload,
  savePersistedState,
  type PersistedState,
} from './utils/storage';
import { auth, isFirebaseConfigured } from './utils/firebase';
import {
  consumeRedirectResult,
  evictDeviceAndRegisterCurrent,
  formatFirebaseError,
  mergePersistedStates,
  pullAndMergeCloudState,
  pushStateToCloud,
  registerOrVerifyDevice,
  removeUserDevice,
  setAutoEvictPreference,
  signInWithGoogle,
  signOutGoogle,
  subscribeCurrentDeviceStatus,
  subscribeRemoteCloudState,
  subscribeUserDevicesList,
} from './utils/cloudSync';
import { calculateStreak, computeNextSM2, getLocalDateStr } from './utils/srs';
import { TodayView } from './components/TodayView';
import { StudySession } from './components/StudySession';
import { RoadmapView } from './components/RoadmapView';
import { VocabBrowser } from './components/VocabBrowser';
import { StatsView } from './components/StatsView';
import { SettingsView } from './components/SettingsView';
import { GuideModal } from './components/GuideModal';
import { DeviceLimitModal } from './components/DeviceLimitModal';
import { FeedbackModal } from './components/FeedbackModal';
import {
  buildFeedbackItem,
  resolveFeedbackWebhookUrl,
  sendFeedbackToGoogleSheet,
} from './utils/feedback';
import { subscribeSpeechIssue } from './utils/speech';
import { migratePersistedState, type IdMigrationMap } from './utils/vocabMigration';

type Tab = 'today' | 'study' | 'roadmap' | 'vocab' | 'stats' | 'settings';

export function App() {
  const [vocab, setVocab] = useState<VocabItem[]>([]);
  const [stories, setStories] = useState<StoryLesson[]>([]);
  const [loadingVocab, setLoadingVocab] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [state, setState] = useState<PersistedState>(EMPTY_STATE);
  const [hydrated, setHydrated] = useState(false);

  const [tab, setTab] = useState<Tab>('today');
  const [studyMode, setStudyMode] = useState<'flashcard' | 'quiz'>('flashcard');
  const [extraBatch, setExtraBatch] = useState<{ date: string; target: number } | null>(null);
  const [sessionQueueIds, setSessionQueueIds] = useState<number[] | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [feedbackWord, setFeedbackWord] = useState<VocabItem | null>(null);
  const [audioWarning, setAudioWarning] = useState('');

  // Firebase Auth & Max-2-Device Cloud Sync State
  const [user, setUser] = useState<User | null>(null);
  const [deviceId, setDeviceId] = useState('');
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>(
    isFirebaseConfigured ? 'signed_out' : 'unconfigured'
  );
  const [cloudError, setCloudError] = useState('');
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [autoEvictOldest, setAutoEvictOldest] = useState(false);
  const [deviceAuthorized, setDeviceAuthorized] = useState(false);
  const [limitModalOpen, setLimitModalOpen] = useState(false);
  const [limitBusy, setLimitBusy] = useState(false);

  const stateRef = useRef<PersistedState>(EMPTY_STATE);
  stateRef.current = state;
  const migrationMapRef = useRef<IdMigrationMap>({});
  const skipNextPushRef = useRef(false);
  const pendingPushRef = useRef(false);

  const [today, setToday] = useState<string>(() => getLocalDateStr());

  // Keep local date fresh across midnight on long-running mobile PWA sessions
  useEffect(() => {
    const checkDate = () => {
      const current = getLocalDateStr();
      setToday((prev) => {
        if (prev !== current) {
          setExtraBatch(null);
          setSessionQueueIds(null);
          return current;
        }
        return prev;
      });
    };
    const timer = window.setInterval(checkDate, 60000);
    window.addEventListener('focus', checkDate);
    document.addEventListener('visibilitychange', checkDate);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', checkDate);
      document.removeEventListener('visibilitychange', checkDate);
    };
  }, []);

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

  // Load vocabulary JSON + stories JSON + ID migration map + persisted IndexedDB state + persistent deviceId
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [vocabRes, storiesRes, migRes, saved, devId] = await Promise.all([
          fetch('/data/vocab.json'),
          fetch('/data/stories.json').catch(() => null),
          fetch('/data/id_migration.json').catch(() => null),
          loadPersistedState(),
          getOrCreateDeviceId(),
        ]);
        if (!vocabRes.ok) throw new Error('Không tải được dữ liệu từ vựng.');
        const data = (await vocabRes.json()) as VocabItem[];
        let loadedStories: StoryLesson[] = [];
        if (storiesRes && storiesRes.ok) {
          loadedStories = (await storiesRes.json()) as StoryLesson[];
        }
        let idMap: IdMigrationMap = {};
        if (migRes && migRes.ok) {
          idMap = (await migRes.json()) as IdMigrationMap;
        }
        if (!active) return;
        migrationMapRef.current = idMap;
        const { state: migrated, changed } = migratePersistedState(saved, idMap);
        if (changed) {
          await savePersistedState(migrated);
        }
        setVocab(data);
        setStories(loadedStories);
        setState(migrated);
        stateRef.current = migrated;
        setDeviceId(devId);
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

  // Persist state locally to IndexedDB on every change (never wiped by auth changes)
  useEffect(() => {
    if (!hydrated) return;
    savePersistedState(state);
  }, [state, hydrated]);

  // Complete Google sign-in + device verification + smart IndexedDB/Cloud merge
  const runCloudHandshake = useCallback(
    async (firebaseUser: User, devId: string) => {
      setCloudStatus('checking');
      setCloudError('');
      try {
        const check = await registerOrVerifyDevice(firebaseUser, devId);
        setDevices(check.devices);
        setAutoEvictOldest(check.autoEvictOldest);

        if (check.status === 'limit_reached') {
          setDeviceAuthorized(false);
          setCloudStatus('limit_reached');
          setLimitModalOpen(true);
          return;
        }

        if (check.evictedDeviceName) {
          setAudioWarning(
            `Đã tự động đăng xuất thiết bị cũ (${check.evictedDeviceName}) theo giới hạn tối đa 3 máy.`
          );
        }

        setCloudStatus('syncing');
        const pulled = await pullAndMergeCloudState(firebaseUser.uid, stateRef.current, devId);
        const { state: merged, changed } = migratePersistedState(pulled, migrationMapRef.current);
        skipNextPushRef.current = !changed;
        setState(merged);
        stateRef.current = merged;
        await savePersistedState(merged);
        setDeviceAuthorized(true);
        setCloudStatus('synced');
      } catch (err) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setCloudStatus('offline_pending');
        } else {
          setCloudStatus('error');
          setCloudError(formatFirebaseError(err));
        }
      }
    },
    []
  );

  // Firebase Auth listener
  useEffect(() => {
    if (!isFirebaseConfigured || !auth || !hydrated || !deviceId) return;
    consumeRedirectResult().catch(() => {});
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      if (!fbUser) {
        setDeviceAuthorized(false);
        setDevices([]);
        setLimitModalOpen(false);
        setCloudStatus('signed_out');
        setCloudError('');
        return;
      }
      runCloudHandshake(fbUser, deviceId);
    });
    return unsub;
  }, [hydrated, deviceId, runCloudHandshake]);

  // Real-time listeners: self-revocation, live device list, and live cross-device state sync
  useEffect(() => {
    if (!user || !deviceId || !deviceAuthorized) return;
    const unsubRevoke = subscribeCurrentDeviceStatus(user.uid, deviceId, () => {
      setDeviceAuthorized(false);
      setDevices([]);
      setCloudStatus('signed_out');
      setAudioWarning(
        'Thiết bị này đã được xóa khỏi danh sách 3 máy đăng nhập. Dữ liệu đã học trên máy vẫn được giữ nguyên.'
      );
      signOutGoogle().catch(() => {});
    });

    const unsubDevices = subscribeUserDevicesList(user.uid, (devs, autoEv) => {
      if (devs.length > 0) setDevices(devs);
      setAutoEvictOldest(autoEv);
    });

    const unsubRemote = subscribeRemoteCloudState(user.uid, deviceId, (cloudPatch) => {
      const mergedRaw = mergePersistedStates(stateRef.current, cloudPatch);
      const { state: merged, changed } = migratePersistedState(mergedRaw, migrationMapRef.current);
      skipNextPushRef.current = !changed;
      setState(merged);
      stateRef.current = merged;
      savePersistedState(merged).catch(() => {});
      setCloudStatus('synced');
    });

    return () => {
      unsubRevoke();
      unsubDevices();
      unsubRemote();
    };
  }, [user, deviceId, deviceAuthorized]);

  // Debounced auto-push to Firestore whenever local state changes while authorized
  useEffect(() => {
    if (!hydrated || !user || !deviceId || !deviceAuthorized) return;
    if (skipNextPushRef.current) {
      skipNextPushRef.current = false;
      return;
    }
    pendingPushRef.current = true;
    const timer = window.setTimeout(async () => {
      try {
        setCloudStatus('syncing');
        await pushStateToCloud(user.uid, deviceId, stateRef.current);
        pendingPushRef.current = false;
        setCloudStatus('synced');
      } catch {
        setCloudStatus(navigator.onLine ? 'error' : 'offline_pending');
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [state, hydrated, user, deviceId, deviceAuthorized]);

  // Flush pending sync when returning online or hiding page on mobile
  useEffect(() => {
    if (!user || !deviceId || !deviceAuthorized) return;
    const flush = async () => {
      if (!pendingPushRef.current) return;
      try {
        await pushStateToCloud(user.uid, deviceId, stateRef.current);
        pendingPushRef.current = false;
        setCloudStatus('synced');
      } catch {
        // retry on next trigger
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        flush();
      } else if (document.visibilityState === 'visible') {
        runCloudHandshake(user, deviceId);
      }
    };
    const onOnline = () => {
      runCloudHandshake(user, deviceId);
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', onOnline);
    };
  }, [user, deviceId, deviceAuthorized, runCloudHandshake]);

  const handleGoogleLogin = async () => {
    setCloudError('');
    await signInWithGoogle();
  };

  const handleGoogleLogout = async () => {
    setDeviceAuthorized(false);
    setLimitModalOpen(false);
    await signOutGoogle();
  };

  const handleSyncNow = async () => {
    if (!user || !deviceId) return;
    await runCloudHandshake(user, deviceId);
  };

  const handleSelectEvictDevice = async (
    targetDeviceId: string | '__oldest__',
    enableAutoEvict: boolean
  ) => {
    if (!user || !deviceId) return;
    setLimitBusy(true);
    try {
      const { devices: updatedList, evictedDeviceName } = await evictDeviceAndRegisterCurrent(
        user.uid,
        deviceId,
        targetDeviceId,
        enableAutoEvict ? true : undefined
      );
      setDevices(updatedList);
      if (enableAutoEvict) setAutoEvictOldest(true);
      setLimitModalOpen(false);

      setCloudStatus('syncing');
      const merged = await pullAndMergeCloudState(user.uid, stateRef.current, deviceId);
      skipNextPushRef.current = true;
      setState(merged);
      stateRef.current = merged;
      await savePersistedState(merged);
      setDeviceAuthorized(true);
      setCloudStatus('synced');
      if (evictedDeviceName) {
        setAudioWarning(`Đã xóa thiết bị "${evictedDeviceName}" và đồng bộ dữ liệu máy này.`);
      }
    } catch (err) {
      setCloudError(formatFirebaseError(err));
    } finally {
      setLimitBusy(false);
    }
  };

  const handleRemoveDevice = async (targetDeviceId: string) => {
    if (!user) return;
    if (targetDeviceId === deviceId) {
      await removeUserDevice(user.uid, targetDeviceId);
      await handleGoogleLogout();
      return;
    }
    const updated = await removeUserDevice(user.uid, targetDeviceId);
    setDevices(updated);
  };

  const handleToggleAutoEvict = async (enabled: boolean) => {
    if (!user) return;
    setAutoEvictOldest(enabled);
    await setAutoEvictPreference(user.uid, enabled);
  };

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
  const activeExtraTarget = extraBatch?.date === today ? extraBatch.target : 0;
  const effectiveNewGoal = Math.max(state.settings.dailyNewGoal, activeExtraTarget);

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
    const remainingNew = Math.max(0, effectiveNewGoal - todayStat.newLearned);
    return {
      dueItems: cappedDue,
      newItemsPool: newPool,
      newRemainingToday: Math.min(newPool.length, remainingNew),
    };
  }, [vocab, state.progress, state.settings, today, todayStat.newLearned, effectiveNewGoal]);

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
    const now = Date.now();
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
      settingsUpdatedAt: now,
      updatedAt: now,
    }));
    // Reset session queue if order/filter changes while not actively studying
    if (patch.dailyNewGoal !== undefined) {
      setExtraBatch(null);
    }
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
          updatedAt: Date.now(),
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
    const currentCeiling = Math.max(
      state.settings.dailyNewGoal,
      todayStat.newLearned,
      activeExtraTarget
    );
    setExtraBatch({ date: today, target: currentCeiling + count });
    const alreadyIds = new Set(activeQueue.map((w) => w.id));
    const extra = newItemsPool.filter((w) => !alreadyIds.has(w.id)).slice(0, count);
    setSessionQueueIds([...activeQueue.map((w) => w.id), ...extra.map((w) => w.id)]);
  };

  const handleStartExtraFromToday = (count: number) => {
    const currentCeiling = Math.max(
      state.settings.dailyNewGoal,
      todayStat.newLearned,
      activeExtraTarget
    );
    setExtraBatch({ date: today, target: currentCeiling + count });
    const nextIds = [...dueItems.map((x) => x.id), ...newItemsPool.slice(0, count).map((x) => x.id)];
    setSessionQueueIds(nextIds);
    setStudyMode('flashcard');
    setTab('study');
  };

  const handleSaveAICache = (id: number, res: AIExampleResult) => {
    setState((prev) => ({
      ...prev,
      aiCache: { ...prev.aiCache, [id]: res },
      updatedAt: Date.now(),
    }));
  };

  const handleSubmitFeedback = useCallback(
    async (word: VocabItem, category: FeedbackCategory, suggestion: string) => {
      const item = buildFeedbackItem(word, category, suggestion, user?.email);
      const webhookUrl = resolveFeedbackWebhookUrl(stateRef.current.settings.feedbackWebhookUrl);
      const sent = await sendFeedbackToGoogleSheet(item, webhookUrl);
      const finalized: VocabFeedbackItem = { ...item, syncedToSheet: sent };

      setState((prev) => ({
        ...prev,
        feedbackLog: [finalized, ...(prev.feedbackLog || [])].slice(0, 100),
        updatedAt: Date.now(),
      }));
      return { sentToSheet: sent };
    },
    [user?.email]
  );

  const handleRetryPendingFeedback = useCallback(async (): Promise<number> => {
    const webhookUrl = resolveFeedbackWebhookUrl(stateRef.current.settings.feedbackWebhookUrl);
    if (!webhookUrl) return 0;
    const list = stateRef.current.feedbackLog || [];
    const pending = list.filter((f) => !f.syncedToSheet);
    if (pending.length === 0) return 0;

    let sentCount = 0;
    const updatedIds = new Set<string>();
    for (const item of pending) {
      const ok = await sendFeedbackToGoogleSheet(item, webhookUrl);
      if (ok) {
        sentCount += 1;
        updatedIds.add(item.id);
      }
    }
    if (sentCount > 0) {
      setState((prev) => ({
        ...prev,
        feedbackLog: (prev.feedbackLog || []).map((f) =>
          updatedIds.has(f.id) ? { ...f, syncedToSheet: true } : f
        ),
        updatedAt: Date.now(),
      }));
    }
    return sentCount;
  }, []);

  // Auto-flush pending feedbacks when webhook URL is available and browser comes online
  useEffect(() => {
    if (!hydrated) return;
    const flushIfReady = () => {
      const webhookUrl = resolveFeedbackWebhookUrl(stateRef.current.settings.feedbackWebhookUrl);
      const hasPending = (stateRef.current.feedbackLog || []).some((f) => !f.syncedToSheet);
      if (!webhookUrl || !hasPending) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      handleRetryPendingFeedback().catch(() => {});
    };
    flushIfReady();
    window.addEventListener('online', flushIfReady);
    return () => window.removeEventListener('online', flushIfReady);
  }, [hydrated, state.settings.feedbackWebhookUrl, handleRetryPendingFeedback]);

  const handleRecordQuizAttempt = useCallback((attempt: QuizAttempt) => {
    setState((prev) => {
      const qs = prev.quizStats;
      const runPct = attempt.total > 0 ? Math.round((attempt.score / attempt.total) * 100) : 0;
      return {
        ...prev,
        quizStats: {
          totalQuizzes: qs.totalQuizzes + 1,
          totalQuestions: qs.totalQuestions + attempt.total,
          totalCorrect: qs.totalCorrect + attempt.score,
          totalPoints: qs.totalPoints + attempt.points,
          bestScorePct: Math.max(qs.bestScorePct, runPct),
          bestCombo: Math.max(qs.bestCombo, attempt.bestCombo),
          history: [attempt, ...qs.history].slice(0, 30),
        },
        updatedAt: Date.now(),
      };
    });
  }, []);

  const handleCompleteStoryLesson = useCallback(
    (lesson: StoryLesson, score: number, total: number) => {
      const studiedIds = lesson.breakdown
        .map((b) => b.vocabId)
        .filter((id): id is number => typeof id === 'number');
      setState((prev) => {
        const prevDone: StoryCompletion | undefined = prev.storyProgress?.[lesson.id];
        const nextEntry: StoryCompletion = {
          lessonId: lesson.id,
          completedAt: Date.now(),
          bestScore: Math.max(prevDone?.bestScore || 0, score),
          totalQuestions: Math.max(prevDone?.totalQuestions || 0, total),
          studiedWordIds: Array.from(
            new Set([...(prevDone?.studiedWordIds || []), ...studiedIds])
          ),
        };
        return {
          ...prev,
          storyProgress: {
            ...(prev.storyProgress || {}),
            [lesson.id]: nextEntry,
          },
          updatedAt: Date.now(),
        };
      });
    },
    []
  );

  const handleSaveCustomStory = useCallback((lesson: StoryLesson) => {
    setState((prev) => ({
      ...prev,
      customStories: [lesson, ...(prev.customStories || [])].slice(0, 20),
      updatedAt: Date.now(),
    }));
  }, []);

  const allStories = useMemo(() => {
    const custom = state.customStories || [];
    return [...stories, ...custom];
  }, [stories, state.customStories]);

  const handleExportBackup = () => {
    const payload = buildBackupPayload(state);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `d-chinese-backup-${today}.json`;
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
    const now = Date.now();
    const nextResetState: PersistedState = {
      ...EMPTY_STATE,
      settings: stateRef.current.settings,
      feedbackLog: stateRef.current.feedbackLog || [],
      customStories: stateRef.current.customStories || [],
      settingsUpdatedAt: stateRef.current.settingsUpdatedAt || now,
      updatedAt: now,
      resetAt: now,
    };
    setState(nextResetState);
    stateRef.current = nextResetState;
    setExtraBatch(null);
    setSessionQueueIds(null);
    if (user && deviceId && deviceAuthorized) {
      skipNextPushRef.current = true;
      pushStateToCloud(user.uid, deviceId, nextResetState).catch(() => {});
    }
  };

  if (loadingVocab) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center dark:bg-slate-950">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-teal-200 border-t-teal-600" />
        <p className="mt-4 text-sm font-bold text-slate-700 dark:text-slate-200">
          Đang tải kho từ vựng HSK 3.0...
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
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="D Chinese"
              className="h-9 w-9 shrink-0 rounded-xl bg-white object-contain p-0.5 ring-1 ring-slate-200 dark:ring-slate-700"
            />
            <div>
              <div className="text-sm font-extrabold leading-tight tracking-tight">D Chinese</div>
              <div className="text-[10px] font-medium text-slate-400">HSK 3.0 · SM-2</div>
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
            eligibleNewCount={newItemsPool.length}
            onUpdateSettings={handleUpdateSettings}
            onStartStudy={(m) => startFreshSession(m)}
            onStartExtraStudy={handleStartExtraFromToday}
            onOpenGuide={() => setGuideOpen(true)}
            onOpenRoadmap={() => setTab('roadmap')}
            storyDoneCount={allStories.filter((l) => Boolean(state.storyProgress?.[l.id])).length}
            storyTotalCount={allStories.length}
            user={user}
            cloudStatus={cloudStatus}
            deviceCount={devices.length}
            onOpenAccountSettings={() => setTab('settings')}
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
            quizStats={state.quizStats}
            settings={state.settings}
            today={today}
            onRateCard={handleRateCard}
            onSaveAICache={handleSaveAICache}
            onUpdateSettings={handleUpdateSettings}
            onRecordQuizAttempt={handleRecordQuizAttempt}
            onStudyWord={(w) => startFreshSession('flashcard', w)}
            onOpenFeedback={(w) => setFeedbackWord(w)}
            onRequestExtraNew={handleRequestExtraNew}
            onGoSettings={() => setTab('settings')}
          />
        )}

        {tab === 'roadmap' && (
          <RoadmapView
            lessons={allStories}
            vocab={vocab}
            progress={state.progress}
            storyProgress={state.storyProgress || {}}
            settings={state.settings}
            onCompleteLesson={handleCompleteStoryLesson}
            onSaveCustomStory={handleSaveCustomStory}
            onStudyWord={(w) => startFreshSession('flashcard', w)}
            onOpenFeedback={(w) => setFeedbackWord(w)}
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
            onOpenFeedback={(w) => setFeedbackWord(w)}
            onSaveAICache={handleSaveAICache}
            onGoSettings={() => setTab('settings')}
          />
        )}

        {tab === 'stats' && (
          <StatsView
            vocab={vocab}
            progress={state.progress}
            dailyStats={state.dailyStats}
            quizStats={state.quizStats}
            streak={streak}
          />
        )}

        {tab === 'settings' && (
          <SettingsView
            settings={state.settings}
            user={user}
            cloudStatus={cloudStatus}
            cloudError={cloudError}
            devices={devices}
            currentDeviceId={deviceId}
            autoEvictOldest={autoEvictOldest}
            feedbackLog={state.feedbackLog || []}
            onGoogleLogin={handleGoogleLogin}
            onGoogleLogout={handleGoogleLogout}
            onSyncNow={handleSyncNow}
            onRemoveDevice={handleRemoveDevice}
            onToggleAutoEvict={handleToggleAutoEvict}
            onUpdateSettings={handleUpdateSettings}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetAll={handleResetAll}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 h-[var(--nav-height)] border-t border-slate-200 bg-white pb-safe dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-xl items-center justify-around px-0.5 pt-2">
          {(
            [
              { id: 'today', label: 'Hôm nay', Icon: Home },
              { id: 'study', label: 'Học thẻ', Icon: Layers, badge: badgeCount },
              { id: 'roadmap', label: 'Lộ trình', Icon: Compass },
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
                className={`relative flex min-w-0 flex-1 flex-col items-center gap-0.5 py-1 transition ${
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
                <span className="whitespace-nowrap text-[10px] font-bold">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <GuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      <FeedbackModal
        word={feedbackWord}
        onClose={() => setFeedbackWord(null)}
        onSubmit={handleSubmitFeedback}
      />

      <DeviceLimitModal
        open={limitModalOpen}
        email={user?.email || ''}
        devices={devices}
        busy={limitBusy}
        onSelectEvict={handleSelectEvictDevice}
        onCancel={handleGoogleLogout}
      />
    </div>
  );
}

export default App;
