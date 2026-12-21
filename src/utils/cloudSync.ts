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
import type { CardProgress, DailyStat, DeviceInfo, QuizAttempt, QuizStats, UserSettings } from '../types/vocab';
import { auth, db, googleProvider, isFirebaseConfigured } from './firebase';
import { DEFAULT_QUIZ_STATS, DEFAULT_SETTINGS, type PersistedState } from './storage';

export const MAX_DEVICES = 3;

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

function pickBetterCard(a: CardProgress | undefined, b: CardProgress | undefined): CardProgress | undefined {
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
 * Local IndexedDB progress is NEVER wiped; newer/higher progress per card is preserved.
 */
export function mergePersistedStates(
  local: PersistedState,
  cloud: Partial<PersistedState> | null | undefined
): PersistedState {
  if (!cloud) return local;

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

  const mergedAiCache = {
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

  // Keep user's local secret aiApiKey intact; merge general study settings cleanly
  const cloudSettings = (cloud.settings || {}) as Partial<UserSettings>;
  const mergedSettings: UserSettings = {
    ...DEFAULT_SETTINGS,
    ...cloudSettings,
    ...local.settings,
    aiApiKey: local.settings.aiApiKey || '',
  };

  return {
    settings: mergedSettings,
    progress: mergedProgress,
    dailyStats: mergedDailyStats,
    aiCache: mergedAiCache,
    quizStats: mergedQuizStats,
  };
}

function sanitizeForCloud(state: PersistedState) {
  const { aiApiKey: _omitSecret, ...safeSettings } = state.settings;
  return {
    settings: safeSettings,
    progress: state.progress,
    dailyStats: state.dailyStats,
    aiCache: state.aiCache,
    quizStats: state.quizStats,
    updatedAt: Date.now(),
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
    throw err;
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

  // Ensure parent user doc exists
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
  localState: PersistedState
): Promise<PersistedState> {
  if (!db) return localState;
  const syncRef = doc(db, 'users', uid, 'sync', 'state');
  const snap = await getDoc(syncRef);
  const cloudData = snap.exists() ? (snap.data() as Partial<PersistedState>) : null;
  const merged = mergePersistedStates(localState, cloudData);
  await setDoc(syncRef, sanitizeForCloud(merged));
  return merged;
}

export async function pushStateToCloud(
  uid: string,
  deviceId: string,
  state: PersistedState
): Promise<void> {
  if (!db) return;
  await Promise.all([
    setDoc(doc(db, 'users', uid, 'sync', 'state'), sanitizeForCloud(state)),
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
