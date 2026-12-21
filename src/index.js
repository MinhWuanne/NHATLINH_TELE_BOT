import { pool, checkDatabase } from './db/pool.js';
import { clientBot } from './client/bot.js';
import { adminBot } from './admin/bot.js';
import { startCampaignScheduler, recoverInterruptedDeliveries } from './jobs/message-scheduler.js';

let stopCampaignScheduler = () => {};

async function main() {
  await checkDatabase();
  console.log('MySQL connection: OK');
  await recoverInterruptedDeliveries();
  await Promise.all([
    clientBot.telegram.setMyCommands([
      { command: 'start', description: 'Mở giao diện tra cứu sản phẩm' },
      { command: 'help', description: 'Hướng dẫn sử dụng bot' },
      { command: 'consent', description: 'Đồng ý nhận tin chiến dịch' },
      { command: 'stop', description: 'Ngừng nhận tin chiến dịch' }
    ]),
    adminBot.telegram.setMyCommands([
      { command: 'start', description: 'Mở bảng điều khiển quản trị' },
      { command: 'help', description: 'Hướng dẫn sử dụng Admin Bot' },
      { command: 'groups', description: 'Danh sách nhóm Telegram' },
      { command: 'group_welcome', description: 'Bật/tắt lời chào nhóm' },
      { command: 'group_announcements', description: 'Bật/tắt chiến dịch trong nhóm' },
      { command: 'campaigns', description: 'Danh sách chiến dịch gửi tin' },
      { command: 'campaign_create', description: 'Tạo chiến dịch gửi tin' },
      { command: 'campaign_activate', description: 'Kích hoạt chiến dịch' },
      { command: 'campaign_pause', description: 'Tạm dừng chiến dịch' },
      { command: 'campaign_resume', description: 'Tiếp tục chiến dịch' },
      { command: 'campaign_cancel', description: 'Hủy chiến dịch' },
      { command: 'campaign_report', description: 'Báo cáo gửi tin' },
      { command: 'campaign_report', description: 'Báo cáo gửi tin' }
    ])
  ]);
  await Promise.all([clientBot.launch(), adminBot.launch()]);
  stopCampaignScheduler = startCampaignScheduler(clientBot);
  console.log('Client and Admin bots are running.');
}

async function shutdown(signal) {
  console.log(`Received ${signal}; stopping bots...`);
  stopCampaignScheduler();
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
