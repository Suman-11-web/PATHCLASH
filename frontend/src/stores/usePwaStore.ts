import { create } from 'zustand';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaStoreState {
  isOnline: boolean;
  isInstalled: boolean;
  canInstall: boolean;
  updateAvailable: boolean;
  swRegistration: ServiceWorkerRegistration | null;
  installEvent: BeforeInstallPromptEvent | null;
  initPwa: () => void;
  promptInstall: () => Promise<boolean>;
  applyUpdate: () => void;
}

let initialized = false;

export const usePwaStore = create<PwaStoreState>((set, get) => ({
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  isInstalled:
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true),
  canInstall: false,
  updateAvailable: false,
  swRegistration: null,
  installEvent: null,

  initPwa: () => {
    if (initialized || typeof window === 'undefined') return;
    initialized = true;

    const handleOnline = () => set({ isOnline: true });
    const handleOffline = () => set({ isOnline: false });
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      set({ installEvent: e as BeforeInstallPromptEvent, canInstall: true });
    });

    window.addEventListener('appinstalled', () => {
      set({ isInstalled: true, canInstall: false, installEvent: null });
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          set({ swRegistration: reg });
          if (reg.waiting) {
            set({ updateAvailable: true });
          }
          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                set({ updateAvailable: true });
              }
            });
          });
        })
        .catch(() => {
          // Service worker registration skipped in restricted environments
        });
    }
  },

  promptInstall: async () => {
    const evt = get().installEvent;
    if (!evt) return false;
    await evt.prompt();
    const choice = await evt.userChoice;
    if (choice.outcome === 'accepted') {
      set({ isInstalled: true, canInstall: false, installEvent: null });
      return true;
    }
    return false;
  },

  applyUpdate: () => {
    const reg = get().swRegistration;
    if (reg?.waiting) {
      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    set({ updateAvailable: false });
    window.location.reload();
  },
}));
