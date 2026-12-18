import { pool, checkDatabase } from './db/pool.js';
import { clientBot } from './client/bot.js';
import { adminBot } from './admin/bot.js';

async function main() {
  await checkDatabase();
  console.log('MySQL connection: OK');
  await Promise.all([
    clientBot.telegram.setMyCommands([
      { command: 'start', description: 'Mở giao diện tra cứu sản phẩm' },
      { command: 'help', description: 'Hướng dẫn sử dụng bot' }
    ]),
    adminBot.telegram.setMyCommands([
      { command: 'start', description: 'Mở bảng điều khiển quản trị' },
      { command: 'help', description: 'Hướng dẫn sử dụng Admin Bot' }
    ])
  ]);
  await Promise.all([clientBot.launch(), adminBot.launch()]);
  console.log('Client and Admin bots are running.');
}

async function shutdown(signal) {
  console.log(`Received ${signal}; stopping bots...`);
  clientBot.stop(signal);
  adminBot.stop(signal);
  await pool.end();
  process.exit(0);
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

main().catch(async (error) => {
  console.error('Startup failed:', error);
  await pool.end();
  process.exit(1);
});
