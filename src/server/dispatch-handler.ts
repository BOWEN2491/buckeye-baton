import { database } from './db';
import { dispatchInvitations, recordDispatchFailure } from './invitations';
import { runAnalysisStep } from './ai-jobs';

// Each scheduled invocation also drains queued AI analysis jobs, because Amplify keeps no
// long-running process for the local 5-second AI runner. Without an OpenAI key the jobs fail fast
// with AI_CONFIG_MISSING, so the UI shows a clear message instead of waiting forever.
export const AI_STEPS_PER_RUN = 10;
export const AI_BUDGET_MS = 20_000;

export async function drainAnalysis(step: () => Promise<{ processed: boolean }> = () => runAnalysisStep(), steps = AI_STEPS_PER_RUN, budgetMs = AI_BUDGET_MS) {
  const started = Date.now();
  let processed = 0;
  try {
    while (processed < steps && Date.now() - started < budgetMs) {
      if (!(await step()).processed) break;
      processed++;
    }
  } catch (error) {
    // Analysis problems must never fail the invitation dispatch; the next minute retries.
    console.error('[ai] scheduled analysis step failed', error instanceof Error ? error.name : 'Error');
  }
  return processed;
}

export async function handler(): Promise<{ created: number; checked: number; at: string; analyzed: number }> {
  let db: Awaited<ReturnType<typeof database>> | undefined;
  let result: Awaited<ReturnType<typeof dispatchInvitations>>;
  try {
    db = await database();
    result = await dispatchInvitations(db);
    console.log(`[invitations] check completed at ${result.at}: ${result.created} created`);
  } catch (error) {
    console.error(error instanceof Error ? error.name : 'Error');
    if (db) {
      try { await recordDispatchFailure(db); } catch { /* Preserve the dispatch error when storage is unavailable. */ }
    }
    throw error;
  }
  const analyzed = await drainAnalysis();
  if (analyzed) console.log(`[ai] scheduled analysis processed ${analyzed} job(s)`);
  return { ...result, analyzed };
}
