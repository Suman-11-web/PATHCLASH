import { computeAIMove } from '../ai';
import type { AIDifficulty, AIRequest, AIResult } from '../ai/types';
import type { GameState } from '../game-engine/types';

type WorkerResponse =
  | { ok: true; result: AIResult }
  | { ok: false; requestId: string; error: string };

class AIClient {
  private worker: Worker | null = null;
  private pending = new Map<
    string,
    { resolve: (res: AIResult) => void; reject: (err: Error) => void }
  >();

  private ensureWorker(): Worker | null {
    if (typeof window === 'undefined' || typeof Worker === 'undefined') {
      return null;
    }
    if (!this.worker) {
      this.worker = new Worker(new URL('../workers/ai.worker.ts', import.meta.url), {
        type: 'module',
      });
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
            entry.reject(new Error(data.error));
          }
        }
      };
      this.worker.onerror = (err) => {
        for (const [, entry] of this.pending) {
          entry.reject(new Error(err.message || 'AI worker crashed'));
        }
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
      };
    }
    return this.worker;
  }

  requestMove(state: GameState, difficulty: AIDifficulty, timeBudgetMs = 1100): Promise<AIResult> {
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const worker = this.ensureWorker();

    if (!worker) {
      return Promise.resolve(computeAIMove(state, difficulty, requestId, timeBudgetMs));
    }

    return new Promise<AIResult>((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject });
      const payload: AIRequest = { requestId, state, difficulty, timeBudgetMs };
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
