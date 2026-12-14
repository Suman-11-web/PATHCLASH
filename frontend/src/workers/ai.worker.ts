import { analyzeMatchReplay } from '../ai/analysis';
import { computeAIMove } from '../ai/engine';
import type { AIRequest } from '../ai/types';
import type { GameState, MoveRecord } from '../game-engine/types';

type WorkerRequest =
  | AIRequest
  | {
      type: 'analyze_replay';
      requestId: string;
      initialState: GameState;
      moves: MoveRecord[];
    };

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const payload = event.data;

  if ('type' in payload && payload.type === 'analyze_replay') {
    const { requestId, initialState, moves } = payload;
    try {
      const analysis = analyzeMatchReplay(initialState, moves);
      self.postMessage({ ok: true, type: 'analyze_replay', requestId, analysis });
    } catch (error) {
      self.postMessage({
        ok: false,
        type: 'analyze_replay',
        requestId,
        error: error instanceof Error ? error.message : 'Replay analysis failed',
      });
    }
    return;
  }

  const { requestId, state, difficulty, timeBudgetMs, personality } = payload as AIRequest;
  try {
    const result = computeAIMove(state, difficulty, requestId, timeBudgetMs, personality);
    self.postMessage({ ok: true, result });
  } catch (error) {
    self.postMessage({
      ok: false,
      requestId,
      error: error instanceof Error ? error.message : 'AI computation failed',
    });
  }
};
