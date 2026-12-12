import { computeAIMove } from '../ai/engine';
import type { AIRequest } from '../ai/types';

self.onmessage = (event: MessageEvent<AIRequest>) => {
  const { requestId, state, difficulty, timeBudgetMs } = event.data;
  try {
    const result = computeAIMove(state, difficulty, requestId, timeBudgetMs);
    self.postMessage({ ok: true, result });
  } catch (error) {
    self.postMessage({
      ok: false,
      requestId,
      error: error instanceof Error ? error.message : 'AI computation failed',
    });
  }
};
