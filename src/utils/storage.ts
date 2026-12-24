import type {
  AIExampleResult,
  AppBackupData,
  CardProgress,
  DailyStat,
  QuizStats,
  StoryCompletion,
  StoryLesson,
  UserSettings,
  VocabFeedbackItem,
} from '../types/vocab';

const DB_NAME = 'hsk5000_srs_db';
const DB_VERSION = 1;
const STORE_STATE = 'app_state';
const LS_FALLBACK_KEY = 'hsk5000_srs_backup_v1';

export const DEFAULT_SETTINGS: UserSettings = {
  dailyNewGoal: 20,
  dailyReviewLimit: 200,
  studyOrder: 'hsk',
  hskFilter: 0,
  autoSpeak: true,
  speechRate: 0.85,
  theme: 'system',
  aiProvider: 'gemini',
  aiApiKey: '',
  aiModel: 'gemini-2.5-flash',
};

export const DEFAULT_QUIZ_STATS: QuizStats = {
  totalQuizzes: 0,
  totalQuestions: 0,
  totalCorrect: 0,
  totalPoints: 0,
  bestScorePct: 0,
  bestCombo: 0,
  history: [],
};

export interface PersistedState {
  settings: UserSettings;
  progress: Record<number, CardProgress>;
  dailyStats: Record<string, DailyStat>;
  aiCache: Record<number, AIExampleResult>;
  quizStats: QuizStats;
  feedbackLog?: VocabFeedbackItem[];
  storyProgress?: Record<string, StoryCompletion>;
  customStories?: StoryLesson[];
  settingsUpdatedAt?: number;
  updatedAt?: number;
  resetAt?: number;
}

export const EMPTY_STATE: PersistedState = {
  settings: DEFAULT_SETTINGS,
  progress: {},
  dailyStats: {},
  aiCache: {},
  quizStats: DEFAULT_QUIZ_STATS,
  feedbackLog: [],
  storyProgress: {},
  customStories: [],
  settingsUpdatedAt: 0,
  updatedAt: 0,
  resetAt: 0,
};

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_STATE)) {
        db.createObjectStore(STORE_STATE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadPersistedState(): Promise<PersistedState> {
  try {
    const db = await openDB();
    const data = await new Promise<PersistedState | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readonly');
      const store = tx.objectStore(STORE_STATE);
      const req = store.get('main');
      req.onsuccess = () => resolve(req.result as PersistedState | undefined);
      req.onerror = () => reject(req.error);
    });
    if (data) {
      return {
        settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) },
        progress: data.progress || {},
        dailyStats: data.dailyStats || {},
        aiCache: data.aiCache || {},
        quizStats: { ...DEFAULT_QUIZ_STATS, ...(data.quizStats || {}) },
        feedbackLog: data.feedbackLog || [],
        storyProgress: data.storyProgress || {},
        customStories: data.customStories || [],
        settingsUpdatedAt: data.settingsUpdatedAt || 0,
        updatedAt: data.updatedAt || 0,
        resetAt: data.resetAt || 0,
      };
    }
  } catch {
    // Fallback to localStorage
  }

  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      return {
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
        progress: parsed.progress || {},
        dailyStats: parsed.dailyStats || {},
        aiCache: parsed.aiCache || {},
        quizStats: { ...DEFAULT_QUIZ_STATS, ...(parsed.quizStats || {}) },
        feedbackLog: parsed.feedbackLog || [],
        storyProgress: parsed.storyProgress || {},
        customStories: parsed.customStories || [],
        settingsUpdatedAt: parsed.settingsUpdatedAt || 0,
        updatedAt: parsed.updatedAt || 0,
        resetAt: parsed.resetAt || 0,
      };
    }
  } catch {
    // Ignore parse error
  }

  return EMPTY_STATE;
}

export async function savePersistedState(state: PersistedState): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readwrite');
      const store = tx.objectStore(STORE_STATE);
      store.put(state, 'main');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback write
  }

  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota exceeded on fallback mirror
  }
}

export function buildBackupPayload(state: PersistedState): AppBackupData {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: state.settings,
    progress: state.progress,
    dailyStats: state.dailyStats,
    aiCache: state.aiCache,
    quizStats: state.quizStats,
    feedbackLog: state.feedbackLog || [],
    storyProgress: state.storyProgress || {},
    customStories: state.customStories || [],
  };
}

export function parseBackupPayload(jsonText: string): PersistedState {
  const parsed = JSON.parse(jsonText) as Partial<AppBackupData>;
  if (!parsed || typeof parsed !== 'object' || !parsed.progress) {
    throw new Error('File sao lưu không đúng định dạng D Chinese.');
  }
  const now = Date.now();
  return {
    settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
    progress: parsed.progress || {},
    dailyStats: parsed.dailyStats || {},
    aiCache: parsed.aiCache || {},
    quizStats: { ...DEFAULT_QUIZ_STATS, ...(parsed.quizStats || {}) },
    feedbackLog: parsed.feedbackLog || [],
    storyProgress: parsed.storyProgress || {},
    customStories: parsed.customStories || [],
    settingsUpdatedAt: now,
    updatedAt: now,
    resetAt: 0,
  };
}

const LS_DEVICE_ID_KEY = 'hsk5000_device_id';
const IDB_DEVICE_ID_KEY = 'device_id';

function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'dev-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
}

/**
 * Keeps a persistent device ID in both localStorage and IndexedDB without touching user learning data ('main').
 */
export async function getOrCreateDeviceId(): Promise<string> {
  let id: string | null = null;
  try {
    id = localStorage.getItem(LS_DEVICE_ID_KEY);
  } catch {
    // ignore
  }

  if (!id) {
    try {
      const db = await openDB();
      const stored = await new Promise<string | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_STATE, 'readonly');
        const req = tx.objectStore(STORE_STATE).get(IDB_DEVICE_ID_KEY);
        req.onsuccess = () => resolve(req.result as string | undefined);
        req.onerror = () => reject(req.error);
      });
      if (stored) id = stored;
    } catch {
      // ignore
    }
  }

  if (!id) {
    id = generateUUID();
  }

  try {
    localStorage.setItem(LS_DEVICE_ID_KEY, id);
  } catch {
    // ignore
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readwrite');
      tx.objectStore(STORE_STATE).put(id, IDB_DEVICE_ID_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }

  return id;
}

