import {readFile} from 'node:fs/promises';
import mysql from 'mysql2/promise';
import {backups} from '../web/backup.js';

const upgrades=['010_support','011_campaign_photos','012_live_support','013_support_photos','014_client_context','015_guest_inbox'];
export async function prepare(db,apply=false){
  if(!['127.0.0.1','localhost'].includes(db.host)||!/^\w+$/.test(db.database)||!process.env.NL_BACKUP_DIR)
    throw Error('Cần MySQL cục bộ và thư mục sao lưu.');
  const pool=mysql.createPool({...db,connectionLimit:1,multipleStatements:true});
  try{
    const check=async()=>{
      const [[row]]=await pool.query(`SELECT b.enabled,r.selected,
        COALESCE(r.valid_until>UTC_TIMESTAMP(3),0) busy,
        (SELECT COUNT(*) FROM bot_sources WHERE seen>=UTC_TIMESTAMP(3)-INTERVAL 15 SECOND) online,
        (SELECT COUNT(*) FROM products) products,
        (SELECT COUNT(*) FROM web_operators WHERE role='OWNER' AND active=1) owners,
        (SELECT COUNT(*) FROM message_campaigns WHERE status IN ('SCHEDULED','RUNNING')) campaigns,
        (SELECT COUNT(*) FROM message_campaign_schedules WHERE status='PROCESSING') processing
        FROM bot_control b JOIN bot_route r ON r.id=b.id WHERE b.id=1`);
      if(!row)throw Error('Thiếu cấu hình nguồn 009.');
      return row;
    };
    const row=await check();
    console.log('Database',db.database,row);
    if(!apply)return;
    const quiet=r=>!r.enabled&&!r.busy&&!r.online&&!r.processing;
    if(!quiet(row))throw Error('Tạm dừng bot, đợi xử lý xong, dừng web cũ và đợi 60 giây rồi thử lại.');
    const backup=backups(db,pool);
    if(!backup.status().enabled)throw Error('Thiếu đường dẫn tuyệt đối NL_BACKUP_DIR.');
    console.log('Sao lưu trước khi nâng cấp',await backup.run());
    if(!quiet(await check()))throw Error('Nguồn đã thay đổi, dừng nâng cấp.');
    for(const name of upgrades){
      console.log('Kiểm tra',name);
      await pool.query(await readFile(new URL('../database/migrations/'+name+'.sql',import.meta.url),'utf8'));
    }
    await pool.query('SELECT live_id FROM support_sessions LIMIT 0');
    await pool.query('SELECT slot FROM campaign_photos LIMIT 0');
    await pool.query('SELECT telegram_file_id FROM support_photos LIMIT 0');
    await pool.query('SELECT chat_id FROM guest_sessions LIMIT 0');
    console.log('Schema 015 OK. Bot vẫn tắt. Kiểm tra lịch gửi trước khi bật.');
  }finally{await pool.end()}
}
