export interface ExampleSentence {
  zh: string;
  py: string;
  vi: string;
  en?: string;
  topic?: string;
}

export type HskLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7; // 7 = HSK 7-9
export type HskFilterLevel = 0 | HskLevel;

export interface VocabItem {
  id: number;
  hanzi: string;
  traditional?: string;
  pinyin: string;
  meaning: string;
  hsk: HskLevel;
  hsk2Level?: number;
  hsk3Change?: 'same' | 'level_up' | 'level_down' | 'new' | 'hsk2_only';
  pos?: string[];
  radical?: string;
  classifiers?: string[];
  en?: string;
  example: ExampleSentence;
  usageNote?: string;
}

export type Rating = 1 | 3 | 4 | 5; // 1: Quên, 3: Khó, 4: Tốt, 5: Dễ

export type CardState = 'new' | 'learning' | 'review' | 'mastered';

export interface CardProgress {
  id: number;
  repetitions: number;
  interval: number; // in days
  easeFactor: number;
  dueDate: string; // YYYY-MM-DD (local time)
  lastReviewed?: string; // YYYY-MM-DD
  lapses: number;
  state: CardState;
}

export interface DailyStat {
  date: string; // YYYY-MM-DD
  newLearned: number;
  reviewed: number;
  correct: number;
  totalAttempts: number;
}

export interface AIExampleResult {
  usageSummary: string;
  collocations: string[];
  examples: {
    context: string;
    zh: string;
    py: string;
    vi: string;
  }[];
  createdAt: string;
}

export interface UserSettings {
  dailyNewGoal: number;
  dailyReviewLimit: number;
  studyOrder: 'hsk' | 'pdf';
  hskFilter: HskFilterLevel; // 0 = all
  autoSpeak: boolean;
  speechRate: number;
  theme: 'light' | 'dark' | 'system';
  aiProvider: 'gemini' | 'openai';
  aiApiKey: string;
  aiModel: string;
  feedbackWebhookUrl?: string;
  quizSource?: QuizSource;
  quizHskFilter?: HskFilterLevel;
  quizQuestionType?: QuizQuestionType;
  quizQuestionCount?: number;
}

export type QuizSource = 'recent' | 'learned' | 'new' | 'due' | 'all';

export type QuizQuestionType = 'hanzi_to_vi' | 'vi_to_hanzi' | 'audio_to_vi';

export interface QuizAttempt {
  id: string;
  date: string;
  timestamp: number;
  source: QuizSource;
  hskFilter: HskFilterLevel;
  questionType: QuizQuestionType;
  score: number;
  total: number;
  points: number;
  bestCombo: number;
}

export interface QuizStats {
  totalQuizzes: number;
  totalQuestions: number;
  totalCorrect: number;
  totalPoints: number;
  bestScorePct: number;
  bestCombo: number;
  history: QuizAttempt[];
}

export type FeedbackCategory = 'meaning' | 'pinyin_hanzi' | 'example' | 'other';

export interface VocabFeedbackItem {
  id: string;
  createdAt: number;
  timeDisplay: string;
  wordId: number;
  hanzi: string;
  pinyin: string;
  hsk: number;
  currentMeaning: string;
  currentExample: string;
  category: FeedbackCategory;
  suggestion: string;
  sender: string;
  syncedToSheet: boolean;
}

export interface StorySegment {
  speaker?: string;
  zh: string;
  py: string;
  vi: string;
}

export interface StoryWordBreakdown {
  vocabId?: number;
  hanzi: string;
  pinyin: string;
  pos?: string;
  contextMeaning: string;
  explanation: string;
  usagePattern?: string;
  sentenceQuote?: string;
}

export interface StoryClozeQuestion {
  id: string;
  promptZh: string;
  promptPy?: string;
  promptVi: string;
  answer: string;
  options: string[];
  explanation: string;
}

export interface StoryLesson {
  id: string;
  hsk: HskLevel;
  order: number;
  kind: 'story' | 'dialogue';
  titleZh: string;
  titleVi: string;
  theme: string;
  summaryVi: string;
  segments: StorySegment[];
  breakdown: StoryWordBreakdown[];
  clozeQuiz: StoryClozeQuestion[];
  isCustom?: boolean;
  createdAt?: number;
}

export interface StoryCompletion {
  lessonId: string;
  completedAt: number;
  bestScore: number;
  totalQuestions: number;
  studiedWordIds: number[];
}

export interface AppBackupData {
  version: number;
  exportedAt: string;
  settings: UserSettings;
  progress: Record<number, CardProgress>;
  dailyStats: Record<string, DailyStat>;
  aiCache: Record<number, AIExampleResult>;
  quizStats?: QuizStats;
  feedbackLog?: VocabFeedbackItem[];
  storyProgress?: Record<string, StoryCompletion>;
  customStories?: StoryLesson[];
}

export interface DeviceInfo {
  deviceId: string;
  deviceName: string;
  platform: string;
  createdAt: number;
  lastActiveAt: number;
}

export type CloudSyncStatus =
  | 'unconfigured'
  | 'signed_out'
  | 'checking'
  | 'limit_reached'
  | 'syncing'
  | 'synced'
  | 'offline_pending'
  | 'error';

