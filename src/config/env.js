import {readFileSync} from 'node:fs';
import 'dotenv/config';

function positiveInteger(name, value, fallback, max = Number.MAX_SAFE_INTEGER) {
  const parsed = value === undefined || value === '' ? fallback : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > max) {
    throw new Error(`${name} must be a positive integer${max < Number.MAX_SAFE_INTEGER ? ` no greater than ${max}` : ''}.`);
  }
  return parsed;
}

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

const rawDbUrl = process.env.MYSQL_URL || process.env.DATABASE_URL;
let parsedDbUrl;
if (rawDbUrl) {
  try { parsedDbUrl = new URL(rawDbUrl); }
  catch { throw new Error('MYSQL_URL/DATABASE_URL is invalid.'); }
}

const dbHost = process.env.DB_HOST || parsedDbUrl?.hostname;
const dbName = process.env.DB_NAME || parsedDbUrl?.pathname?.replace(/^\//, '');
const dbUser = process.env.DB_USER || (parsedDbUrl?.username ? decodeURIComponent(parsedDbUrl.username) : undefined);
if (!dbHost || !dbName || !dbUser) {
  throw new Error('Set DB_HOST, DB_NAME, DB_USER or MYSQL_URL in .env.');
}

const adminIds = (process.env.ADMIN_TELEGRAM_IDS ?? '')
  .split(',').map(v => v.trim()).filter(Boolean).map(Number);
if (adminIds.some(id => !Number.isSafeInteger(id) || id <= 0)) {
  throw new Error('ADMIN_TELEGRAM_IDS must contain numeric Telegram IDs.');
}

const adminPinSalt = required('ADMIN_PIN_SALT');
const adminPinHash = required('ADMIN_PIN_HASH');
if (!/^[a-f0-9]{32}$/i.test(adminPinSalt)) throw new Error('ADMIN_PIN_SALT must be 32 hexadecimal characters.');
if (!/^[a-f0-9]{128}$/i.test(adminPinHash)) throw new Error('ADMIN_PIN_HASH must be 128 hexadecimal characters.');

export const env = {
  clientBotToken: required('CLIENT_BOT_TOKEN'),
  adminBotToken: required('ADMIN_BOT_TOKEN'),
  adminTelegramIds: new Set(adminIds),
  adminPinSalt,
  adminPinHash,
  db: {
    host: dbHost,
    ...(process.env.DB_PUBLIC_KEY_FILE ? {serverPublicKey:readFileSync(process.env.DB_PUBLIC_KEY_FILE,'utf8')} : {}),
    ...(process.env.DB_CA_FILE ? {ssl:{ca:readFileSync(process.env.DB_CA_FILE,'utf8'),rejectUnauthorized:true,verifyIdentity:true}} : {}),
    port: positiveInteger('DB_PORT', process.env.DB_PORT || parsedDbUrl?.port, 3306, 65535),
    database: dbName,
    user: dbUser,
    password: process.env.DB_PASSWORD ?? (parsedDbUrl?.password ? decodeURIComponent(parsedDbUrl.password) : ''),
    connectionLimit: positiveInteger('DB_CONNECTION_LIMIT', process.env.DB_CONNECTION_LIMIT, 10, 100)
  },
  defaultWarehouseCode: process.env.DEFAULT_WAREHOUSE_CODE || 'MAIN',
  productsPerPage: positiveInteger('PRODUCTS_PER_PAGE', process.env.PRODUCTS_PER_PAGE, 5, 10)
};
