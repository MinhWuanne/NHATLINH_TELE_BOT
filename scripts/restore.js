// Offline CLI. Never import over a live schema.
import {env} from '../src/config/env.js';
import mysql from 'mysql2/promise';
import {restoreStream} from '../web/backup.js';
import {stat} from 'node:fs/promises';
const [file,target]=process.argv.slice(2);
if(!file?.endsWith('.sql.gz')||!(await stat(file)).isFile()||!/^nl_restore_[A-Za-z0-9_]{1,45}$/.test(target||'')||
  target.toLowerCase()===env.db.database.toLowerCase()||!['127.0.0.1','localhost','::1'].includes(env.db.host))
  throw Error('Chọn bản sao tin cậy và tên CSDL mới nl_restore_... trên máy cục bộ.');
const {database,connectionLimit,...options}=env.db;
const conn=await mysql.createConnection(options);
try{
  await conn.query('CREATE DATABASE '+target+' CHARACTER SET utf8mb4');
  await restoreStream(env.db,target,file);
  await conn.query('USE '+target);
  for(const table of ['web_sessions','web_devices','web_invites'])await conn.query('DELETE FROM '+table);
  await conn.query('UPDATE web_operators SET pair_hash=NULL,pair_until=NULL');
  await conn.query('UPDATE bot_control SET enabled=0');
  await conn.query('UPDATE bot_route SET holder=NULL,holder_name=NULL,valid_until=NULL');
  await conn.query('DELETE FROM bot_sources');
  await conn.query("UPDATE message_campaigns SET status='PAUSED' WHERE status IN ('SCHEDULED','RUNNING')");
  // A snapshot may predate actual Telegram delivery. Do not replay old work.
  await conn.query("UPDATE message_campaign_schedules SET status='CANCELLED' WHERE status='PROCESSING'");
  const [[row]]=await conn.query('SELECT COUNT(*) AS products FROM products');
  console.log('Đã khôi phục vào',target,row,'Bot đã tắt. Đợt đang xử lý đã hủy. Kiểm tra các lịch còn lại trước khi bật.');
}finally{await conn.end()}
