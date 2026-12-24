import {
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import type {
  AIExampleResult,
  CardProgress,
  DailyStat,
  DeviceInfo,
  QuizAttempt,
  QuizStats,
  StoryCompletion,
  StoryLesson,
  UserSettings,
  VocabFeedbackItem,
} from '../types/vocab';
import { auth, db, googleProvider, isFirebaseConfigured } from './firebase';
import { DEFAULT_QUIZ_STATS, DEFAULT_SETTINGS, type PersistedState } from './storage';

export const MAX_DEVICES = 3;

export function formatFirebaseError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : String(err || '');
  if (code === 'auth/operation-not-allowed') {
    return 'Chưa bật đăng nhập Google trong Firebase Console (Authentication → Sign-in method → Google → Enable).';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Tên miền chưa được cấp phép trên Firebase (Authentication → Settings → Authorized domains).';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Bạn đã đóng cửa sổ đăng nhập Google.';
  }
  if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
    return 'Chưa cấp quyền Firestore Rules (xem hướng dẫn trong FIREBASE_SETUP.md).';
  }
  return msg || 'Lỗi kết nối Firebase.';
}

export function detectDeviceInfo(): { deviceName: string; platform: string } {
  if (typeof navigator === 'undefined') {
    return { deviceName: 'Trình duyệt Web', platform: 'Web' };
  }
  const ua = navigator.userAgent || '';
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  let os = 'Máy tính';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS/i.test(ua)) os = 'Mac';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Trình duyệt';
  if (isStandalone) browser = 'App PWA';
  else if (/CriOS|Chrome/i.test(ua) && !/Edg/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua)) browser = 'Safari';
  else if (/Edg/i.test(ua)) browser = 'Edge';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';

  return {
    deviceName: `${os} (${browser})`,
    platform: os,
  };
}

export function pickBetterCard(
  a: CardProgress | undefined,
  b: CardProgress | undefined
): CardProgress | undefined {
  if (!a) return b;
  if (!b) return a;

  const dateA = a.lastReviewed || '';
  const dateB = b.lastReviewed || '';
  if (dateA !== dateB) {
    return dateA > dateB ? a : b;
  }
  if (a.repetitions !== b.repetitions) {
    return a.repetitions > b.repetitions ? a : b;
  }
  if (a.interval !== b.interval) {
    return a.interval > b.interval ? a : b;
  }
  return a.lapses >= b.lapses ? a : b;
}

/**
 * Smart non-destructive merge between existing local IndexedDB state and Cloud Firestore state.
 * Respects newer settingsUpdatedAt across devices and resetAt across devices without losing local IndexedDB data.
 */
export function mergePersistedStates(
  local: PersistedState,
  cloud: Partial<PersistedState> | null | undefined
): PersistedState {
  if (!cloud) return local;

  const localSettingsTs = local.settingsUpdatedAt || 0;
  const cloudSettingsTs = cloud.settingsUpdatedAt || 0;
  const localSettingsObj = local.settings || DEFAULT_SETTINGS;
  const cloudSettingsObj = (cloud.settings || {}) as Partial<UserSettings>;

  // Whichever device updated settings more recently wins (except secret aiApiKey which stays local-only)
  const mergedSettings: UserSettings =
    cloudSettingsTs > localSettingsTs
      ? {
          ...DEFAULT_SETTINGS,
          ...localSettingsObj,
          ...cloudSettingsObj,
          aiApiKey: localSettingsObj.aiApiKey || '',
        }
      : {
          ...DEFAULT_SETTINGS,
          ...cloudSettingsObj,
          ...localSettingsObj,
          aiApiKey: localSettingsObj.aiApiKey || '',
        };

  const mergedSettingsTs = Math.max(localSettingsTs, cloudSettingsTs);
  const localResetTs = local.resetAt || 0;
  const cloudResetTs = cloud.resetAt || 0;
  const localUpdatedTs = local.updatedAt || 0;
  const cloudUpdatedTs = cloud.updatedAt || 0;
  const mergedResetTs = Math.max(localResetTs, cloudResetTs);

  // Merge feedbackLog cleanly across devices (never wiped by learning-progress reset)
  const fbMap = new Map<string, VocabFeedbackItem>();
  for (const fb of cloud.feedbackLog || []) fbMap.set(fb.id, fb);
  for (const fb of local.feedbackLog || []) {
    const prev = fbMap.get(fb.id);
    fbMap.set(fb.id, prev ? { ...fb, syncedToSheet: fb.syncedToSheet || prev.syncedToSheet } : fb);
  }
  const mergedFeedbackLog = Array.from(fbMap.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 100);

  // Merge custom AI stories (keep unique IDs, newest first, capped at 20)
  const csMap = new Map<string, StoryLesson>();
  for (const st of cloud.customStories || []) csMap.set(st.id, st);
  for (const st of local.customStories || []) csMap.set(st.id, st);
  const mergedCustomStories = Array.from(csMap.values())
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 20);

  const hasCoreFields = cloud.progress !== undefined || cloud.resetAt !== undefined;

  // If Cloud performed a full reset strictly newer than Local's last edit, honor Cloud reset
  if (hasCoreFields && cloudResetTs > localResetTs && cloudResetTs > localUpdatedTs) {
    return {
      settings: mergedSettings,
      progress: cloud.progress || {},
      dailyStats: cloud.dailyStats || {},
      aiCache: cloud.aiCache || {},
      quizStats: cloud.quizStats || DEFAULT_QUIZ_STATS,
      feedbackLog: mergedFeedbackLog,
      storyProgress: cloud.storyProgress || {},
      customStories: mergedCustomStories,
      settingsUpdatedAt: mergedSettingsTs,
      updatedAt: Math.max(cloudUpdatedTs, cloudResetTs),
      resetAt: mergedResetTs,
    };
  }

  // If Local performed a full reset strictly newer than Cloud's last edit, honor Local reset
  if (hasCoreFields && localResetTs > cloudResetTs && localResetTs > cloudUpdatedTs) {
    return {
      ...local,
      settings: mergedSettings,
      feedbackLog: mergedFeedbackLog,
      customStories: mergedCustomStories,
      settingsUpdatedAt: mergedSettingsTs,
      resetAt: mergedResetTs,
    };
  }

  const mergedProgress: Record<number, CardProgress> = {};
  const allCardIds = new Set<string>([
    ...Object.keys(cloud.progress || {}),
    ...Object.keys(local.progress || {}),
  ]);
  for (const key of allCardIds) {
    const id = Number(key);
    const chosen = pickBetterCard(local.progress?.[id], cloud.progress?.[id]);
    if (chosen) mergedProgress[id] = chosen;
  }

  const mergedDailyStats: Record<string, DailyStat> = {};
  const allDates = new Set<string>([
    ...Object.keys(cloud.dailyStats || {}),
    ...Object.keys(local.dailyStats || {}),
  ]);
  for (const date of allDates) {
    const l = local.dailyStats?.[date];
    const c = cloud.dailyStats?.[date];
    if (l && c) {
      mergedDailyStats[date] = {
        date,
        newLearned: Math.max(l.newLearned, c.newLearned),
        reviewed: Math.max(l.reviewed, c.reviewed),
        correct: Math.max(l.correct, c.correct),
        totalAttempts: Math.max(l.totalAttempts, c.totalAttempts),
      };
    } else if (l || c) {
      mergedDailyStats[date] = (l || c)!;
    }
  }

  const mergedAiCache: Record<number, AIExampleResult> = {
    ...(cloud.aiCache || {}),
    ...(local.aiCache || {}),
  };

  // Merge QuizStats cleanly by deduplicating attempt IDs
  const localQ = local.quizStats || DEFAULT_QUIZ_STATS;
  const cloudQ = cloud.quizStats || DEFAULT_QUIZ_STATS;
  const attemptMap = new Map<string, QuizAttempt>();
  for (const a of cloudQ.history || []) attemptMap.set(a.id, a);
  for (const a of localQ.history || []) attemptMap.set(a.id, a);
  const mergedHistory = Array.from(attemptMap.values())
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 30);

  const mergedQuizStats: QuizStats = {
    totalQuizzes: Math.max(localQ.totalQuizzes, cloudQ.totalQuizzes, mergedHistory.length),
    totalQuestions: Math.max(localQ.totalQuestions, cloudQ.totalQuestions),
    totalCorrect: Math.max(localQ.totalCorrect, cloudQ.totalCorrect),
    totalPoints: Math.max(localQ.totalPoints, cloudQ.totalPoints),
    bestScorePct: Math.max(localQ.bestScorePct, cloudQ.bestScorePct),
    bestCombo: Math.max(localQ.bestCombo, cloudQ.bestCombo),
    history: mergedHistory,
  };

  // Merge storyProgress cleanly keeping highest score and union of studied words
  const mergedStoryProgress: Record<string, StoryCompletion> = {};
  const allStoryIds = new Set<string>([
    ...Object.keys(cloud.storyProgress || {}),
    ...Object.keys(local.storyProgress || {}),
  ]);
  for (const sid of allStoryIds) {
    const l = local.storyProgress?.[sid];
    const c = cloud.storyProgress?.[sid];
    if (l && c) {
      mergedStoryProgress[sid] = {
        lessonId: sid,
        completedAt: Math.max(l.completedAt, c.completedAt),
        bestScore: Math.max(l.bestScore, c.bestScore),
        totalQuestions: Math.max(l.totalQuestions, c.totalQuestions),
        studiedWordIds: Array.from(new Set([...(l.studiedWordIds || []), ...(c.studiedWordIds || [])])),
      };
    } else if (l || c) {
      mergedStoryProgress[sid] = (l || c)!;
    }
  }

  return {
    settings: mergedSettings,
    progress: mergedProgress,
    dailyStats: mergedDailyStats,
    aiCache: mergedAiCache,
    quizStats: mergedQuizStats,
    feedbackLog: mergedFeedbackLog,
    storyProgress: mergedStoryProgress,
    customStories: mergedCustomStories,
    settingsUpdatedAt: mergedSettingsTs,
    updatedAt: Math.max(localUpdatedTs, cloudUpdatedTs, Date.now()),
    resetAt: mergedResetTs,
  };
}

function buildCoreSyncPayload(state: PersistedState, deviceId?: string) {
  const { aiApiKey: _omitSecret, ...safeSettings } = state.settings;
  return {
    settings: safeSettings,
    progress: state.progress,
    dailyStats: state.dailyStats,
    quizStats: state.quizStats,
    feedbackLog: state.feedbackLog || [],
    storyProgress: state.storyProgress || {},
    customStories: state.customStories || [],
    settingsUpdatedAt: state.settingsUpdatedAt || 0,
    updatedAt: state.updatedAt || Date.now(),
    resetAt: state.resetAt || 0,
    lastDeviceId: deviceId || '',
  };
}

export async function signInWithGoogle(): Promise<User | null> {
  if (!isFirebaseConfigured || !auth || !googleProvider) {
    throw new Error('Firebase chưa được cấu hình biến môi trường.');
  }
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-web-storage') {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw new Error(formatFirebaseError(err));
  }
}

export async function consumeRedirectResult(): Promise<User | null> {
  if (!isFirebaseConfigured || !auth) return null;
  try {
    const res = await getRedirectResult(auth);
    return res?.user ?? null;
  } catch {
    return null;
  }
}

export async function signOutGoogle(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export interface DeviceCheckResult {
  status: 'authorized' | 'limit_reached';
  devices: DeviceInfo[];
  autoEvictOldest: boolean;
  evictedDeviceName?: string;
}

export async function listUserDevices(uid: string): Promise<{
  devices: DeviceInfo[];
  autoEvictOldest: boolean;
}> {
  if (!db) return { devices: [], autoEvictOldest: false };
  const [userSnap, devSnap] = await Promise.all([
    getDoc(doc(db, 'users', uid)),
    getDocs(collection(db, 'users', uid, 'devices')),
  ]);
  const autoEvictOldest = Boolean(userSnap.exists() && userSnap.data()?.autoEvictOldest);
  const devices: DeviceInfo[] = devSnap.docs
    .map((d) => d.data() as DeviceInfo)
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt);
  return { devices, autoEvictOldest };
}

export async function registerOrVerifyDevice(
  user: User,
  deviceId: string
): Promise<DeviceCheckResult> {
  if (!db) throw new Error('Firestore chưa sẵn sàng.');
  const uid = user.uid;
  const now = Date.now();
  const { deviceName, platform } = detectDeviceInfo();

  const userRef = doc(db, 'users', uid);
  const userSnap = await getDoc(userRef);
  const autoEvictOldest = Boolean(userSnap.exists() && userSnap.data()?.autoEvictOldest);
  await setDoc(
    userRef,
    {
      email: user.email || '',
      displayName: user.displayName || '',
      photoURL: user.photoURL || '',
      autoEvictOldest,
      updatedAt: now,
    },
    { merge: true }
  );

  const devSnap = await getDocs(collection(db, 'users', uid, 'devices'));
  const existing: DeviceInfo[] = devSnap.docs.map((d) => d.data() as DeviceInfo);
  const already = existing.find((d) => d.deviceId === deviceId);

  if (already) {
    const updated: DeviceInfo = {
      ...already,
      deviceName,
      platform,
      lastActiveAt: now,
    };
    await setDoc(doc(db, 'users', uid, 'devices', deviceId), updated, { merge: true });
    const refreshed = existing
      .map((d) => (d.deviceId === deviceId ? updated : d))
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt);
    return { status: 'authorized', devices: refreshed, autoEvictOldest };
  }

  if (existing.length < MAX_DEVICES) {
    const created: DeviceInfo = {
      deviceId,
      deviceName,
      platform,
      createdAt: now,
      lastActiveAt: now,
    };
    await setDoc(doc(db, 'users', uid, 'devices', deviceId), created);
    return {
      status: 'authorized',
      devices: [created, ...existing].sort((a, b) => b.lastActiveAt - a.lastActiveAt),
      autoEvictOldest,
    };
  }

  // Exceeds MAX_DEVICES (3)
  if (autoEvictOldest) {
    const firestore = db;
    const byOldest = [...existing].sort((a, b) => a.lastActiveAt - b.lastActiveAt);
    const toRemoveCount = existing.length - MAX_DEVICES + 1;
    const removed = byOldest.slice(0, toRemoveCount);
    await Promise.all(
      removed.map((d) => deleteDoc(doc(firestore, 'users', uid, 'devices', d.deviceId)))
    );
    const created: DeviceInfo = {
      deviceId,
      deviceName,
      platform,
      createdAt: now,
      lastActiveAt: now,
    };
    await setDoc(doc(db, 'users', uid, 'devices', deviceId), created);
    const remaining = byOldest.slice(toRemoveCount);
    return {
      status: 'authorized',
      devices: [created, ...remaining].sort((a, b) => b.lastActiveAt - a.lastActiveAt),
      autoEvictOldest,
      evictedDeviceName: removed.map((d) => d.deviceName).join(', '),
    };
  }

  return {
    status: 'limit_reached',
    devices: existing.sort((a, b) => b.lastActiveAt - a.lastActiveAt),
    autoEvictOldest,
  };
}

export async function evictDeviceAndRegisterCurrent(
  uid: string,
  currentDeviceId: string,
  targetDeviceId: string | '__oldest__',
  enableAutoEvict?: boolean
): Promise<{ devices: DeviceInfo[]; evictedDeviceName: string }> {
  if (!db) throw new Error('Firestore chưa sẵn sàng.');
  const { devices } = await listUserDevices(uid);
  const byOldest = [...devices].sort((a, b) => a.lastActiveAt - b.lastActiveAt);
  const victim =
    targetDeviceId === '__oldest__'
      ? byOldest[0]
      : devices.find((d) => d.deviceId === targetDeviceId) || byOldest[0];

  if (victim) {
    await deleteDoc(doc(db, 'users', uid, 'devices', victim.deviceId));
  }

  if (enableAutoEvict !== undefined) {
    await setDoc(doc(db, 'users', uid), { autoEvictOldest: enableAutoEvict }, { merge: true });
  }

  const now = Date.now();
  const { deviceName, platform } = detectDeviceInfo();
  const created: DeviceInfo = {
    deviceId: currentDeviceId,
    deviceName,
    platform,
    createdAt: now,
    lastActiveAt: now,
  };
  await setDoc(doc(db, 'users', uid, 'devices', currentDeviceId), created);

  const remaining = devices.filter((d) => d.deviceId !== victim?.deviceId);
  return {
    devices: [created, ...remaining].sort((a, b) => b.lastActiveAt - a.lastActiveAt),
    evictedDeviceName: victim?.deviceName || '',
  };
}

export async function removeUserDevice(uid: string, targetDeviceId: string): Promise<DeviceInfo[]> {
  if (!db) return [];
  await deleteDoc(doc(db, 'users', uid, 'devices', targetDeviceId));
  const { devices } = await listUserDevices(uid);
  return devices;
}

export async function setAutoEvictPreference(uid: string, enabled: boolean): Promise<void> {
  if (!db) return;
  await setDoc(doc(db, 'users', uid), { autoEvictOldest: enabled }, { merge: true });
}

export async function pullAndMergeCloudState(
  uid: string,
  localState: PersistedState,
  deviceId?: string
): Promise<PersistedState> {
  if (!db) return localState;
  const syncRef = doc(db, 'users', uid, 'sync', 'state');
  const aiRef = doc(db, 'users', uid, 'sync', 'aiCache');

  const [stateSnap, aiSnap] = await Promise.all([getDoc(syncRef), getDoc(aiRef)]);
  const cloudCore = stateSnap.exists() ? (stateSnap.data() as Partial<PersistedState>) : null;
  const cloudAi = aiSnap.exists()
    ? ((aiSnap.data()?.entries as Record<number, AIExampleResult> | undefined) || {})
    : {};

  const combinedCloud: Partial<PersistedState> | null = cloudCore
    ? {
        ...cloudCore,
        aiCache: { ...(cloudCore.aiCache || {}), ...cloudAi },
      }
    : Object.keys(cloudAi).length > 0
    ? { aiCache: cloudAi }
    : null;

  const merged = mergePersistedStates(localState, combinedCloud);
  await Promise.all([
    setDoc(syncRef, buildCoreSyncPayload(merged, deviceId)),
    setDoc(aiRef, { entries: merged.aiCache, updatedAt: Date.now(), lastDeviceId: deviceId || '' }),
  ]);
  return merged;
}

export async function pushStateToCloud(
  uid: string,
  deviceId: string,
  state: PersistedState
): Promise<void> {
  if (!db) return;
  await Promise.all([
    setDoc(doc(db, 'users', uid, 'sync', 'state'), buildCoreSyncPayload(state, deviceId)),
    setDoc(doc(db, 'users', uid, 'sync', 'aiCache'), {
      entries: state.aiCache,
      updatedAt: Date.now(),
      lastDeviceId: deviceId,
    }),
    setDoc(
      doc(db, 'users', uid, 'devices', deviceId),
      { lastActiveAt: Date.now() },
      { merge: true }
    ),
  ]);
}

export function subscribeCurrentDeviceStatus(
  uid: string,
  deviceId: string,
  onRevoked: () => void
): () => void {
  if (!db) return () => {};
  let sawExists = false;
  return onSnapshot(doc(db, 'users', uid, 'devices', deviceId), (snap) => {
    if (snap.exists()) {
      sawExists = true;
    } else if (sawExists) {
      onRevoked();
    }
  });
}

export function subscribeUserDevicesList(
  uid: string,
  onUpdate: (devices: DeviceInfo[], autoEvictOldest: boolean) => void
): () => void {
  if (!db) return () => {};
  const firestore = db;
  let latestDevices: DeviceInfo[] = [];
  let latestAutoEvict = false;

  const unsubUser = onSnapshot(doc(firestore, 'users', uid), (snap) => {
    if (snap.exists()) {
      latestAutoEvict = Boolean(snap.data()?.autoEvictOldest);
      onUpdate(latestDevices, latestAutoEvict);
    }
  });

  const unsubDevs = onSnapshot(collection(firestore, 'users', uid, 'devices'), (snap) => {
    latestDevices = snap.docs
      .map((d) => d.data() as DeviceInfo)
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt);
    onUpdate(latestDevices, latestAutoEvict);
  });

  return () => {
    unsubUser();
    unsubDevs();
  };
}

export function subscribeRemoteCloudState(
  uid: string,
  currentDeviceId: string,
  onRemoteState: (cloudPatch: Partial<PersistedState>) => void
): () => void {
  if (!db) return () => {};
  const firestore = db;

  const unsubCore = onSnapshot(doc(firestore, 'users', uid, 'sync', 'state'), (snap) => {
    if (!snap.exists() || snap.metadata.hasPendingWrites) return;
    const data = snap.data() as Partial<PersistedState> & { lastDeviceId?: string };
    if (data.lastDeviceId && data.lastDeviceId === currentDeviceId) return;
    onRemoteState(data);
  });

  const unsubAi = onSnapshot(doc(firestore, 'users', uid, 'sync', 'aiCache'), (snap) => {
    if (!snap.exists() || snap.metadata.hasPendingWrites) return;
    const data = snap.data() as { entries?: Record<number, AIExampleResult>; lastDeviceId?: string };
    if (data.lastDeviceId && data.lastDeviceId === currentDeviceId) return;
    if (data.entries) {
      onRemoteState({ aiCache: data.entries });
    }
  });

  return () => {
    unsubCore();
    unsubAi();
  };
}
