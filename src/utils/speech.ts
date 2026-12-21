export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export interface SpeechOptions {
  userInitiated?: boolean;
  onIssue?: (message: string) => void;
}

type IssueListener = (message: string) => void;
const issueListeners = new Set<IssueListener>();

export function subscribeSpeechIssue(listener: IssueListener): () => void {
  issueListeners.add(listener);
  return () => {
    issueListeners.delete(listener);
  };
}

function emitIssue(message: string, customCb?: IssueListener) {
  if (customCb) {
    customCb(message);
  }
  issueListeners.forEach((fn) => fn(message));
}

let cachedVoice: SpeechSynthesisVoice | null = null;
let activeUtteranceToken = 0;

function pickChineseVoice(): SpeechSynthesisVoice | null {
  if (!isSpeechSupported()) return null;
  if (cachedVoice) return cachedVoice;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const preferred =
    voices.find((v) => v.lang === 'zh-CN' && /google|microsoft|tingting|xiaoxiao|yunxi/i.test(v.name)) ||
    voices.find((v) => v.lang === 'zh-CN') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('zh'));

  if (preferred) cachedVoice = preferred;
  return preferred || null;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  window.speechSynthesis.onvoiceschanged = () => {
    cachedVoice = null;
    pickChineseVoice();
  };
}

const SILENT_WARNING =
  'Không phát được âm thanh. Vui lòng tăng âm lượng thiết bị hoặc tắt chế độ im lặng (Silent Mode).';

export function speakChinese(
  text: string,
  rate: number = 0.85,
  options: SpeechOptions = {}
): boolean {
  const { userInitiated = true, onIssue } = options;

  if (!text.trim()) return false;

  if (!isSpeechSupported()) {
    if (userInitiated) {
      emitIssue('Trình duyệt hiện tại không hỗ trợ phát âm Web Speech. Vui lòng mở bằng Safari hoặc Chrome.', onIssue);
    }
    return false;
  }

  // Check if device WebAudio output is suspended/blocked on user gesture
  if (userInitiated && typeof window !== 'undefined') {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      try {
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        setTimeout(() => {
          ctx.close().catch(() => {});
        }, 300);
      } catch {
        // Ignore AudioContext restriction errors
      }
    }
  }

  try {
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      synth.cancel();
    }
    if (synth.paused) {
      synth.resume();
    }

    const clean = text.replace(/\.{3}/g, '').trim();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'zh-CN';
    utter.rate = rate;
    utter.volume = 1;

    const voices = synth.getVoices();
    const voice = pickChineseVoice();
    if (voice) utter.voice = voice;

    const token = ++activeUtteranceToken;
    let startedAt = 0;
    let finished = false;

    const watchdog = userInitiated
      ? window.setTimeout(() => {
          if (finished || token !== activeUtteranceToken) return;
          if (!startedAt && !synth.speaking) {
            emitIssue(SILENT_WARNING, onIssue);
          }
        }, 900)
      : 0;

    utter.onstart = () => {
      if (token !== activeUtteranceToken) return;
      startedAt = performance.now();
      if (watchdog) window.clearTimeout(watchdog);
    };

    utter.onend = () => {
      finished = true;
      if (watchdog) window.clearTimeout(watchdog);
      if (token !== activeUtteranceToken) return;
      // On some mobile browsers, muted/broken TTS finishes instantaneously (< 45ms)
      if (userInitiated && startedAt && performance.now() - startedAt < 45 && clean.length >= 1) {
        emitIssue(SILENT_WARNING, onIssue);
      }
    };

    utter.onerror = (ev) => {
      finished = true;
      if (watchdog) window.clearTimeout(watchdog);
      if (token !== activeUtteranceToken) return;
      if (ev.error === 'interrupted' || ev.error === 'canceled') return;
      if (userInitiated) {
        emitIssue(SILENT_WARNING, onIssue);
      }
    };

    // If voices loaded and literally zero Chinese voices exist
    if (userInitiated && voices.length > 0 && !voice) {
      emitIssue(
        'Thiết bị chưa có giọng đọc tiếng Trung (zh-CN) hoặc đang bị tắt tiếng. Hãy kiểm tra âm lượng / chế độ im lặng và cài giọng tiếng Trung trong Cài đặt máy.',
        onIssue
      );
    }

    synth.speak(utter);
    return true;
  } catch {
    if (userInitiated) {
      emitIssue(SILENT_WARNING, onIssue);
    }
    return false;
  }
}
