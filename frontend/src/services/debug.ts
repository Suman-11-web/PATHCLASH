export interface DebugEvent {
  ts: string;
  category: 'matchmaking' | 'room' | 'match' | 'session' | 'api';
  event: string;
  data?: unknown;
}

const MAX_EVENTS = 100;
const events: DebugEvent[] = [];

function checkDebugEnabled(): boolean {
  if (typeof window === 'undefined') return Boolean(import.meta.env.DEV);
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('debug') === '1') {
      window.localStorage.setItem('pathclash-debug', '1');
      return true;
    }
    if (params.get('debug') === '0') {
      window.localStorage.removeItem('pathclash-debug');
      return false;
    }
    if (window.localStorage.getItem('pathclash-debug') === '1') {
      return true;
    }
  } catch {
    // ignore storage restrictions
  }
  return Boolean(import.meta.env.DEV);
}

let debugEnabled = checkDebugEnabled();

export function isDebugEnabled(): boolean {
  return debugEnabled;
}

export function setDebugEnabled(enabled: boolean): void {
  debugEnabled = enabled;
  if (typeof window !== 'undefined') {
    try {
      if (enabled) window.localStorage.setItem('pathclash-debug', '1');
      else window.localStorage.removeItem('pathclash-debug');
    } catch {
      // ignore
    }
  }
}

export function debugLog(
  category: DebugEvent['category'],
  event: string,
  data?: unknown
): void {
  const entry: DebugEvent = {
    ts: new Date().toISOString(),
    category,
    event,
    data,
  };
  events.push(entry);
  if (events.length > MAX_EVENTS) {
    events.shift();
  }
  if (!debugEnabled) return;
  if (category === 'api' && event === 'error') {
    console.warn(`[PathClash:${category}] ${event}`, data ?? '');
  } else {
    console.info(`[PathClash:${category}] ${event}`, data ?? '');
  }
}

if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).__PATHCLASH_DEBUG__ = {
    get events() {
      return [...events];
    },
    isEnabled: isDebugEnabled,
    enable: () => setDebugEnabled(true),
    disable: () => setDebugEnabled(false),
  };
}

/**
 * Universal clipboard helper with secure-context Clipboard API support
 * and graceful fallback for non-HTTPS LAN / mobile browsers.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to DOM selection fallback
    }
  }

  if (typeof document !== 'undefined' && document.body) {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '0';
      textarea.style.left = '-9999px';
      textarea.style.opacity = '0';
      textarea.style.fontSize = '16px';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);

      let copied = false;
      const copyFn = Reflect.get(document, 'execCommand');
      if (typeof copyFn === 'function') {
        copied = Boolean(Reflect.apply(copyFn, document, ['copy']));
      }
      document.body.removeChild(textarea);
      if (copied) return true;
    } catch {
      // Ignore and fall through
    }
  }

  if (typeof window !== 'undefined' && typeof window.prompt === 'function') {
    window.prompt('Copy to clipboard:', text);
    return true;
  }

  return false;
}

