import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { handle } from '../src/server/api';
import { closeDatabase, database, type Sql } from '../src/server/db';
import { handler } from '../src/server/dispatch-handler';
import { dispatchInvitations, inboxNow, setInvitationClock } from '../src/server/invitations';
import { startInvitationRunner, stopInvitationRunner } from '../src/server/invitation-runner';
import type { InvitationRunnerStatus } from '../src/shared/p4-types';
import { confirmedTopics } from './p5-helpers';

type Db = Awaited<ReturnType<typeof database>>;

async function withEnv(overrides: Record<string, string | undefined>, run: () => Promise<void>) {
  const keys = Object.keys(overrides);
  const previous = keys.map(key => process.env[key]);
  const set = (key: string, value: string | undefined) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  };
  try {
    keys.forEach(key => set(key, overrides[key]));
    await run();
  } finally {
    keys.forEach((key, index) => set(key, previous[index]));
  }
}

async function withFixture(run: (db: Db) => Promise<void>) {
  const dir = await mkdtemp(path.join(tmpdir(), 'buckeye-baton-p4-cloud-'));
  await withEnv({ DATABASE_MODE: 'pglite', PGLITE_DATA_DIR: dir, INVITATION_DISPATCH_MODE: 'scheduler' }, async () => {
    try {
      const db = await database();
      // Keep the pre-seeded demo targets below the dispatch age thresholds.
      await db.query(`UPDATE projects SET "createdAt"=clock_timestamp() WHERE status='paused'`);
      await db.query('UPDATE project_questions SET "createdAt"=clock_timestamp()');
      await db.query(`INSERT INTO projects (id,"ownerId",title,summary,"courseOrClub",term,tags,status,reflection,"createdAt") VALUES
        ('cloud-history-mia','student-mia','Shared notes','Fictional.','OSU','Spring','["cloud-fixture-a"]','finished','{"outcomes":["Shared notes"]}',clock_timestamp() - interval '50 days'),
        ('cloud-history-alex','student-alex','Shared process','Fictional.','OSU','Spring','["cloud-fixture-b"]','finished','{"outcomes":["Shared process"]}',clock_timestamp() - interval '50 days'),
        ('cloud-target-a','student-alex','Paused A','Fictional.','OSU','Spring','["cloud-fixture-a"]','paused',NULL,clock_timestamp() - interval '45 days'),
        ('cloud-target-b','student-mia','Paused B','Fictional.','OSU','Spring','["cloud-fixture-b"]','paused',NULL,clock_timestamp() - interval '35 days')`);
      // P5 matches on owner-confirmed introduction topics, not authored tags.
      await confirmedTopics(db, 'cloud-history-mia', ['front-end']);
      await confirmedTopics(db, 'cloud-target-a', ['front-end']);
      await confirmedTopics(db, 'cloud-history-alex', ['database']);
      await confirmedTopics(db, 'cloud-target-b', ['database']);
      await run(db);
    } finally {
      await closeDatabase();
    }
  });
}

async function statusResponse(user = 'staff-kevin') {
  return handle(new Request('http://localhost/api/invitations/status', { headers: { 'x-demo-user-id': user } }), 'invitationStatus');
}

async function status(): Promise<InvitationRunnerStatus> {
  const response = await statusResponse();
  assert.equal(response.status, 200);
  return (await response.json()).data;
}

test('P4 cloud: the Lambda dispatch matches direct dispatch and does not duplicate invitations', async () => {
  await withFixture(async db => {
    const invitationRows = async (sql: Sql) => (await sql.query(`SELECT "recipientId","eventKey","projectId","invitationKind",status,"matchedTags",evidence,"createdAt","expiresAt" FROM inbox_items WHERE kind='invitation' ORDER BY "eventKey"`)).rows;
    const now = await inboxNow(db);
    setInvitationClock(() => now);
    try {
      const rollback = new Error('Roll back the direct dispatch for comparison');
      let direct: Awaited<ReturnType<typeof dispatchInvitations>> | undefined;
      let expected: Awaited<ReturnType<typeof invitationRows>> | undefined;
      await assert.rejects(db.transaction(async sql => {
        direct = await dispatchInvitations({ transaction: run => run(sql), query: sql.query });
        assert.equal(direct.created, 2);
        expected = await invitationRows(sql);
        assert.deepEqual(expected.map(row => row.eventKey), ['invite:pickup:cloud-target-a', 'invite:pickup:cloud-target-b']);
        throw rollback;
      }), error => error === rollback);
      const { analyzed, ...viaLambda } = await handler();
      assert.equal(typeof analyzed, 'number');
      assert.deepEqual(viaLambda, direct);
      assert.deepEqual(await invitationRows(db), expected);
      assert.equal((await handler()).created, 0);
      assert.deepEqual(await invitationRows(db), expected);
    } finally {
      setInvitationClock(null);
    }
  });
});

test('P4 cloud: Lambda rejects on a failed insert, rolls back prior writes and recovers', async () => {
  await withFixture(async db => {
    await db.query(`ALTER TABLE inbox_items ADD CONSTRAINT p4_cloud_test_block CHECK ("projectId" <> 'cloud-target-b') NOT VALID`);
    await assert.rejects(handler, { code: '23514', constraint: 'p4_cloud_test_block' });
    const failed = await status();
    assert.ok(failed.lastFailureAt);
    assert.equal(failed.lastCompletedAt, null);
    assert.equal(failed.error, 'DISPATCH_FAILED');
    assert.deepEqual((await db.query('SELECT id FROM inbox_items')).rows, []);

    await db.query('ALTER TABLE inbox_items DROP CONSTRAINT p4_cloud_test_block');
    const recovered = await handler();
    assert.equal(recovered.created, 2);
    assert.deepEqual(await status(), {
      mode: 'scheduler', enabled: true, intervalSeconds: 60, lastCompletedAt: recovered.at,
      lastFailureAt: failed.lastFailureAt, error: null,
    });
  });
});

test('P4 cloud: Staff status checks scheduler freshness and retains process mode behavior', async () => {
  await withFixture(async db => {
    assert.deepEqual(await status(), {
      mode: 'scheduler', enabled: false, intervalSeconds: 60, lastCompletedAt: null,
      lastFailureAt: null, error: null,
    });
    const run = await handler();
    const recent = await status();
    assert.equal(recent.lastCompletedAt, run.at);
    assert.equal(recent.enabled, true);
    await db.query(`UPDATE invitation_dispatch_state SET "lastCompletedAt" = clock_timestamp() - interval '181 seconds' WHERE id='singleton'`);
    const stale = await status();
    assert.equal(stale.enabled, false);
    assert.equal((await statusResponse('student-mia')).status, 403);

    for (const mode of [undefined, 'process', 'unknown']) {
      await withEnv({ INVITATION_DISPATCH_MODE: mode }, async () => {
        const expected = { ...stale, mode: 'process', enabled: false };
        assert.deepEqual(await status(), expected);
        try {
          startInvitationRunner(60_000, async () => {});
          assert.deepEqual(await status(), { ...expected, enabled: true });
        } finally {
          stopInvitationRunner();
        }
      });
    }
  });
});

test('P4 cloud: invalid PostgreSQL pool sizes reject before connecting', async () => {
  await withEnv({ DATABASE_MODE: 'postgres', DATABASE_URL: 'postgres://example.invalid/demo' }, async () => {
    for (const max of ['0', '21', '1.5', 'bad', '']) {
      await withEnv({ DATABASE_POOL_MAX: max }, async () => {
        await assert.rejects(database, /DATABASE_POOL_MAX must be an integer from 1 to 20/);
      });
    }
  });
});

test('P4 cloud: migration refuses PGlite mode before opening a database', () => {
  const result = spawnSync(process.execPath, [require.resolve('tsx/cli'), 'scripts/db-migrate.ts'], {
    env: { ...process.env, DATABASE_MODE: 'pglite', DATABASE_URL: 'postgres://example.invalid/demo' },
    encoding: 'utf8', timeout: 10_000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^Error db:migrate requires PostgreSQL\. Use db:setup for local PGlite\./);
  assert.doesNotMatch(result.stderr, /example\.invalid/);
  assert.equal(result.stdout, '');
});

test('P4 cloud: scheduled invocation drains AI jobs; without an OpenAI key they fail fast instead of waiting forever', async () => {
  await withEnv({ OPENAI_API_KEY: undefined, OPENAI_PROJECT_INTRO_MODEL: undefined }, async () => {
    await withFixture(async db => {
      const asked = await handle(new Request('http://localhost/api/projects/project-signup/questions', { method: 'POST', headers: { 'x-demo-user-id': 'student-mia', 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Cloud AI drain', body: 'Fictional.', wantsMentor: true, dueAt: null }) }), 'projectQuestions', 'project-signup');
      assert.equal(asked.status, 201);
      const before = (await db.query(`SELECT count(*)::int AS n FROM ai_jobs WHERE status='pending'`)).rows[0] as { n: number };
      assert.ok(before.n >= 1);
      const run = await handler();
      assert.ok(run.analyzed >= 1);
      const left = (await db.query(`SELECT status, error FROM ai_jobs WHERE status IN ('pending','processing')`)).rows;
      assert.deepEqual(left, []);
      const failed = (await db.query(`SELECT error FROM ai_jobs WHERE status='failed'`)).rows as { error: unknown }[];
      assert.ok(failed.length >= 1);
      assert.match(JSON.stringify(failed[0].error), /AI_CONFIG_MISSING/);
      const health = await (await handle(new Request('http://localhost/api/health'), 'health')).json();
      assert.equal(health.data.aiAnalysis, false);
    });
  });
});
