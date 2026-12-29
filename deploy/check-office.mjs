// Read-only. No getUpdates, webhook changes, polling or Telegram messages.
import {networkInterfaces} from 'node:os';
import {lookup} from 'node:dns/promises';
import {get} from 'node:https';
import mysql from 'mysql2/promise';
import {officeEndpoint,officePolicy} from '../web/office.js';
import {readIdentity} from '../web/identity.js';
import {backups} from '../web/backup.js';

let stage='configuration';
async function check(){
  const {env}=await import('../src/config/env.js');
  const e=process.env;
  const ip=e.WEB_BIND;
  if(!env.adminTelegramIds.has(Number(e.WEB_ADMIN_ID))||!env.db.password||env.db.user==='root'||
     !['localhost','127.0.0.1'].includes(env.db.host)||e.BOT_ONLY==='1')throw Error();
  stage='LAN / DNS / HTTPS';
  if(!ip||ip==='127.0.0.1'||!officePolicy(ip,e.WEB_NETWORKS,e.WEB_ACCESS,networkInterfaces())(ip))throw Error();
  const {origin,name}=officeEndpoint(ip,Number(e.WEB_PORT),e.WEB_HOSTNAME);
  if(!name||(await lookup(name,{all:true})).some(x=>x.address!==ip))throw Error();
  readIdentity(e);
  console.log('LAN OK',origin,e.WEB_NETWORKS);
  stage='Telegram tokens / webhook';
  const bots=[];
  for(const token of [env.clientBotToken,env.adminBotToken]){
    if(!/^\d+:[a-zA-Z0-9_-]{35}$/.test(token))throw Error();
    for(const method of ['getMe','getWebhookInfo']){
      const response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{redirect:'error',signal:AbortSignal.timeout(10000)});
      const {ok,result}=await response.json();
      if(!response.ok||!ok||result.url)throw Error();
      if(method==='getMe'){
        if(!result.is_bot)throw Error();
        bots.push(result.id);
        console.log(bots.length===1?'Client':'Admin','@'+result.username);
      }else console.log('Pending:',result.pending_update_count);
    }
  }
  if(bots[0]===bots[1])throw Error();
  stage='MySQL / migrations / backup';
  const pool=mysql.createPool(env.db);
  try{
    const backup=backups(env.db,pool);
    if(!backup.status().enabled)throw Error();
    const [[row]]=await pool.query(`SELECT r.bot_pair,r.selected,b.enabled,
      (SELECT COUNT(*) FROM web_operators WHERE active=1 AND role='OWNER') owners,
      (SELECT COUNT(*) FROM products) products,
      (SELECT COUNT(*) FROM inventory_balances WHERE is_initialized=1) inventory,
      (SELECT COUNT(*) FROM message_campaigns WHERE status IN ('SCHEDULED','RUNNING')) campaigns
      FROM bot_route r JOIN bot_control b ON r.id=b.id WHERE r.id=1`);
    await pool.query('SELECT g.chat_id,p.slot,l.id FROM guest_sessions g,campaign_photos p,support_lookups l LIMIT 0');
    stage='bot pair / owner / control';
    if(!row||!row.owners||row.bot_pair&&row.bot_pair!==bots.join('/'))throw Error();
    const {bot_pair,...stats}=row;
    console.log(stats);
    if(row.selected!==e.BOT_SOURCE)console.warn('Use System > Sources to select the office server before enabling bots.');
    if(process.argv.includes('--offline')&&row.enabled)throw Error();
    if(process.argv.includes('--live')){
      stage='live HTTPS';
      await new Promise((ok,fail)=>{
        const req=get(origin,r=>{r.resume();r.statusCode===200?ok():fail(Error())});
        req.on('error',fail);req.setTimeout(8000,()=>req.destroy(Error()));
      });
      stage='source heartbeat';
      const [[s]]=await pool.execute('SELECT status,bot_pair FROM bot_sources WHERE name=? AND seen>UTC_TIMESTAMP(3)-INTERVAL 12 SECOND',[e.BOT_SOURCE]);
      if(!s||s.bot_pair!==bots.join('/'))throw Error();
      console.log('HTTPS 200. Office source:',s.status);
    }
  }finally{await pool.end()}
  console.log('Office check OK');
}
check().catch(()=>{console.error('Check failed:',stage);process.exitCode=1});
