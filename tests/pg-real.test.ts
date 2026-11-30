import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { Pool, type PoolClient } from 'pg';
import { ApiFailure, handle } from '../src/server/api';
import { setup, type Sql } from '../src/server/db';
import * as inbox from '../src/server/inbox';
import { dispatchInvitations, inboxNow, respond, setInvitationClock, setPreferences } from '../src/server/invitations';
import * as relay from '../src/server/relay';
import { seed } from '../src/server/seed';
import { demoUsers } from '../src/shared/fixtures';
import type { InboxFilter, InboxItem, InboxPage, InvitationItem } from '../src/shared/p4-types';
import type { Expertise } from '../src/shared/p5-types';
import type { QuestionThread, RelayProjectDetail } from '../src/shared/relay-types';
import type { Project, User } from '../src/shared/types';
import { confirmedTopics } from './p5-helpers';

interface Storage extends Sql {
  transaction<T>(run: (sql: Sql) => Promise<T>): Promise<T>;
}

const pooledUrl = process.env.PG_TEST_DATABASE_URL;
const options = { skip: !pooledUrl && 'PG_TEST_DATABASE_URL is unset; real PostgreSQL is required' };
const schema = `"pgtest_${randomBytes(12).toString('hex')}"`;
const pools: Pool[] = [];
const idleErrors: Error[] = [];
const failureConstraint = 'pgtest_block_notifications';
let schemaCreated = false;
let a: Storage;
let b: Storage;
let fanout: Storage;

function directEndpoint(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('PG_TEST_DATABASE_URL must be a PostgreSQL URL');
  }
  const [endpoint, ...domain] = url.hostname.split('.');
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !endpoint.endsWith('-pooler') || !domain.length) {
    throw new Error('PG_TEST_DATABASE_URL must use the Neon pooled hostname');
  }
  url.hostname = [endpoint.slice(0, -'-pooler'.length), ...domain].join('.');
  return url.toString();
}

// Discard driver messages, details and causes. They may contain connection information.
function pgError(operation: string, error: unknown) {
  const { code, constraint } = (error ?? {}) as { code?: unknown; constraint?: unknown };
  const safeCode = typeof code === 'string' && /^[A-Z0-9]{5}$/.test(code) ? code : undefined;
  const safeConstraint = constraint === failureConstraint ? failureConstraint : undefined;
  return Object.assign(new Error(`PostgreSQL ${operation} failed${safeCode ? ` (${safeCode})` : ''}`), {
    code: safeCode, constraint: safeConstraint,
  });
}

function createStorage(connectionString: string, max: number): Storage {
  const pool = new Pool({ connectionString, max, connectionTimeoutMillis: 15_000 });
  pools.push(pool);
  const initialized = new WeakMap<PoolClient, Promise<void>>();
  pool.on('connect', (client: PoolClient) => {
    const init = (async () => {
      await client.query('SET statement_timeout TO 15000');
      await client.query('SET lock_timeout TO 15000');
      // Omitting public also makes unqualified app SQL fail closed if a table is missing.
      await client.query(`SET search_path TO ${schema}`);
    })();
    void init.catch(() => {}); // checkout awaits this and releases a failed client.
    initialized.set(client, init);
  });
  pool.on('error', error => { idleErrors.push(pgError('idle connection', error)); });

  async function checkout() {
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const init = initialized.get(client);
      assert.ok(init, 'Pool connection must have schema initialization');
      await init;
      return client;
    } catch (error) {
      const safe = pgError('connection', error);
      client?.release(safe);
      throw safe;
    }
  }

  const sqlFor = (client: PoolClient): Sql => ({
    async query<T>(statement: string, params?: unknown[]) {
      try {
        return { rows: (await client.query(statement, params)).rows as T[] };
      } catch (error) {
        throw pgError('query', error);
      }
    },
  });

  return {
    async query<T>(statement: string, params?: unknown[]) {
      const client = await checkout();
      try {
        return await sqlFor(client).query<T>(statement, params);
      } finally {
        client.release();
      }
    },
    async transaction<T>(run: (sql: Sql) => Promise<T>) {
      const client = await checkout();
      const sql = sqlFor(client);
      let discard: Error | undefined;
      try {
        await sql.query('BEGIN');
        const result = await run(sql);
        await sql.query('COMMIT');
        return result;
      } catch (error) {
        try {
          await sql.query('ROLLBACK');
        } catch (rollbackError) {
          discard = pgError('rollback', rollbackError);
        }
        throw error;
      } finally {
        client.release(discard);
      }
    },
  };
}

before(async () => {
  if (!pooledUrl) return;
  const url = directEndpoint(pooledUrl);
  a = createStorage(url, 1);
  b = createStorage(url, 1);
  fanout = createStorage(url, 5);
  await a.query(`CREATE SCHEMA ${schema}`);
  schemaCreated = true;
  await setup(a);
});

beforeEach(async () => {
  if (!schemaCreated) return;
  await a.transaction(async sql => {
    await sql.query(`TRUNCATE inbox_items, inbox_preferences, project_introductions, project_referrals,
      project_posts, question_analyses, project_questions, project_relations, ai_jobs, github_source_cache,
      adoptions, referrals, comments, lessons, projects, users`);
    await sql.query('UPDATE invitation_dispatch_state SET "lastCompletedAt"=NULL, "lastFailureAt"=NULL, error=NULL');
    await seed(sql);
  });
});

after(async () => {
  try {
    if (schemaCreated) await a.query(`DROP SCHEMA ${schema} CASCADE`);
  } finally {
    const results = await Promise.allSettled(pools.map(pool => pool.end()));
    for (const result of results) {
      if (result.status === 'rejected') throw pgError('pool shutdown', result.reason);
    }
  }
  assert.deepEqual(idleErrors, []);
});

const [alex, mia, sarah, kevin] = demoUsers;
const day = 86_400_000;
const projectId = 'project-signup';
const dispatchLock = "SELECT id FROM invitation_dispatch_state WHERE id='singleton' FOR UPDATE";
const request = (user: User, path: string, method = 'GET', body?: object) =>
  new Request(`http://localhost/api/${path}`, {
    method, headers: { 'x-demo-user-id': user.id, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });

async function data<T>(response: Response, status = 200): Promise<T> {
  assert.equal(response.status, status);
  return (await response.json()).data;
}

// Exercise API routes against the same isolated storage used by the direct service calls.
async function withStorage<T>(db: Storage, run: () => Promise<T>) {
  const globals = globalThis as typeof globalThis & { passItOnDb?: Promise<Storage> };
  const previous = globals.passItOnDb;
  globals.passItOnDb = Promise.resolve(db);
  try {
    return await run();
  } finally {
    if (previous === undefined) delete globals.passItOnDb;
    else globals.passItOnDb = previous;
  }
}

async function project(id: string, owner: User | string, status: 'paused' | 'finished', topic: Expertise, age = 45) {
  await a.query(`INSERT INTO projects (id,"ownerId",title,summary,"courseOrClub",term,status,reflection,"codeUrl","createdAt")
    VALUES ($1,$2,$1,'Fictional project.','OSU','Spring',$3,'{"outcomes":["Shared handoff notes"]}',$4,
      clock_timestamp() - ($5::int * interval '1 day'))`,
  [id, typeof owner === 'string' ? owner : owner.id, status, `https://github.com/example/${id}`, age]);
  await confirmedTopics(a, id, [topic]);
}

async function pickupFixture(id: string, owner = alex, candidate = mia, topic: Expertise = 'front-end') {
  await project(`${id}-history`, candidate, 'finished', topic);
  await project(id, owner, 'paused', topic);
}

function ask(db: Storage, title: string, target = projectId, asker = mia) {
  return relay.askQuestion(request(asker, `projects/${target}/questions`, 'POST', {
    title, body: 'Fictional question details.', wantsMentor: true, dueAt: null,
  }), db, asker, target);
}

function refer(db: Storage, qid: string, staff = kevin) {
  return relay.refer(request(staff, `project-questions/${qid}/referral`, 'POST', {
    mentorId: sarah.id, reason: 'Sarah has relevant experience.',
  }), db, staff, qid);
}

function post(db: Storage, qid: string, author: User, kind: string, body: string) {
  return relay.addPost(request(author, `project-questions/${qid}/posts`, 'POST', { kind, body }), db, author, qid);
}

async function invitations() {
  return (await a.query<{ recipientId: string; eventKey: string; status: string; createdAt: Date }>(`
    SELECT "recipientId","eventKey",status,"createdAt" FROM inbox_items WHERE kind='invitation'
    ORDER BY "createdAt","eventKey","recipientId"`)).rows;
}

async function activityRows(event: string, qid: string) {
  return (await a.query(`SELECT "recipientId","eventKey","actorId",reasons,"postId","referralId"
    FROM inbox_items WHERE kind='activity' AND event=$1 AND "questionId"=$2 ORDER BY "recipientId"`, [event, qid])).rows;
}

async function backendPid(sql: Sql) {
  return (await sql.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0].pid;
}

// Drain both operations if one rejects, so the next fixture/teardown can run safely.
async function together<T extends readonly unknown[]>(operations: T) {
  try {
    return await Promise.all(operations);
  } finally {
    await Promise.allSettled(operations);
  }
}

function wrapTransactions(db: Storage, wrap: (sql: Sql) => Sql | Promise<Sql>): Storage {
  return { query: db.query, transaction: run => db.transaction(async sql => run(await wrap(sql))) };
}

// Pause the holder immediately after the locking statement and observe the other backend
// waiting on it. Failing operations release both gates so the harness can unwind.
async function lockRace<L, R>(
  first: (db: Storage) => Promise<L>, second: (db: Storage) => Promise<R>,
  holdsLock: (statement: string) => boolean = statement => statement === dispatchLock,
) {
  const locked = Promise.withResolvers<boolean>();
  const contender = Promise.withResolvers<number | null>();
  const holder = wrapTransactions(a, sql => ({
    async query<T>(statement: string, params?: unknown[]) {
      const result = await sql.query<T>(statement, params);
      if (holdsLock(statement)) {
        locked.resolve(true);
        const pid = await contender.promise;
        assert.ok(pid, 'Second operation did not reach its transaction');
        const self = await backendPid(sql);
        assert.notEqual(pid, self, 'Race requires distinct PostgreSQL backends');
        const deadline = Date.now() + 5_000;
        let blocked = false;
        do {
          const { rows } = await sql.query<{ blocked: boolean }>('SELECT $1::int = ANY(pg_blocking_pids($2::int)) AS blocked', [self, pid]);
          blocked = rows[0].blocked;
          if (!blocked) await sql.query('SELECT pg_sleep(0.03)');
        } while (!blocked && Date.now() < deadline);
        assert.ok(blocked, 'Second backend did not wait for the first transaction');
      }
      return result;
    },
  }));
  const waiter = wrapTransactions(b, async sql => {
    assert.ok(await locked.promise, 'First operation did not acquire the lock');
    contender.resolve(await backendPid(sql));
    return sql;
  });
  return together([
    first(holder).finally(() => locked.resolve(false)),
    second(waiter).finally(() => contender.resolve(null)),
  ] as const);
}

async function raceWithDispatch<T>(dispatchFirst: boolean, action: (db: Storage) => Promise<T>) {
  if (dispatchFirst) return lockRace(dispatchInvitations, action);
  const [result, dispatch] = await lockRace(action, dispatchInvitations);
  return [dispatch, result] as const;
}

async function dispatchFive() {
  const ready = Promise.withResolvers<void>();
  const pids: number[] = [];
  const db = wrapTransactions(fanout, async sql => {
    pids.push(await backendPid(sql));
    if (pids.length === 5) ready.resolve();
    await ready.promise;
    return sql;
  });
  const runs = await together(Array.from({ length: 5 }, () => dispatchInvitations(db).catch(error => {
    ready.resolve(); // Release already checked-out clients if another connection failed.
    throw error;
  })));
  assert.equal(new Set(pids).size, 5);
  return runs.reduce((sum, run) => sum + run.created, 0);
}

async function listAll(db: Sql, user: User, filter: InboxFilter, expected?: { removedMarker: string; unreadCount: number }): Promise<InboxItem[]> {
  const items: InboxItem[] = [];
  const cursors = new Set<string>();
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({ filter, limit: '2' });
    if (cursor) params.set('cursor', cursor);
    const page = await data<InboxPage>(await inbox.listInbox(request(user, `inbox?${params}`), db, user));
    if (expected) {
      assert.ok(!JSON.stringify(page).includes(expected.removedMarker), `${user.role} ${filter} exposed deleted text`);
      assert.equal(page.unreadCount, expected.unreadCount, `${user.role} ${filter} unread count`);
    }
    assert.ok(page.items.length <= 2);
    items.push(...page.items);
    cursor = page.nextCursor;
    if (cursor) {
      assert.equal(page.items.length, 2);
      assert.equal(cursor, page.items.at(-1)?.id);
      assert.ok(!cursors.has(cursor), 'Inbox cursor repeated');
      cursors.add(cursor);
    }
  } while (cursor);
  assert.equal(new Set(items.map(item => item.id)).size, items.length);
  return items;
}

test('PostgreSQL: two competing dispatches deliver the single-dispatch recipient set', options, async () => {
  await pickupFixture('double-a');
  await pickupFixture('double-b', mia, alex, 'database');
  const [first, second] = await lockRace(dispatchInvitations, dispatchInvitations);
  assert.deepEqual([first.created, second.created], [2, 0]);
  const persisted = await invitations();
  assert.deepEqual(persisted.map(({ eventKey, recipientId, status }) => [eventKey, recipientId, status]), [
    ['invite:pickup:double-a', mia.id, 'pending'],
    ['invite:pickup:double-b', alex.id, 'pending'],
  ]);
  assert.equal((await dispatchInvitations(a)).created, 0);
  assert.deepEqual(await invitations(), persisted);
});

test('PostgreSQL: five simultaneous dispatches respect rolling caps and permanent uniqueness', options, async () => {
  await project('target-cap', alex, 'paused', 'front-end');
  const targetCandidates = ['pg-student-a', 'pg-student-b', 'pg-student-c', 'pg-student-d'];
  for (const id of targetCandidates) {
    await a.query("INSERT INTO users (id,name,role,headline) VALUES ($1,$1,'student','Fictional student')", [id]);
    await project(`history-${id}`, id, 'finished', 'front-end');
  }
  await project('history-weekly', mia, 'finished', 'database');
  for (const index of [1, 2, 3, 4]) await project(`weekly-${index}`, alex, 'paused', 'database', 45 - index);
  const start = (await inboxNow(a)).getTime();
  let now = start;
  setInvitationClock(() => new Date(now));
  try {
    const expected: [number, string, string][] = [];
    for (const [offset, created] of [[0, 2], [1, 2], [2, 2], [3, 0], [7, 1], [8, 0]]) {
      now = start + offset * day;
      if (offset < 3) {
        expected.push([now, 'invite:pickup:target-cap', targetCandidates[offset]]);
        expected.push([now, `invite:pickup:weekly-${offset + 1}`, mia.id]);
      }
      if (offset === 7) expected.push([now, 'invite:pickup:weekly-4', mia.id]);
      assert.equal(await dispatchFive(), created, `dispatch count at day ${offset}`);
      const rows = await invitations();
      assert.deepEqual(rows.map(row => [row.createdAt.getTime(), row.eventKey, row.recipientId]), expected);
      assert.equal(new Set(rows.map(row => JSON.stringify([row.recipientId, row.eventKey]))).size, rows.length);
    }
  } finally {
    setInvitationClock(null);
  }
});

test('PostgreSQL: dispatch and the owner changing Paused to Ongoing settle pickup invitations in either order', options, async () => {
  for (const dispatchFirst of [false, true]) {
    const source = `status-race-${dispatchFirst}`;
    await pickupFixture(source);
    const changeStatus = (db: Storage) => withStorage(db, async () => data<Project>(await handle(
      request(alex, `projects/${source}`, 'PATCH', { status: 'ongoing' }), 'project', source,
    )));
    const [dispatch, updated] = await raceWithDispatch(dispatchFirst, changeStatus);
    assert.equal(dispatch.created, dispatchFirst ? 1 : 0);
    assert.equal(updated.status, 'ongoing');
    assert.deepEqual((await a.query('SELECT "ownerId",status FROM projects WHERE id=$1', [source])).rows,
      [{ ownerId: alex.id, status: 'ongoing' }]);
    const persisted = (await invitations()).filter(row => row.eventKey === `invite:pickup:${source}`);
    assert.deepEqual(persisted.map(row => [row.recipientId, row.status]), dispatchFirst ? [[mia.id, 'cancelled']] : []);
  }
});

test('PostgreSQL: dispatch and pickup settle the paused source in either order', options, async () => {
  for (const dispatchFirst of [false, true]) {
    const source = `pickup-race-${dispatchFirst}`;
    await pickupFixture(source);
    const requestId = randomUUID();
    const codeUrl = `https://github.com/example/successor-${dispatchFirst}`;
    const pickup = async (db: Storage) => data<RelayProjectDetail>(await relay.pickup(
      request(mia, `projects/${source}/pickups`, 'POST', {
        requestId, codeUrl, pickupType: 'continue', title: 'Successor project', goal: 'Carry the work forward.',
      }), db, mia, source), 201);
    const [dispatch, successor] = await raceWithDispatch(dispatchFirst, pickup);
    assert.equal(dispatch.created, dispatchFirst ? 1 : 0);
    const persisted = (await invitations()).filter(row => row.eventKey === `invite:pickup:${source}`);
    assert.deepEqual(persisted.map(row => [row.recipientId, row.status]), dispatchFirst ? [[mia.id, 'cancelled']] : []);
    assert.deepEqual((await a.query(`SELECT r."projectId", r."requestId", p."ownerId", p.status, p."codeUrl"
      FROM project_relations r JOIN projects p ON p.id=r."projectId" WHERE r."sourceProjectId"=$1`, [source])).rows, [
      { projectId: successor.project.id, requestId, ownerId: mia.id, status: 'ongoing', codeUrl },
    ]);
  }
});

test('PostgreSQL: opting out during dispatch cancels pending invitations and preserves Activity', options, async () => {
  await pickupFixture('opt-out', mia, alex);
  const [dispatch, question] = await lockRace(dispatchInvitations, async db => {
    assert.deepEqual(await data(await setPreferences(request(alex, 'inbox/preferences', 'PATCH', {
      automaticInvitations: false,
    }), db, alex)), { automaticInvitations: false });
    return (await data<QuestionThread>(await ask(b, 'Activity while invitations are disabled'), 201)).question;
  });
  assert.equal(dispatch.created, 1);
  assert.deepEqual((await invitations()).map(row => [row.eventKey, row.recipientId, row.status]), [
    ['invite:pickup:opt-out', alex.id, 'cancelled'],
  ]);
  assert.deepEqual((await a.query('SELECT "automaticInvitations" FROM inbox_preferences WHERE "userId"=$1', [alex.id])).rows,
    [{ automaticInvitations: false }]);
  assert.deepEqual(await activityRows('question_created', question.id), [
    { recipientId: alex.id, eventKey: `question:${question.id}`, actorId: mia.id, reasons: ['project_owner'], postId: null, referralId: null },
  ]);
});

test('PostgreSQL: concurrent referrals commit exactly one referral and its notifications', options, async () => {
  const q = (await data<QuestionThread>(await ask(a, 'Concurrent referral question'), 201)).question;
  const otherStaff = { ...kevin, id: 'pg-second-staff' };
  await a.query("INSERT INTO users (id,name,role,headline) VALUES ($1,'Second staff','staff','Fictional staff')", [otherStaff.id]);
  const [winner, loser] = await lockRace(
    db => refer(db, q.id),
    async db => {
      try {
        return { status: (await refer(db, q.id, otherStaff)).status };
      } catch (error) {
        if (!(error instanceof ApiFailure)) throw error;
        return { status: error.status, code: error.code };
      }
    },
  );
  const thread = await data<QuestionThread>(winner, 201);
  assert.deepEqual(loser, { status: 409, code: 'ALREADY_REFERRED' });
  const id = thread.referral?.id;
  assert.ok(id);
  assert.deepEqual((await a.query('SELECT id,"staffId","mentorId" FROM project_referrals WHERE "questionId"=$1', [q.id])).rows,
    [{ id, staffId: kevin.id, mentorId: sarah.id }]);
  assert.deepEqual(await activityRows('referral_created', q.id), [
    { recipientId: sarah.id, eventKey: `referral:${id}`, actorId: kevin.id, reasons: ['assigned_mentor'], postId: null, referralId: id },
    { recipientId: mia.id, eventKey: `referral:${id}`, actorId: kevin.id, reasons: ['question_author'], postId: null, referralId: id },
  ]);
});

test('PostgreSQL: a notification constraint aborts both the post and question writes', options, async () => {
  const q = (await data<QuestionThread>(await ask(a, 'Existing question for rollback test'), 201)).question;
  const snapshot = async () => Promise.all([
    a.query('SELECT id FROM project_questions ORDER BY id'),
    a.query('SELECT id FROM project_posts ORDER BY id'),
    a.query('SELECT id FROM inbox_items ORDER BY id'),
    a.query('SELECT id FROM ai_jobs ORDER BY id'),
  ]);
  const before = await snapshot();
  const failures: unknown[] = [];
  const db: Storage = { query: b.query, transaction: async run => {
    try { return await b.transaction(run); }
    catch (error) { failures.push(error); throw error; }
  } };
  await a.query(`ALTER TABLE inbox_items ADD CONSTRAINT ${failureConstraint} CHECK (false) NOT VALID`);
  try {
    const responses = await withStorage(db, async () => [
      await handle(request(mia, `project-questions/${q.id}/posts`, 'POST', {
        body: 'This post must roll back.', kind: 'comment',
      }), 'questionPosts', q.id),
      await handle(request(mia, `projects/${projectId}/questions`, 'POST', {
        title: 'This question must roll back.', body: '', wantsMentor: true, dueAt: null,
      }), 'projectQuestions', projectId),
    ]);
    for (const response of responses) {
      assert.equal(response.status, 500);
      assert.equal((await response.json()).error.code, 'SERVER_ERROR');
    }
    assert.equal(failures.length, 2);
    for (const error of failures) {
      assert.equal((error as { code: string }).code, '23514');
      assert.equal((error as { constraint: string }).constraint, failureConstraint);
    }
    assert.deepEqual(await snapshot(), before);
  } finally {
    await a.query(`ALTER TABLE inbox_items DROP CONSTRAINT ${failureConstraint}`);
  }
});

test('PostgreSQL: inbox cursor preserves exact microseconds and ID ties across pages', options, async () => {
  const q = (await data<QuestionThread>(await ask(a, 'Question for exact ordering'), 201)).question;
  await a.query(`INSERT INTO inbox_items (id,"recipientId",kind,"eventKey",event,"actorId","projectId","questionId","createdAt")
    SELECT id,$1,'activity','question:pg-order:' || id,'question_created',$2,$3,$4,
      '2030-01-01T00:00:00.123456Z'::timestamptz + delta * interval '1 microsecond'
    FROM (VALUES ('a-newer',1),('tie-e',0),('tie-a',0),('tie-c',0),('tie-b',0),('tie-d',0),('z-older',-1)) AS fixture(id,delta)`,
  [sarah.id, mia.id, projectId, q.id]);
  const persisted = (await a.query<{ id: string }>(`SELECT id FROM inbox_items WHERE "recipientId"=$1
    ORDER BY "createdAt" DESC, id DESC`, [sarah.id])).rows.map(row => row.id);
  assert.deepEqual(persisted, ['a-newer', 'tie-e', 'tie-d', 'tie-c', 'tie-b', 'tie-a', 'z-older']);
  assert.deepEqual((await listAll(b, sarah, 'all')).map(item => item.id), persisted);
});

test('PostgreSQL: only the remover can see or mark read a removed post notification', options, async () => {
  const q = (await data<QuestionThread>(await ask(a, 'Question for deletion'), 201)).question;
  await data<QuestionThread>(await refer(a, q.id), 201);
  // Keep multiple pages of visible Activity for the asker after the reply is hidden.
  await data<QuestionThread>(await ask(a, 'Independent Activity for Mia', 'project-events', alex), 201);
  await data<QuestionThread>(await ask(a, 'Second Activity for Mia', 'project-events', alex), 201);
  const marker = `Private removed post ${randomUUID()}`;
  const reply = await data<QuestionThread>(await post(a, q.id, sarah, 'mentor_reply', marker), 201);
  const id = reply.posts[0].id;
  const snapshot = async () => (await a.query<{ id: string; recipientId: string; readAt: Date | null }>(
    'SELECT * FROM inbox_items WHERE "postId"=$1 ORDER BY "recipientId"', [id],
  )).rows;
  const history = await snapshot();
  assert.deepEqual(history.map(row => row.recipientId), [kevin.id, alex.id, mia.id]);
  assert.ok(history.every(row => row.readAt === null));
  const notificationIds = new Set(history.map(row => row.id));
  const removerItem = history.find(row => row.recipientId === alex.id)!;
  const actors = [
    { user: alex, unreadBefore: 2, unreadAfter: 2 },
    { user: mia, unreadBefore: 4, unreadAfter: 3 },
    { user: sarah, unreadBefore: 1, unreadAfter: 1 },
    { user: kevin, unreadBefore: 1, unreadAfter: 0 },
  ];
  for (const { user, unreadBefore } of actors) {
    const page = await data<InboxPage>(await inbox.listInbox(request(user, 'inbox?limit=2'), b, user));
    assert.equal(page.unreadCount, unreadBefore);
    assert.equal(page.items.some(item => item.kind === 'activity' && item.preview === marker), user.id !== sarah.id);
  }
  const deleted = await data<QuestionThread>(await relay.deletePost(a, alex, id));
  assert.ok(!JSON.stringify(deleted).includes(marker));
  const [stored] = (await a.query('SELECT body,"deletedAt","deletedBy" FROM project_posts WHERE id=$1', [id])).rows;
  assert.equal(stored.body, marker);
  assert.equal(stored.deletedBy, alex.id);
  assert.ok(stored.deletedAt instanceof Date);
  assert.deepEqual(await snapshot(), history);
  assert.ok(!JSON.stringify(history).includes(marker));

  for (const { user, unreadAfter } of actors) {
    for (const filter of ['all', 'unread', 'invitations'] as const) {
      const items = await listAll(b, user, filter, { removedMarker: marker, unreadCount: unreadAfter });
      assert.equal(items.length, filter === 'invitations' ? 0 : unreadAfter);
      const matching = items.filter(item => notificationIds.has(item.id));
      if (user.id === alex.id && filter !== 'invitations') {
        assert.equal(matching.length, 1);
        const [item] = matching;
        assert.equal(item.id, removerItem.id);
        assert.ok(item.kind === 'activity' && item.removed);
        assert.equal(item.preview, null);
        assert.equal(item.questionId, q.id);
      } else {
        assert.deepEqual(matching, []);
      }
    }
  }

  await withStorage(b, async () => {
    for (const user of [mia, sarah, kevin]) {
      const ownItem = history.find(row => row.recipientId === user.id);
      const itemId = ownItem?.id ?? removerItem.id;
      const response = await handle(request(user, `inbox/${itemId}`, 'PATCH', { read: true }), 'inboxItem', itemId);
      const payload = await response.json();
      assert.equal(response.status, 404);
      assert.equal(payload.error.code, 'NOT_FOUND');
      assert.ok(!JSON.stringify(payload).includes(marker));
    }
    const item = await data<InboxItem>(await handle(request(alex, `inbox/${removerItem.id}`, 'PATCH', { read: true }),
      'inboxItem', removerItem.id));
    assert.ok(item.kind === 'activity' && item.removed);
    assert.equal(item.preview, null);
    assert.ok(item.readAt);
    assert.ok(!JSON.stringify(item).includes(marker));
    const after = await snapshot();
    assert.deepEqual(after.map(row => row.readAt), [null, new Date(item.readAt), null]);
    assert.ok(!(await listAll(b, alex, 'unread', { removedMarker: marker, unreadCount: 1 })).some(row => row.id === item.id));
  });
});

test('PostgreSQL: concurrent mark-read and accept calls preserve their first timestamps', options, async () => {
  const q = (await data<QuestionThread>(await ask(a, 'Question for concurrent read'), 201)).question;
  const [activity] = (await a.query<{ id: string }>('SELECT id FROM inbox_items WHERE "questionId"=$1', [q.id])).rows;
  const read = async (db: Storage) => db.transaction(async sql => {
    const item = await data<InboxItem>(await inbox.markRead(
      request(alex, `inbox/${activity.id}`, 'PATCH', { read: true }), sql, alex, activity.id,
    ));
    const [stored] = (await sql.query<{ exactReadAt: string }>('SELECT "readAt"::text AS "exactReadAt" FROM inbox_items WHERE id=$1', [activity.id])).rows;
    return { readAt: item.readAt, exactReadAt: stored.exactReadAt };
  });
  const [firstRead, secondRead] = await lockRace(read, read, statement => statement.startsWith('UPDATE inbox_items SET "readAt"='));
  assert.ok(firstRead.readAt);
  assert.deepEqual(secondRead, firstRead);

  await pickupFixture('accept-race');
  assert.equal((await dispatchInvitations(a)).created, 1);
  const [invitation] = (await a.query<{ id: string }>("SELECT id FROM inbox_items WHERE kind='invitation'")).rows;
  const accept = async (db: Storage) => data<InvitationItem>(await respond(
    request(mia, `invitations/${invitation.id}/respond`, 'POST', { action: 'accept' }), db, mia, invitation.id,
  ));
  const [firstAccept, secondAccept] = await lockRace(accept, accept);
  assert.ok(firstAccept.respondedAt);
  assert.equal(firstAccept.status, 'accepted');
  assert.deepEqual(secondAccept, firstAccept);
  assert.deepEqual((await a.query('SELECT id,status,"readAt","respondedAt" FROM inbox_items ORDER BY kind')).rows, [
    { id: activity.id, status: null, readAt: new Date(firstRead.readAt), respondedAt: null },
    { id: invitation.id, status: 'accepted', readAt: new Date(firstAccept.respondedAt), respondedAt: new Date(firstAccept.respondedAt) },
  ]);
  assert.deepEqual((await a.query('SELECT id FROM project_relations')).rows, []);
});
