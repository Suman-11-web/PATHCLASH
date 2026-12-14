import { computeAIMove } from '../ai';
import type { AIDifficulty, AIRequest, AIResult, BotPersonality } from '../ai/types';
import type { GameState } from '../game-engine/types';

type WorkerResponse =
  | { ok: true; result: AIResult }
  | { ok: false; requestId: string; error: string };

interface PendingRequest {
  resolve: (res: AIResult) => void;
  reject: (err: Error) => void;
  state: GameState;
  difficulty: AIDifficulty;
  personality?: BotPersonality;
  timeBudgetMs: number;
}

class AIClient {
  private worker: Worker | null = null;
  private workerFailed = false;
  private pending = new Map<string, PendingRequest>();

  private ensureWorker(): Worker | null {
    if (
      this.workerFailed ||
      typeof window === 'undefined' ||
      typeof Worker === 'undefined' ||
      (typeof navigator !== 'undefined' && navigator.onLine === false && !this.worker)
    ) {
      return null;
    }
    if (!this.worker) {
      try {
        this.worker = new Worker(new URL('../workers/ai.worker.ts', import.meta.url), {
          type: 'module',
        });
      } catch {
        this.workerFailed = true;
        return null;
      }

      this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const data = event.data;
        if (data.ok) {
          const entry = this.pending.get(data.result.requestId);
          if (entry) {
            this.pending.delete(data.result.requestId);
            entry.resolve(data.result);
          }
        } else {
          const entry = this.pending.get(data.requestId);
          if (entry) {
            this.pending.delete(data.requestId);
            // Fallback to in-thread computation on worker error
            entry.resolve(
              computeAIMove(entry.state, entry.difficulty, data.requestId, entry.timeBudgetMs, entry.personality)
            );
          }
        }
      };

      this.worker.onerror = () => {
        this.workerFailed = true;
        const entries = Array.from(this.pending.entries());
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
        for (const [reqId, entry] of entries) {
          entry.resolve(
            computeAIMove(entry.state, entry.difficulty, reqId, entry.timeBudgetMs, entry.personality)
          );
        }
      };
    }
    return this.worker;
  }

  requestMove(
    state: GameState,
    difficulty: AIDifficulty,
    timeBudgetMs = 1100,
    personality: BotPersonality = 'balanced'
  ): Promise<AIResult> {
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const worker = this.ensureWorker();

    if (!worker) {
      return new Promise<AIResult>((resolve) => {
        window.setTimeout(() => {
          resolve(computeAIMove(state, difficulty, requestId, timeBudgetMs, personality));
        }, 16);
      });
    }

    return new Promise<AIResult>((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject, state, difficulty, personality, timeBudgetMs });
      const payload: AIRequest = { requestId, state, difficulty, personality, timeBudgetMs };
      worker.postMessage(payload);
    });
  }

  cancelAll(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    for (const [, entry] of this.pending) {
      entry.reject(new Error('AI request cancelled'));
    }
    this.pending.clear();
  }
}

export const aiClient = new AIClient();
