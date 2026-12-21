import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { env } from '../src/config/env.js';

const migrationName = '006_telegram_campaign_foundation.sql';
const migrationPath = fileURLToPath(new URL('../database/migrations/'+migrationName, import.meta.url));
const sql = await readFile(migrationPath, 'utf8');
const statements = sql
  .split(';')
  .map(statement => statement.trim())
  .filter(statement => statement && !/^--[^\n]*$/.test(statement));

const connection = await mysql.createConnection({
  ...env.db,
  charset: 'utf8mb4',
  multipleStatements: false
});

try {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(190) NOT NULL PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  const [existing] = await connection.execute(
    'SELECT version FROM schema_migrations WHERE version = ?',
    [migrationName]
  );
  if (existing.length) {
    console.log(migrationName+' already applied; nothing to do.');
    process.exitCode = 0;
  } else {
    // MySQL DDL implicitly commits. Record the migration only after every statement succeeds.
    // All DDL uses IF NOT EXISTS, so a partial first run can be safely retried.
    for (const statement of statements) await connection.query(statement);
    await connection.execute('INSERT INTO schema_migrations(version) VALUES(?)', [migrationName]);
    console.log('Applied '+migrationName+' ('+statements.length+' statements).');
  }
} catch (error) {
  console.error('Migration failed. Existing tables/data were not intentionally modified:', error.message);
  process.exitCode = 1;
} finally {
  await connection.end();
}
