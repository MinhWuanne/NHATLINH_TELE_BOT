import {checkGuestInbox} from './integration-guests.js';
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
  // Recreate the 011 table in this empty test DB to exercise the upgrade as well as fresh installs.
  await pool.query('DROP TABLE campaign_photos');
  await pool.query(await readFile('database/migrations/011_campaign_photos.sql','utf8'));
  await pool.query(`INSERT INTO message_campaigns(name,message_text,schedule_type,start_date,end_date,send_time,created_by_telegram_id)
    VALUES('Legacy','original','FIXED_DATES','2099-01-01','2099-01-01','12:00:00',1)`);
  await pool.query("INSERT INTO campaign_photos(campaign_id,jpeg,telegram_file_id) VALUES(1,'original','legacy-id')");
  const upgrade=await readFile('database/migrations/013_support_photos.sql','utf8');
  await pool.query(upgrade);
  await pool.query(upgrade);
  const [[previous]]=await pool.query('SELECT * FROM campaign_photos WHERE campaign_id=1');
  assert.equal(previous.slot,1);
  assert.equal(previous.jpeg.toString(),'original');
  assert.equal(previous.telegram_file_id,'legacy-id');
  await pool.query('DELETE FROM message_campaigns WHERE id=1');
  await pool.query(await readFile('database/migrations/012_live_support.sql','utf8'));
  await pool.query(await readFile('database/migrations/014_client_context.sql','utf8'));
  // Simulate upgrading with an existing unapproved /start, including no prior chat record.
  await pool.query('DROP TABLE guest_messages,guest_sessions');
  await pool.query("INSERT INTO member_access_requests(telegram_user_id,first_name) VALUES(9000000001,'Guest')");
  const {ensureGuestInbox}=await import('../src/services/guest-inbox.js');
  await ensureGuestInbox(pool);
  await ensureGuestInbox(pool);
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
  const legacy=(await request('/inbox',{id:-9000000001},m)).data;
  assert.equal(legacy.selected.username,'Guest');
  assert.ok(legacy.selected.pending);
  assert.equal((await request('/status',{},a)).data.pending,1);
  await pool.query('DELETE FROM guest_sessions WHERE chat_id=9000000001');
  await pool.query('DELETE FROM member_access_requests WHERE telegram_user_id=9000000001');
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
    assert.equal((await request('/audience',{id:list[0].id,private:true},a)).data.recipientCount,2);
    await request('/activate',{id:list[0].id,private:true,expectedCount:3},a,400);
    await request('/activate',{id:list[0].id,private:true,expectedCount:2},a);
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
    const album=Array.from({length:10},(_,i)=>jpeg.encode({width:32,height:32,data:Buffer.alloc(4096,i*20)}).data.toString('base64'));
    const batch={...draft,photo:undefined,photos:album};
    await request('/draft',{...batch,photos:album.concat(photo)},b,400);
    await request('/draft',{...batch,photos:[photo,'bad']},b,400);
    await request('/draft',batch,b);
    // Both drafts can be created in the same second. The higher ID must sort first.
    await pool.query('UPDATE message_campaigns SET created_at=CURRENT_TIMESTAMP');
    const [saved]=(await request('/data',{},m)).data.campaigns;
    assert.ok(saved.id>list[0].id);
    assert.equal(Number(saved.photo_count),10);
    assert.equal((await request('/photo',{id:saved.id,slot:10},m)).data.photo,album[9]);
    await request('/activate',{id:saved.id,private:true},a);
    await pool.execute('UPDATE message_campaign_schedules SET scheduled_at=UTC_TIMESTAMP() WHERE campaign_id=?',[saved.id]);
    const albums=[];
    const finish=startCampaignScheduler({telegram:{
      async sendMediaGroup(chat,media){
        albums.push(media);
        return media.map((_,i)=>({message_id:100*albums.length+i,photo:[{file_id:'slot-'+i}]}));
      }
    }});
    try{
      for(let i=0;i<100&&albums.length<2;i++)await new Promise(r=>setTimeout(r,50));
    }finally{await finish()}
    assert.equal(albums.length,2);
    assert.deepEqual(albums[0].map(p=>p.media.source.toString('base64')),album);
    assert.deepEqual(albums[1].map(p=>p.media),album.map((_,i)=>'slot-'+i));
    assert.equal(albums[1][0].caption,draft.message);
    assert.equal(albums[0].filter(p=>p.caption).length,1);
    const [refs]=await pool.execute('SELECT telegram_file_id FROM campaign_photos WHERE campaign_id=? ORDER BY slot',[saved.id]);
    assert.deepEqual(refs.map(p=>p.telegram_file_id),albums[1].map(p=>p.media));
    console.log('Ordered album of ten, caption and reuse for two recipients OK');
  }catch(e){await workerPool.end();throw e}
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
  const {reply,inbox,pruneSupport,release}=await import('../src/services/support.js');
  const {clientBot}=await import('../src/client/bot.js');
  const {Telegram}=await import('telegraf');
  const member=page.rows[0],id=member.id,chat=Number(member.telegram_user_id);
  await pool.execute('INSERT INTO member_account_sessions(account_id,telegram_user_id) VALUES(?,?)',[id,chat]);
  await pool.query("INSERT INTO categories(id,name) VALUES(900,'Demo')");
  await pool.query("INSERT INTO products(id,category_id,sku,name) VALUES(901,900,'TEST-901','Test Item')");
  const calls=[];
  clientBot.botInfo={id:444,is_bot:true,username:'test_bot',first_name:'Test'};
  clientBot.catch(e=>{throw e});
  const original=Telegram.prototype.callApi;
  Telegram.prototype.callApi=async function(method,args){
    calls.push({method,args});
    return {message_id:10000+calls.length};
  };
  const from={id:chat,first_name:'Test',is_bot:false};
  function updateBot(n,text,button,picture=false,source=from){
    const from=source;
    const message={message_id:n,from,chat:{id:from.id,type:'private'},date:1,text,
      entities:text.startsWith('/')?[{offset:0,length:text.length,type:'bot_command'}]:[]};
    if(picture){
      delete message.text;message.caption=text;
      message.photo=[{width:50,height:50,file_id:'tiny'},{width:800,height:600,file_id:'from-customer'}];
    }
    return clientBot.handleUpdate({update_id:n,...(button?{callback_query:{from,id:String(n),message,data:button}}:{message})});
  }
  try{
    await checkGuestInbox({pool,workerPool,request,updateBot,calls,reply,inbox,owner:a,manager:m,staff:b,photo});
    await updateBot(48,'/start');
    assert.ok(calls.at(-1).args.reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='client:lang:en'));
    await updateBot(101,'','client:lang:en');
    assert.match(calls.at(-1).args.text,/Product finder/);
    await updateBot(102,'/start');
    assert.match(calls.at(-1).args.text,/Hello/);
    await updateBot(103,'Hi');
    assert.match(calls.at(-1).args.text,/Hello/);
    await updateBot(104,'winsvr');
    assert.match(calls.at(-1).args.text,/No matches/);
    const missing=(await request('/inbox',{id},a)).data;
    assert.equal(missing.selected.lang,'en');
    assert.equal((await request('/status',{},a)).data.missed,1);
    assert.equal((await request('/status',{},b)).data.missed,undefined);
    assert.equal(missing.selected.missed,true);
    assert.equal(missing.selected.keyword,'winsvr');
    assert.equal(missing.lookups.at(-1).result_count,0);
    assert.equal(missing.lookups[0].query_text,'Hi');
    const fullName='Dell Enterprise SSD SAS 12Gb/s '.repeat(8)+' 3.84TB';
    await pool.execute('UPDATE products SET name=? WHERE id=901',[fullName]);
    await updateBot(105,'Dell');
    const results=calls.at(-1).args;
    assert.ok(results.text.includes(fullName));
    assert.equal(results.reply_markup.inline_keyboard[0][0].callback_data,'client:product:901:searchpage:0');
    assert.equal(results.reply_markup.inline_keyboard[0][0].text,'1');
    const match=(await request('/inbox',{id,cursor:missing.cursor},a)).data;
    assert.equal(match.selected.missed,false);
    assert.equal((await request('/status',{},m)).data.missed,0);
    assert.deepEqual(match.lookups.at(-1).products,[fullName]);
    await updateBot(106,'','client:cat:900:0');
    assert.ok(calls.at(-1).args.text.includes(fullName));
    await updateBot(107,'','client:favorite:add:901');
    await updateBot(108,'/favorites');
    assert.ok(calls.at(-1).args.text.includes(fullName));
    await updateBot(109,'/profile');
    assert.match(calls.at(-1).args.text,/Account/);
    await updateBot(110,'/help');
    assert.match(calls.at(-1).args.text,/Product finder guide/);
    assert.match(calls.at(-1).args.text,/P\/N/);
    const sourceTitle='Thanh RAM Example 32GB DDR5';
    await pool.execute('UPDATE products SET name=? WHERE id=901',[sourceTitle]);
    await updateBot(301,'TEST-901');
    assert.match(calls.at(-1).args.text,/Example 32GB DDR5 Memory\n +P\/N · TEST-901/);
    await updateBot(302,'','client:product:901');
    assert.match(calls.at(-1).args.text,/Example 32GB DDR5 Memory/);
    assert.match(calls.at(-1).args.text,/P\/N: TEST-901/);
    await updateBot(303,'/favorites');
    assert.match(calls.at(-1).args.text,/⭐ Saved/);
    assert.ok(calls.at(-1).args.text.includes('Example 32GB DDR5 Memory'));
    await updateBot(304,'/vi');
    await updateBot(305,'/favorites');
    assert.match(calls.at(-1).args.text,/⭐ Đã lưu/);
    assert.ok(calls.at(-1).args.text.includes(sourceTitle));
    await updateBot(306,'/en');
    await pool.execute('UPDATE products SET name=? WHERE id=901',[fullName]);
    for(let i=0;i<11;i++)await updateBot(111+i,'missingkeyword'+i);
    const limited=(await inbox(pool,id)).lookups;
    assert.equal(limited.length,10);
    assert.equal(limited[0].query_text,'missingkeyword1');
    await pool.query('UPDATE support_lookups SET created_at=CURRENT_TIMESTAMP-INTERVAL 25 HOUR');
    await pruneSupport(pool);
    assert.equal((await inbox(pool,id)).lookups.length,0);
    await updateBot(122,'/vi');
    assert.match(calls.at(-1).args.text,/Xin chào/);
    await updateBot(123,'','client:login');
    await updateBot(124,'sample-member');
    await updateBot(125,'private-pass');
    assert.equal((await inbox(pool,id)).lookups.length,0);
    await updateBot(126,'/start');
    assert.match(calls.at(-1).args.text,/Xin chào/);
    console.log('Language preference, complete product names, search context and expiry OK');
    await pool.query(`INSERT INTO products(id,category_id,sku,name,is_active) VALUES
      (902,900,'WS-25','Win Svr Dat 2025',1),
      (903,900,'WS-22','Microsoft Windows Server 2022 Standard',1),
      (904,900,'WS-19','Windows Server 2019',0)`);
    await updateBot(201,'/categories');
    const keys=()=>calls.at(-1).args.reply_markup.inline_keyboard.flat();
    assert.ok(keys().some(b=>b.callback_data==='nl:soft:m:0'));
    await updateBot(202,'','nl:soft:m:0');
    await updateBot(203,'',keys().find(b=>b.callback_data==='nl:soft:l:0').callback_data);
    assert.match(calls.at(-1).args.text,/Win Svr Dat 2025/);
    assert.doesNotMatch(calls.at(-1).args.text,/Windows Server 2019/);
    await updateBot(204,'',keys().find(b=>b.callback_data.startsWith('ni:902:')).callback_data);
    assert.ok(keys().some(b=>b.callback_data==='nl:soft:l:0'));
    for(const term of ['winsvr','win svr','windows server']){
      await updateBot(150+term.length,term);
      const response=calls.at(-1).args.text;
      assert.match(response,/Win Svr Dat 2025/);
      assert.match(response,/Microsoft Windows Server 2022/);
      assert.doesNotMatch(response,/Windows Server 2019/);
      const state=await inbox(pool,id);
      assert.equal(state.lookups.at(-1).query_text,term);
      assert.equal(state.lookups.at(-1).result_count,2);
    }
    await updateBot(170,'microsfot');
    assert.match(calls.at(-1).args.text,/≈ Gần đúng/);
    await updateBot(171,'winsvr 2024');
    assert.match(calls.at(-1).args.text,/Không tìm thấy sản phẩm/);
    await updateBot(172,'winsvr2025');
    assert.match(calls.at(-1).args.text,/Win Svr Dat 2025/);
    const {searchProductsAnyInCategory}=await import('../src/services/catalog.service.js');
    const {searchAdminProductsPage}=await import('../src/services/admin.service.js');
    const {findInventoryProducts}=await import('../src/services/inventory.service.js');
    const category=await searchProductsAnyInCategory(900,['win srv','windows server'],1,1);
    assert.equal(category.total,2);
    assert.equal(category.rows.length,1);
    const hidden=await searchAdminProductsPage({query:'winsvr',categoryId:900,visibility:'hidden'});
    assert.deepEqual(hidden.rows.map(p=>p.id),[904]);
    const page=await searchAdminProductsPage({query:'win svr',visibility:'active'},2,1);
    assert.equal(page.total,2);
    assert.equal(page.page,2);
    assert.equal(page.rows[0].id,category.rows[0].id);
    assert.equal((await findInventoryProducts('winsvr')).length,2);
    const samples={id:901,photos:[photo,jpeg.encode({width:32,height:32,data:Buffer.alloc(4096,64)}).data.toString("base64")]};
    await request('/samples',{id:901},'',401);
    await request('/save-samples',samples,a);
    await request('/save-samples',{id:901,photos:['bad']},a,400);
    assert.deepEqual((await request('/samples',{id:901},a)).data.photos,samples.photos);
    await request('/save-samples',{id:901,photos:[]},a);
    assert.deepEqual((await request('/samples',{id:901},a)).data.photos,[]);
    const webRows=(await request('/data',{},a)).data.products;
    const {buildProductSearch}=await import('../src/shared/search.js');
    assert.equal(buildProductSearch(webRows,{admin:true})('win-svr').length,3);
    console.log('Search aliases, typos, category, visibility, inventory, inbox and Web Admin OK');
    await updateBot(49,'','client:product:901');
    const active=(await request('/inbox',{id},m)).data;
    assert.equal(active.selected.sku,'TEST-901');
    assert.ok(active.selected.recent);
    assert.equal(active.messages.length,0);
    assert.equal((await request('/inbox',{id,cursor:active.cursor},m)).data.messages?.length??0,0);
    await request('/inbox',{},b,403);
    await request('/release',{id},b,403);
    await request('/reply',{id},b,403);
    await request('/reply',{id},m,400); // paused
    await updateBot(205,'/start');
    assert.equal(calls.at(-1).args.reply_markup.inline_keyboard.flat().length,6);
    assert.doesNotMatch(calls.at(-1).args.text,/24 giờ|24 hours/);
    await pool.execute('UPDATE support_sessions SET activity_at=CURRENT_TIMESTAMP-INTERVAL 17 MINUTE WHERE account_id=?',[id]);
    const opened=await inbox(pool,id);
    assert.equal(opened.selected.recent,false);
    assert.equal(opened.selected.activity,'HOME');
    assert.ok(opened.selected.available);
    const sent=[];
    const send=async(chat,body,options)=>{
      sent.push({chat,body,options});
      return {message_id:500+sent.length};
    };
    const start={id,last:null,liveId:null,body:'Chào bạn'};
    // A signed-in member remains reachable even once old browsing snapshots are pruned.
    await pool.execute('UPDATE support_sessions SET activity_at=CURRENT_TIMESTAMP-INTERVAL 25 HOUR WHERE account_id=?',[id]);
    await pruneSupport(pool);
    const quiet=(await request('/inbox',{id},m)).data;
    assert.equal(quiet.selected.seconds_ago,null);
    assert.equal(quiet.selected.available,true);
    assert.equal(quiet.messages.length,0);
    await assert.rejects(reply(pool,send,2,start),/không có quyền/);
    const attempts=await Promise.allSettled([1,3].map(actor=>reply(workerPool,send,actor,start)));
    assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
    const first=(await inbox(pool,id)).selected,agent=first.agent,other=agent===1?3:1;
    assert.ok([1,3].includes(agent));
    assert.equal(sent.length,1);
    assert.equal(sent[0].chat,String(chat));
    assert.equal(sent[0].body,start.body);
    assert.equal(sent[0].options,undefined);
    const liveId=first.live_id,button='client:endchat:'+liveId;
    await assert.rejects(release(pool,other,{id,liveId}));
    const before=calls.length;
    await updateBot(50,'Cần tư vấn');
    await updateBot(51,'Có sẵn không?');
    await updateBot(51,'Có sẵn không?');
    assert.equal(calls.length,before);
    const thread=await inbox(pool,id,active.cursor);
    assert.equal(thread.messages.length,3);
    assert.ok(!JSON.stringify(thread.lookups).includes('Cần tư vấn'));
    assert.equal(thread.messages.at(-1).body,'Có sẵn không?');
    assert.equal(thread.selected.agent,agent);
    const next={id,liveId,last:thread.messages.at(-1).id,body:'Còn hàng'};
    await assert.rejects(reply(pool,send,other,next));
    await assert.rejects(reply(pool,send,agent,{...next,last:first.latest}));
    await reply(pool,send,agent,next);
    assert.equal(sent.at(-1).body,next.body);
    const sendPicture=async(target,file,opts)=>{
      assert.equal(target,String(chat));
      assert.equal(file.source.toString('base64'),photo);
      assert.equal(opts.caption,'');
      return {message_id:700,photo:[{file_id:'from-admin',width:80,height:80}]};
    };
    await reply(pool,send,agent,{id,liveId,last:(await inbox(pool,id)).selected.latest,photo},sendPicture);
    await updateBot(70,'Ảnh khách',null,true);
    await updateBot(70,'Ảnh khách',null,true);
    const chatLog=(await request('/inbox',{id},m)).data;
    const imageMessages=chatLog.messages.filter(x=>x.has_photo);
    assert.equal(imageMessages.length,2);
    assert.equal(imageMessages[1].body,'Ảnh khách');
    assert.ok(!JSON.stringify(chatLog).includes('from-admin'));
    const [media]=await pool.query('SELECT telegram_file_id FROM support_photos ORDER BY message_id');
    assert.deepEqual(media.map(p=>p.telegram_file_id),['from-admin','from-customer']);
    const photoRequest={id,messageId:imageMessages[1].id};
    await request('/chat-photo',photoRequest,'',401);
    await request('/chat-photo',photoRequest,b,403);
    await request('/chat-photo',{...photoRequest,id:id+1},a,400);
    const {readChatPhoto}=await import('../src/services/support-photo.js');
    const oldFetch=globalThis.fetch;
    try{
      globalThis.fetch=async()=>new Response(Buffer.from(photo,'base64'));
      const transport={getFileLink:async key=>{
        assert.equal(key,'from-customer');
        return new URL('https://api.telegram.org/file/botfake/photos/test.jpg');
      }};
      assert.equal((await readChatPhoto(pool,transport,photoRequest,30)).toString('base64'),photo);
    }finally{globalThis.fetch=oldFetch}
    console.log('Chat photo in both directions, access checks, download and deduplication OK');
    await updateBot(52,'/endchat');
    assert.equal((await inbox(pool,id)).selected.agent,null);
    await updateBot(53,'/support');
    await updateBot(54,'Hỏi thêm');
    const queued=(await inbox(pool,id)).selected;
    assert.equal(queued.delivery,'RECEIVED');
    await reply(pool,send,1,{...start,last:queued.latest});
    await updateBot(55,'',button);
    const resumed=(await inbox(pool,id)).selected;
    assert.equal(resumed.agent,1);
    const released=await request('/release',{id,liveId:resumed.live_id},a);
    assert.equal(released.data.notified,false);
    assert.equal((await inbox(pool,id)).selected.agent,null);
    await updateBot(56,'/search');
    assert.match(calls.at(-1).args.text,/TÌM KIẾM/);
    await reply(pool,send,1,{...start,last:resumed.latest});
    await pool.execute('UPDATE support_sessions SET live_until=CURRENT_TIMESTAMP-INTERVAL 1 SECOND WHERE account_id=?',[id]);
    await updateBot(57,'Nội dung sau hết hạn');
    assert.match(calls.at(-1).args.text,/hết hạn/);
    const expired=await inbox(pool,id);
    assert.equal(expired.selected.agent,null);
    assert.ok(!JSON.stringify(expired).includes('Nội dung sau hết hạn'));
    await assert.rejects(reply(pool,async()=>{throw Error('timeout')},1,{...start,last:expired.selected.latest}));
    assert.equal((await inbox(pool,id)).selected.agent,null);
    await pool.query('INSERT INTO support_messages(account_id,chat_id,body) VALUES ?',[Array.from({length:110},(_,i)=>[id,chat,'tin '+i])]);
    await pool.execute("INSERT INTO support_messages(account_id,chat_id,body,created_at) VALUES(?,?,'old',CURRENT_TIMESTAMP-INTERVAL 120 DAY)",[id,chat]);
    await pruneSupport(pool);
    const [[counts]]=await pool.query('SELECT COUNT(*) AS total FROM support_messages');
    assert.equal(counts.total,100);
    assert.equal((await pool.query('SELECT message_id FROM support_photos'))[0].length,0);
    assert.equal((await inbox(pool,id)).messages.at(-1).body,'tin 109');
    await updateBot(71,'/support');
    await updateBot(72,'',null,true);
    const requested=(await inbox(pool,id)).messages.at(-1);
    assert.ok(requested.has_photo);
    assert.equal(requested.body,'');
    await updateBot(58,'/logout');
    await assert.rejects(reply(pool,send,1,{...start,last:(await inbox(pool,id)).selected.latest}));
    assert.equal((await pool.query('SELECT account_id FROM support_sessions'))[0].length,0);
    assert.equal((await pool.query('SELECT account_id FROM support_lookups'))[0].length,0);
    console.log('Product context, exclusive chat, bot routing, timeout, release, retention and logout OK');
  }finally{Telegram.prototype.callApi=original;await workerPool.end()}
  await request('/delete-member',member,m,403);
  await request('/delete-member',{...member,username:'wrong'},a,400);
  await request('/delete-member',member,a);
  assert.equal((await inbox(pool)).threads.length,0);
  assert.equal((await pool.query('SELECT * FROM support_photos'))[0].length,0);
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
