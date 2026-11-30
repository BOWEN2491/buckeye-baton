import { closeDatabase, database, setup } from '../src/server/db';

const databaseUrl = process.env.DATABASE_URL;

async function main() {
  if (process.env.DATABASE_MODE === 'pglite') throw new Error('db:migrate requires PostgreSQL. Use db:setup for local PGlite.');
  if (!databaseUrl) throw new Error('DATABASE_URL is required for db:migrate.');
  try {
    await setup(await database());
  } finally {
    await closeDatabase();
  }
  console.log('Migration applied (postgres).');
}

main().catch(error => {
  const { name, message } = error instanceof Error ? error : new Error('Migration failed.');
  console.error(name, databaseUrl ? message.replaceAll(databaseUrl, '[redacted]') : message);
  process.exitCode = 1;
});
