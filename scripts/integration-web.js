import jpeg from 'jpeg-js';
// Isolated integration test. Requires a disposable MySQL service on loopback.
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {account} from '../web/access.js';
import {coordinator,report,change,assertLease} from '../web/routing.js';
import {supervisor} from '../web/supervisor.js';

const database='nl_test_'+randomBytes(8).toString('hex');
const port=Number(process.env.TEST_MYSQL_PORT);
if(!port)throw Error('Set TEST_MYSQL_PORT to a disposable MySQL instance.');
const serverPublicKey=process.env.DB_PUBLIC_KEY_FILE?await readFile(process.env.DB_PUBLIC_KEY_FILE,'utf8'):undefined;
const pool=mysql.createPool({serverPublicKey,host:'127.0.0.1',port,user:'root',password:process.env.TEST_MYSQL_PASSWORD||'',multipleStatements:true,connectionLimit:1});
await pool.query('CREATE DATABASE '+database+' CHARACTER SET utf8mb4');
let child;
try{
  const schema=await readFile('database/schema.sql','utf8');
  await pool.query(schema.replaceAll('nhatlinh_tele_bot',database));
  await pool.query(await readFile('database/migrations/009_web_access_and_sources.sql','utf8'));
  await pool.query(await readFile('database/migrations/011_campaign_photos.sql','utf8'));
  const pc=supervisor({demo:true}),cloud=supervisor({demo:true});
  const probe=async()=>'123/456';
  const first=coordinator(pool,pc,'personal',probe);
  const second=coordinator(pool,cloud,'cloud',probe);
  await first.tick();await second.tick();
  const update=async d=>change(pool,1,{generation:(await report(pool)).generation,...d},!!d.name);
  await assert.rejects(update({name:'offline'}));
  const gen=(await report(pool)).generation;
  await update({enabled:true});
  await assert.rejects(change(pool,1,{enabled:false,generation:gen},false));
  await Promise.all([first.tick(),second.tick()]);
  assert.ok(pc.state().desired&&!cloud.state().desired);
  const [[lease]]=await pool.query('SELECT holder FROM bot_route');
  await assertLease(pool,lease.holder);
  await update({name:'cloud'});
  await assert.rejects(assertLease(pool,lease.holder));
  await second.tick();assert.ok(!cloud.state().desired);
  await first.tick();await first.tick();await second.tick();
  assert.ok(!pc.state().desired&&cloud.state().desired);
  await update({enabled:false});await second.tick();await second.tick();
  await update({name:'personal'});await first.tick();await second.tick();
  assert.ok(!pc.state().desired&&!cloud.state().desired);
  await update({enabled:true});await first.tick();
  await update({name:'cloud'});
  await pool.query('UPDATE bot_route SET valid_until=UTC_TIMESTAMP()-INTERVAL 1 SECOND');
  await second.tick();await first.tick();
  assert.ok(!pc.state().desired&&cloud.state().desired);
  await update({enabled:false});await second.tick();await second.tick();
  console.log('Switch, drain, pause, expired lease, stale owner OK');

  const owner=await account(pool,null,{id:1,role:'OWNER',action:'bootstrap'});
  const staff=await account(pool,1,{id:2,role:'STAFF',action:'create'});
  const manager=await account(pool,1,{id:3,role:'MANAGER',action:'create'});
  const env={...process.env,DB_HOST:'127.0.0.1',DB_PORT:String(port),DB_USER:'root',DB_NAME:database,
    DB_PASSWORD:process.env.TEST_MYSQL_PASSWORD||'',ADMIN_TELEGRAM_IDS:'1',WEB_ADMIN_ID:'1',
    ADMIN_PIN_SALT:'1'.repeat(32),ADMIN_PIN_HASH:'2'.repeat(128),CLIENT_BOT_TOKEN:'fake',ADMIN_BOT_TOKEN:'fake',
    BOT_ONLY:'0',WEB_ACCESS:'BOTH',WEB_NETWORKS:'127.0.0.1',WEB_BIND:'127.0.0.1',WEB_PORT:'17461',BOT_SOURCE:'integration'};
  const origin='http://127.0.0.1:'+env.WEB_PORT;
  async function start(){
    child=spawn(process.execPath,['--import','./fixtures/no-telegram.js','web/server.js'],{env,stdio:['ignore','pipe','inherit']});
    await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Server exited')})]);
  }
  async function request(path,d={},cookie='',expected=200){
    const res=await fetch(origin+path,{method:'POST',headers:{origin,cookie,'X-NL':'admin','X-Forwarded-For':'192.168.1.10'},body:JSON.stringify(d)});
    const body=await res.text();
    assert.equal(res.status,expected,path+' '+(res.ok?'':body));
    return {cookie:res.headers.getSetCookie().map(x=>x.split(';')[0]).join('; '),data:res.ok?JSON.parse(body):null};
  }
  await start();
  await request('/data',{},'',401);
  const firstStep=await request('/login',{id:owner.id,password:owner.password});
  assert.equal(firstStep.data.needsPair,true);
  assert.equal(firstStep.cookie,'');
  await request('/login',{id:owner.id,password:'invalid'},'',400);
  const a=(await request('/login',owner)).cookie;
  const b=(await request('/login',staff)).cookie;
  const m=(await request('/login',manager)).cookie;
  const photo=jpeg.encode({width:32,height:32,data:Buffer.alloc(4096,192)}).data.toString('base64');
  const draft={name:'Mẫu',message:'Hàng mới',when:'2099-01-01T12:00',photo};
  await request('/draft',{...draft,photo:'not-an-image'},b,400);
  await request('/draft',{...draft,message:'x'.repeat(1025)},b,400);
  await request('/draft',draft,b);
  const list=(await request('/data',{},m)).data.campaigns;
  assert.equal(list.length,1);
  assert.ok(list[0].has_photo);
  assert.ok(!JSON.stringify(list).includes(photo));
  await request('/photo',{id:list[0].id},'',401);
  assert.equal((await request('/photo',{id:list[0].id},m)).data.photo,photo);
  await request('/activate',{id:list[0].id,private:true},b,403);
  console.log('Campaign image storage and authorization OK');

  // Run the real scheduler against this disposable database with a fake Telegram transport.
  Object.assign(process.env,env);
  const {pool:workerPool}=await import('../src/db/pool.js');
  const {grantMarketingConsent}=await import('../src/services/telegram-contact.service.js');
  const {startCampaignScheduler}=await import('../src/jobs/message-scheduler.js');
  try{
    await grantMarketingConsent({id:301});
    await grantMarketingConsent({id:302});
    await request('/activate',{id:list[0].id,private:true},a);
    await pool.execute('UPDATE message_campaign_schedules SET scheduled_at=UTC_TIMESTAMP() WHERE campaign_id=?',[list[0].id]);
    const photos=[];
    const stop=startCampaignScheduler({telegram:{
      async sendPhoto(chat,media,options){
        photos.push({chat,media,options});
        return {message_id:photos.length,photo:[{file_id:'cached'}]};
      }
    }});
    try{
      for(let i=0;i<100&&photos.length<2;i++)await new Promise(r=>setTimeout(r,50));
    }finally{await stop()}
    assert.deepEqual(photos.map(p=>p.chat).sort(),['301','302']);
    assert.equal(photos[0].media.source.toString('base64'),photo);
    assert.equal(photos[1].media,'cached');
    assert.ok(photos.every(p=>p.options.caption===draft.message));
    const [[stored]]=await pool.query('SELECT telegram_file_id FROM campaign_photos');
    assert.equal(stored.telegram_file_id,'cached');
    const [[result]]=await pool.query("SELECT COUNT(*) AS total FROM message_delivery_logs WHERE status='SENT'");
    assert.equal(result.total,2);
    console.log('Scheduled photo upload and file_id reuse for two recipients OK');
  }finally{await workerPool.end()}
  await request('/login',staff,'',400);
  await request('/account',{id:1,action:'change',role:'STAFF',active:true},a,400);
  await request('/account',{id:4,action:'create',role:'OWNER'},m,403);
  await request('/account',{id:5,action:'create',role:'STAFF'},a);
  await request('/operators',{},m,403);
  const values=Array.from({length:111},(_,i)=>['demo'+i,'salt','hash',1000+i,1,i===0?0:1]);
  await pool.query('INSERT INTO member_accounts(username,password_salt,password_hash,telegram_user_id,created_by,is_active) VALUES ?',[values]);
  const page=(await request('/members',{page:2},m)).data;
  assert.equal(page.total,111);
  assert.equal(page.rows.length,10);
  assert.equal((await request('/members',{q:'demo0',active:'0'},a)).data.total,1);
  assert.equal((await request('/members',{q:'demo0',active:'1'},a)).data.total,0);
  const {receive,reply,inbox}=await import('../src/services/support.js');
  const member=page.rows[0];
  await receive(pool,member.id,member.telegram_user_id,51,'Hello');
  await receive(pool,member.id,member.telegram_user_id,51,'Hello');
  const thread=await inbox(pool,member.id);
  assert.equal(thread.messages.length,1);
  const sent=[];
  const message={id:member.id,last:thread.messages[0].id,body:'Chào bạn'};
  await reply(pool,async chat=>{sent.push(chat);return {message_id:52}},1,message);
  assert.deepEqual(sent,[String(member.telegram_user_id)]);
  await assert.rejects(reply(pool,async()=>{},1,message));
  await request('/inbox',{},b,403);
  await request('/delete-member',member,m,403);
  await request('/delete-member',{...member,username:'wrong'},a,400);
  await request('/delete-member',member,a);
  assert.equal((await inbox(pool)).threads.length,0);
  assert.equal((await request('/members',{},a)).data.total,110);
  console.log('Two-step login, filters, pagination, chat and confirmed delete OK');
  await request('/switch',{},m,403);
  await request('/control',{},b,403);
  await request('/apply',{},b,403);
  await request('/activate',{},b,403);
  await request('/data',{},b);
  await request('/data',{},b.split(';')[0],401);
  await request('/account',{id:2,action:'change',active:false,role:'STAFF'},a);
  await request('/data',{},b,401);
  const devices=(await request('/operators',{},a)).data.devices;
  await request('/device',{id:devices.find(x=>x.operator_id===3).id},a);
  await request('/status',{},m,401);
  await request('/logout',{},a);
  await request('/data',{},a,401);
  child.kill();await once(child,'exit');
  env.WEB_NETWORKS='192.168.1.0/24';
  await start();
  assert.equal((await fetch(origin)).status,403);
  await request('/login',owner,'',403);
  console.log('Login, device pairing, roles, revocation, network and forwarded header OK');
}finally{
  if(child&&child.exitCode===null&&!child.killed)child.kill();
  await pool.query('DROP DATABASE '+database);
  await pool.end();
}
