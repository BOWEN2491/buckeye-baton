import { database } from './db';
import { dispatchInvitations, recordDispatchFailure } from './invitations';

export async function handler(): Promise<{ created: number; checked: number; at: string }> {
  let db: Awaited<ReturnType<typeof database>> | undefined;
  try {
    db = await database();
    const result = await dispatchInvitations(db);
    console.log(`[invitations] check completed at ${result.at}: ${result.created} created`);
    return result;
  } catch (error) {
    console.error(error instanceof Error ? error.name : 'Error');
    if (db) {
      try { await recordDispatchFailure(db); } catch { /* Preserve the dispatch error when storage is unavailable. */ }
    }
    throw error;
  }
}
