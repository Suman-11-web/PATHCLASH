import type { AIDifficulty } from '@/ai';
import type { GameState } from '@/game-engine';
import type { PuzzleDTO } from './api';

export interface SavedOfflineGame {
  id: string;
  mode: 'computer' | 'local' | 'local_4p' | 'custom';
  aiDifficulty: AIDifficulty;
  aiSlots: boolean[];
  autoRotateBoard: boolean;
  timeControlSeconds: number;
  incrementSeconds: number;
  clocksMs: number[];
  game: GameState;
  savedAt: number;
}

export interface OfflinePuzzleProgress {
  solvedSlugs: string[];
  updatedAt: number;
}

const DB_NAME = 'pathclash_offline_v1';
const DB_VERSION = 1;
const GAMES_STORE = 'saved_games';
const PUZZLES_STORE = 'cached_puzzles';

function openDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(GAMES_STORE)) {
          db.createObjectStore(GAMES_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(PUZZLES_STORE)) {
          db.createObjectStore(PUZZLES_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveOfflineGame(record: SavedOfflineGame): Promise<void> {
  const db = await openDB();
  if (!db) {
    try {
      localStorage.setItem('pathclash_saved_game_fallback', JSON.stringify(record));
    } catch {
      // ignore quota errors
    }
    return;
  }
  await new Promise<void>((resolve) => {
    const tx = db.transaction(GAMES_STORE, 'readwrite');
    tx.objectStore(GAMES_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function loadSavedOfflineGame(id = 'active_offline_game'): Promise<SavedOfflineGame | null> {
  const db = await openDB();
  if (!db) {
    try {
      const raw = localStorage.getItem('pathclash_saved_game_fallback');
      return raw ? (JSON.parse(raw) as SavedOfflineGame) : null;
    } catch {
      return null;
    }
  }
  return new Promise((resolve) => {
    const tx = db.transaction(GAMES_STORE, 'readonly');
    const req = tx.objectStore(GAMES_STORE).get(id);
    req.onsuccess = () => resolve((req.result as SavedOfflineGame) ?? null);
    req.onerror = () => resolve(null);
  });
}

export async function clearSavedOfflineGame(id = 'active_offline_game'): Promise<void> {
  const db = await openDB();
  if (!db) {
    try {
      localStorage.removeItem('pathclash_saved_game_fallback');
    } catch {
      // ignore
    }
    return;
  }
  await new Promise<void>((resolve) => {
    const tx = db.transaction(GAMES_STORE, 'readwrite');
    tx.objectStore(GAMES_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function cachePuzzlesCatalog(puzzles: PuzzleDTO[], dailySlug: string): Promise<void> {
  const db = await openDB();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(PUZZLES_STORE, 'readwrite');
    tx.objectStore(PUZZLES_STORE).put({
      key: 'catalog',
      puzzles,
      dailySlug,
      cachedAt: Date.now(),
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function loadCachedPuzzlesCatalog(): Promise<{
  puzzles: PuzzleDTO[];
  dailySlug: string;
} | null> {
  const db = await openDB();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(PUZZLES_STORE, 'readonly');
    const req = tx.objectStore(PUZZLES_STORE).get('catalog');
    req.onsuccess = () => {
      const res = req.result as { puzzles: PuzzleDTO[]; dailySlug: string } | undefined;
      resolve(res ? { puzzles: res.puzzles, dailySlug: res.dailySlug } : null);
    };
    req.onerror = () => resolve(null);
  });
}

export async function saveOfflinePuzzleSolved(slug: string): Promise<string[]> {
  const existing = await loadOfflinePuzzleProgress();
  const next = Array.from(new Set([...existing.solvedSlugs, slug]));
  const db = await openDB();
  if (db) {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PUZZLES_STORE, 'readwrite');
      tx.objectStore(PUZZLES_STORE).put({
        key: 'progress',
        solvedSlugs: next,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }
  return next;
}

export async function loadOfflinePuzzleProgress(): Promise<OfflinePuzzleProgress> {
  const db = await openDB();
  if (!db) return { solvedSlugs: [], updatedAt: 0 };
  return new Promise((resolve) => {
    const tx = db.transaction(PUZZLES_STORE, 'readonly');
    const req = tx.objectStore(PUZZLES_STORE).get('progress');
    req.onsuccess = () => {
      const res = req.result as OfflinePuzzleProgress | undefined;
      resolve(res ?? { solvedSlugs: [], updatedAt: 0 });
    };
    req.onerror = () => resolve({ solvedSlugs: [], updatedAt: 0 });
  });
}
