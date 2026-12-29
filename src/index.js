import {assertLease} from '../web/routing.js';
import { pool, checkDatabase } from './db/pool.js';
import { clientBot } from './client/bot.js';
import { adminBot } from './admin/bot.js';
import { startCampaignScheduler, recoverInterruptedDeliveries } from './jobs/message-scheduler.js';

let stopCampaignScheduler = () => {};

async function main() {
  await checkDatabase();
  const guard=()=>assertLease(pool,process.env.BOT_LEASE);
  await guard();
  const pollingBots=new Set();
  for(const bot of [clientBot,adminBot]){
    const handle=bot.handleUpdate.bind(bot);
    bot.handleUpdate=async (...args)=>{await guard();return handle(...args)};
    const call=bot.telegram.callApi.bind(bot.telegram);
    bot.telegram.callApi=async (method,args,options)=>{
      await guard();
      if(method==='getUpdates'&&args.timeout){
        args={...args,timeout:8};
        if(!pollingBots.has(bot)){
          pollingBots.add(bot);
          if(pollingBots.size===2)process.send?.('ready');
        }
      }
      const response=await call(method,args,options);
      if(method==='getUpdates'&&process.connected)process.send?.({poll:bot===clientBot?'client':'admin'});
      return response;
    };
  }
  console.log('MySQL connection: OK');
  await recoverInterruptedDeliveries();
  await Promise.all([
    clientBot.telegram.setMyCommands([
      { command: 'start', description: 'Trang chủ / Home' },
      { command: 'language', description: 'Tiếng Việt / English' },
      { command: 'search', description: 'Tìm sản phẩm / Search' },
      { command: 'help', description: 'Hướng dẫn / Help' },
      { command: 'support', description: 'Nhắn nhân viên / Contact support' },
      { command: 'endchat', description: 'Kết thúc hỗ trợ / End chat' },
      { command: 'consent', description: 'Nhận thông báo / Subscribe' },
      { command: 'stop', description: 'Ngừng nhận tin / Unsubscribe' }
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
      { command: 'campaign_report', description: 'Báo cáo gửi tin' }
    ])
  ]);
  await Promise.all([clientBot.telegram.getMe(), adminBot.telegram.getMe()]);
  stopCampaignScheduler = startCampaignScheduler(clientBot,guard);
  console.log('Campaign scheduler started. Starting bots.');
  const polling=Promise.all([clientBot.launch(),adminBot.launch()]);
  await polling;
}

let stopping=false;
async function shutdown(signal) {
  if(stopping)return;
  stopping=true;
  console.log(`Received ${signal}; stopping bots...`);
  const drained=stopCampaignScheduler();
  for(const bot of [clientBot,adminBot]){
    try{bot.stop(signal)}catch{ /* polling not started */ }
  }
  await drained;
  await pool.end();
  process.exit(0);
}

process.on('message',msg=>{if(msg==='stop')shutdown('WEB')});
process.once('disconnect',()=>shutdown('PARENT'));
process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

main().catch(async (error) => {
  stopCampaignScheduler();
  console.error('Bot stopped:',error.code||'check database, Telegram and source lease');
  await pool.end();
  process.exit(1);
});
