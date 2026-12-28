import {pool} from '../src/db/pool.js';
import {env} from '../src/config/env.js';
import {account} from '../web/access.js';
const [action,id=process.env.WEB_ADMIN_ID]=process.argv.slice(2);
try{
  if(!['bootstrap','pair','reset'].includes(action)||!env.adminTelegramIds.has(Number(id)))
    throw Error('Dùng bootstrap, pair hoặc reset cùng ID trong ADMIN_TELEGRAM_IDS.');
  const result=await account(pool,null,{id,action});
  console.log('Lưu riêng, không gửi vào nhóm hoặc GitHub.');
  if(result.password)console.log('Mật khẩu:',result.password);
  console.log('Mã ghép một lần (15 phút):',result.pair);
}finally{await pool.end()}
