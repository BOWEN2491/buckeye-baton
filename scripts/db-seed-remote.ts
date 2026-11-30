import { closeDatabase, database } from '../src/server/db';
import { seed } from '../src/server/seed';

const databaseUrl = process.env.DATABASE_URL;

async function main() {
  if (process.env.DATABASE_MODE === 'pglite') throw new Error('db:seed:remote requires PostgreSQL. Use db:setup for local PGlite.');
  if (!databaseUrl) throw new Error('DATABASE_URL is required for db:seed:remote.');
  try {
    await seed(await database());
  } finally {
    await closeDatabase();
  }
  console.log('Demo seed ensured (postgres).');
}

main().catch(error => {
  const { name, message } = error instanceof Error ? error : new Error('Remote seed failed.');
  console.error(name, databaseUrl ? message.replaceAll(databaseUrl, '[redacted]') : message);
  process.exitCode = 1;
});
