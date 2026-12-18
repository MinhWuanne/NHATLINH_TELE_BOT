import 'dotenv/config';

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
if (adminIds.some(id => !Number.isSafeInteger(id))) {
  throw new Error('ADMIN_TELEGRAM_IDS must contain numeric Telegram IDs.');
}

export const env = {
  clientBotToken: required('CLIENT_BOT_TOKEN'),
  adminBotToken: required('ADMIN_BOT_TOKEN'),
  adminTelegramIds: new Set(adminIds),
  db: {
    host: dbHost,
    port: Number(process.env.DB_PORT || parsedDbUrl?.port || 3306),
    database: dbName,
    user: dbUser,
    password: process.env.DB_PASSWORD ?? (parsedDbUrl?.password ? decodeURIComponent(parsedDbUrl.password) : ''),
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT ?? 10)
  },
  defaultWarehouseCode: process.env.DEFAULT_WAREHOUSE_CODE || 'MAIN',
  productsPerPage: Math.max(1, Math.min(10, Number(process.env.PRODUCTS_PER_PAGE || 5)))
};
