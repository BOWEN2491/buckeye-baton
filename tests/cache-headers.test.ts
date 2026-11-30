import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { handle } from '../src/server/api';
import { closeDatabase } from '../src/server/db';

// Every API response depends on the demo identity header, so none may be stored by a shared cache.
test('API success and error responses are marked private, no-store', async () => {
 process.env.DATABASE_MODE = 'pglite'; process.env.PGLITE_DATA_DIR = await mkdtemp(path.join(tmpdir(), 'bb-cache-'));
 try {
  const call = (resource: string, user?: string, id?: string) => handle(new Request(`http://localhost/api/${resource}`, { headers: user ? { 'x-demo-user-id': user } : {} }), resource, id);
  for (const response of [await call('inbox', 'student-mia'), await call('inbox'), await call('lesson', undefined, 'missing'), await call('invitationStatus', 'student-mia')]) {
   assert.equal(response.headers.get('cache-control'), 'private, no-store', `status ${response.status}`);
  }
 } finally { await closeDatabase(); }
});
