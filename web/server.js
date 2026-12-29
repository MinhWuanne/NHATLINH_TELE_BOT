import {readIdentity,monitorIdentity} from './identity.js';
import {networkInterfaces} from 'node:os';
import {officePolicy,officeEndpoint} from './office.js';
import {backups} from './backup.js';
import {metrics,checkVersion} from './operations.js';
import {ensureIntroSettings,cleanContacts,readContacts,saveContacts} from '../src/services/intro-settings.js';
import {ensureGuestInbox,pendingGuests,guestId} from '../src/services/guest-inbox.js';
import {languageOf} from '../src/services/client-language.js';
import {prepareReply,readChatPhoto} from '../src/services/support-photo.js';
import {parseAlbum} from '../src/services/campaign-photo.js';
import {Telegram} from 'telegraf';
import {inbox,reply,deleteMember,release,pruneSupport,HISTORY_DAYS,countMissed} from '../src/services/support.js';
import {access,deny,log,ensureInvites,permitted} from './access.js';
import {change,coordinator,probeTelegram,report} from './routing.js';
import {createServer as httpsServer} from 'node:https';
import {supervisor} from './supervisor.js';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {parse,preview,workbook} from './bridge.js';
import {buildCampaignOccurrences} from '../src/services/campaign-schedule.js';

const demo=process.argv.includes('--demo');
const db=demo?null:await import('./store.js');
const admin=demo?null:await import('../src/services/admin.service.js');
const campaigns=demo?null:await import('../src/services/message-campaign.service.js');
const groups=demo?null:await import('../src/services/telegram-group.service.js');
const bots=supervisor({demo});
const demoSamples=new Map();
const demoPhotos=new Map();
const sample=[
 ['MCB-32','Aptomat 2P 32A',26],['CV-25','Dây điện CV 2.5 mm²',0],
 ['LED-18','Đèn LED tuýp 18W',145],['CB-63','Cầu dao tự động 63A',null],
 ['KM-12','Khởi động từ 12A',12],['AC-10','Ổ cắm âm tường 10A',40],
 ['R-24','Rơ le trung gian 24V',17],['LED-09','Đèn LED âm trần 9W',0],
 ['WS-25-DAT','Phần mềm Win Svr Dat 2025 64Bit Eng 1pk',8],['WS-22-STD','Microsoft Windows Server 2022 Standard',0]
].map(([sku,name,stock],i)=>({id:i+1,name,sku,stock,active:1,reserved:0,source:'SHEET',stamp:0}));
let contact={contact_name:'Nhật Linh',phone:'0900 000 000'},drafts=[];
const products=options=>demo?sample:db.products(options);
const key=randomBytes(32).toString('hex');
let demoMembers=Array.from({length:23},(_,i)=>({id:i+1,username:'khach_mau_'+(i+1),is_active:i%4===3?0:1}));
const demoChats=new Map([[1,[{id:1,body:'Mình cần kiểm tra tồn kho mẫu MCB-32.',delivery:'RECEIVED',created_at:new Date()}]],[2,[]]]);
const demoGuest={id:-90001,telegram_id:90001,username:'Khách thử nghiệm',handle:'khach_demo',pending:true,guest:true,available:true,started_at:new Date(),lang:'vi'};
demoChats.set(demoGuest.id,[]);
const demoLive=new Map(),demoChatPhotos=new Map();
const members=demo?null:await import('../src/services/member-auth.service.js');
const pool=demo?null:(await import('../src/db/pool.js')).pool;
const config=demo?null:(await import('../src/config/env.js')).env;
const mode=demo?'BOTH':process.env.WEB_ACCESS||'BOTH';
const auth=demo?null:access(pool,mode);
const address=demo?'127.0.0.1':process.env.WEB_BIND||'127.0.0.1';
const tls=address!=='127.0.0.1';
const port=Number(process.env.WEB_PORT||4178);
const {host,origin}=officeEndpoint(address,port,demo?'':process.env.WEB_HOSTNAME);
if(!demo&&mode==='NETWORK'&&!tls)throw Error('Truy cập qua localhost cần ghép trình duyệt.');
if(tls&&(!process.env.WEB_CERT||!process.env.WEB_KEY||!process.env.WEB_NETWORKS||address==='0.0.0.0'))
  throw Error('Cần IP cụ thể, chứng chỉ TLS và WEB_NETWORKS.');
const net=demo?'127.0.0.1/32':process.env.WEB_NETWORKS||'127.0.0.1/32';
const allowed=officePolicy(address,net,mode,networkInterfaces());
const backup=backups(config?.db,pool);
const runner=demo?null:coordinator(pool,bots,process.env.BOT_SOURCE||'personal',
  ()=>probeTelegram([config.clientBotToken,config.adminBotToken]));
let demoTarget='personal',version=1;
const demoReport=()=>({...bots.state(),generation:version,selected:demoTarget,
  active:bots.state().desired?demoTarget:null,sources:['personal','cloud'].map(name=>({
    name,ready:true,status:bots.state().desired&&name===demoTarget?'RUNNING':'STOPPED',seen:new Date().toISOString()
  }))});
let demoQuote={};
const files={'/system-ui.js':'system-ui.js','/translate.js':'translate.js','/intro.js':'intro.js','/product-label.js':'../src/client/product-label.js','/':'index.html','/app.js':'app.js','/search.js':'../src/shared/search.js','/style.css':'style.css'};
async function supportTelegram(){
  const status=await report(pool);
  if(!status.desired||status.status!=='RUNNING')throw Error('Cần bật bot và đợi kết nối trước khi trả lời.');
  const telegram=new Telegram(config.clientBotToken);
  const identity=await telegram.getMe().catch(()=>null);
  const [[route]]=await pool.query('SELECT bot_pair FROM bot_route WHERE id=1');
  if(!identity||route.bot_pair.split('/')[0]!==String(identity.id))throw Error('Chưa xác minh được bot khách hàng.');
  return telegram;
}
async function api(path,d,user){
  if(path==='/operations')return metrics({demo,pool,backup,origin,net,bots,owner:user.role==='OWNER'});
  if(path==='/check-version'&&!demo)return checkVersion();
  if(path==='/backup'){
    if(demo)throw Error('Bản thử không sao lưu dữ liệu.');
    if(Object.hasOwn(d,'daily')){
      await backup.setDaily(d.daily,user.id);
      return backup.status(true);
    }
    return backup.run(user.id);
  }
  if(path==='/restart'){
    if(demo)throw Error('Bản thử không khởi động bot.');
    const current=await report(pool);
    if(!current.desired||current.active!==(process.env.BOT_SOURCE||'personal')||!bots.state().desired)
      throw Error('Chỉ khởi động lại bot đang hoạt động trên máy này.');
    await log(pool,user.id,'bot.restart',current.active);
    bots.stop();
    return {};
  }
  if(path==='/photo'){
    if(!Number.isSafeInteger(d.id)||d.id<1)throw Error('Mã thông báo không hợp lệ.');
    const slot=d.slot??1;
    if(!Number.isInteger(slot)||slot<1||slot>10)throw Error('Thứ tự ảnh không hợp lệ.');
    const bytes=demo?demoPhotos.get(d.id)?.[slot-1]:await campaigns.campaignPhoto(d.id,slot);
    if(!bytes)throw Error('Không tìm thấy ảnh của thông báo.');
    return {photo:bytes.toString('base64')};
  }
  if(path==='/status'){
    const status=demo?demoReport():await report(pool);
    if(permitted(user.role,'/inbox'))status.missed=demo?Number(!demoLive.has(2)&&!demoChats.get(2).length):await countMissed(pool);
    if(permitted(user.role,'/inbox'))status.pending=demo?Number(demoGuest.pending):await pendingGuests(pool);
    return status;
  }
  if(path==='/control'||path==='/switch'){
    if(!demo)return change(pool,user.id,d,path==='/switch');
    if(path==='/switch')demoTarget=d.name;
    else if(d.enabled)bots.start();else bots.stop();
    version++;
    return demoReport();
  }
  if(path==='/members'){
    const q=String(d.q||'').trim().slice(0,100).toLowerCase();
    const active=['0','1'].includes(d.active)?Number(d.active):null;
    const page=Math.max(1,Math.min(Number.isSafeInteger(d.page)?d.page:1,1000000));
    if(demo){
      const found=demoMembers.filter(m=>(active===null||m.is_active===active)&&m.username.includes(q));
      return {rows:found.slice((page-1)*10,page*10),total:found.length,page};
    }
    const where=" FROM member_accounts WHERE (? IS NULL OR is_active=?) AND (INSTR(LOWER(username),?) OR INSTR(COALESCE(telegram_user_id,''),?) OR INSTR(LOWER(COALESCE(allowed_telegram_username,'')),?))";
    const args=[active,active,q,q,q];
    const [[{total}]]=await pool.execute('SELECT COUNT(*) total'+where,args);
    const current=Math.min(page,Math.ceil(total/10)||1);
    const [rows]=await pool.execute('SELECT id,username,telegram_user_id,is_active'+where+' ORDER BY id DESC LIMIT 10 OFFSET '+((current-1)*10),args);
    return {rows,total,page:current};
  }
  if(path==='/delete-member'){
    if(!demo)return deleteMember(pool,user.id,d);
    demoMembers=demoMembers.filter(m=>m.id!==d.id||m.username!==d.username);
    return {};
  }
  if(path==='/approve-guest'){
    if(demo){
      if(d.id!==demoGuest.id||!demoGuest.pending)throw Error('Yêu cầu không còn chờ duyệt.');
      demoGuest.pending=false;demoGuest.member_name='member_demo';demoLive.delete(d.id);
      return {username:demoGuest.member_name,delivered:true};
    }
    const telegram=await supportTelegram();
    const {approveGuest}=await import('../src/services/guest-approval.js');
    return approveGuest(telegram,user.id,d);
  }
  if(path==='/inbox'){
    if(!demo)return inbox(pool,d.id,d.cursor);
    const threads=demoMembers.filter(m=>demoChats.has(m.id)).map(m=>({
      ...m,lang:m.id===2?'en':'vi',keyword:m.id===2?'winsvr 2016':null,result_count:m.id===2?0:null,
      missed:m.id===2&&!demoLive.has(m.id)&&!demoChats.get(m.id).length,preview:demoChats.get(m.id).at(-1)?.body,
      signed_in:m.is_active,recent:true,available:!!m.is_active,seconds_ago:m.id*45,
      activity:m.id===1?'SUPPORT':'PRODUCT',product:sample[m.id-1].name,sku:sample[m.id-1].sku,
      agent:demoLive.has(m.id)?user.id:null,live_id:demoLive.get(m.id)??null,
      delivery:demoChats.get(m.id).at(-1)?.delivery
    }));
    threads.push({...demoGuest,agent:demoLive.has(demoGuest.id)?user.id:null,live_id:demoLive.get(demoGuest.id)??null,seconds_ago:0});
    const selected=threads.find(t=>t.id===d.id)||threads[0];
    const lookups=selected?.id===2?[
      {query_text:'Hi',result_count:null,created_at:new Date(Date.now()-90000),products:[]},
      {query_text:'winsvr 2016',result_count:0,created_at:new Date(Date.now()-60000),products:[]}
    ]:[];
    return {threads,selected,lookups,messages:demoChats.get(selected?.id)||[],days:HISTORY_DAYS};
  }
  if(path==='/release'){
    if(demo){demoLive.delete(d.id);return {notified:true}}
    const chat=await release(pool,user.id,d);
    try{
      const telegram=await supportTelegram();
      const lang=await languageOf(pool,chat);
      if(guestId(d.id))await telegram.sendMessage(chat,lang==='en'?'Chat ended. Use /start to view your access status.':'Đã kết thúc trò chuyện. Gửi /start để xem trạng thái tài khoản.');
      else await telegram.sendMessage(chat,lang==='en'?'Live chat ended. Enter a product name or P/N to search. Use /support to contact us again.':'Đã kết thúc hỗ trợ trực tiếp. Gõ tên hoặc mã hàng để tra cứu. Gửi /support nếu bạn cần nhắn thêm.');
      return {notified:true};
    }catch{return {notified:false}}
  }
  if(path==='/reply'){
    if(demo){
      const messages=demoChats.get(d.id);
      const {text,bytes}=prepareReply(d);
      const messageId=messages.length+1;
      if(bytes){
        demoChatPhotos.set(d.id+'/'+messageId,bytes);
        if(demoChatPhotos.size>20)demoChatPhotos.delete(demoChatPhotos.keys().next().value);
      }
      messages.push({id:messageId,body:text,has_photo:!!bytes,operator_id:user.id,delivery:'SENT',created_at:new Date()});
      if(!demoLive.has(d.id))demoLive.set(d.id,messages.length);
      return {};
    }
    const telegram=await supportTelegram();
    return reply(pool,telegram.sendMessage.bind(telegram),user.id,d,telegram.sendPhoto.bind(telegram));
  }
  if(path==='/member'){
    if(typeof d.active!=='boolean')deny();
    if(demo)demoMembers.find(m=>m.username===d.username).is_active=Number(d.active);
    else await members.setMemberAccountActive(d.username,d.active,user.id);
    return {};
  }
  if(path==='/samples'||path==='/save-samples'){
    const id=d.id;
    if(!Number.isSafeInteger(id)||id<1)throw Error('Mã sản phẩm không hợp lệ.');
    if(path==='/samples'){
      if(demo)return {photos:demoSamples.get(id)||[]};
      const [rows]=await pool.execute('SELECT jpeg FROM product_samples WHERE product_id=? ORDER BY slot',[id]);
      return {photos:rows.map(row=>row.jpeg.toString('base64'))};
    }
    if(!Array.isArray(d.photos))throw Error('Thiếu danh sách ảnh.');
    const photos=parseAlbum({photos:d.photos,message:'Ảnh mẫu'});
    if(demo){
      if(!sample.some(p=>p.id===id))throw Error('Không tìm thấy sản phẩm.');
      demoSamples.set(id,d.photos);
      return {};
    }
    const conn=await pool.getConnection();
    try{
      await conn.beginTransaction();
      const [[item]]=await conn.execute('SELECT id FROM products WHERE id=? FOR UPDATE',[id]);
      if(!item)throw Error('Không tìm thấy sản phẩm.');
      await conn.execute('DELETE FROM product_samples WHERE product_id=?',[id]);
      for(const [i,bytes] of photos.entries())
        await conn.execute('INSERT INTO product_samples(product_id,slot,jpeg) VALUES(?,?,?)',[id,i+1,bytes]);
      await conn.commit();
      return {};
    }catch(e){await conn.rollback();throw e}
    finally{conn.release()}
  }
  if(path==='/audience'&&!demo){
    return campaigns.getCampaignActivationPreview(d.id,{groupIds:d.group?[Number(d.group)]:[],includeConsentedPrivate:d.private===true});
  }
  if(path==='/edit'){
    if(!d.name?.trim()||d.name.length>500)throw Error('Tên sản phẩm không hợp lệ.');
    if(demo)sample.find(p=>p.id===d.id).name=d.name.trim();
    else await admin.productEdit(d.id,'name',d.name,user.id);
    return {};
  }
  if(path==='/quote-contacts'){
    const contacts=cleanContacts(d.contacts);
    if(demo)demoQuote=contacts;
    else await saveContacts(pool,user.id,contacts);
    return contacts;
  }
  if(path==='/data') return {user,demo,quoteContacts:demo?demoQuote:await readContacts(pool,user.id),warehouse:db?.warehouse||'MAIN',products:await products({search:true}),
    contact:demo?contact:await admin.contactGet(), campaigns:demo?drafts:await campaigns.listCampaigns(100),
    groups:demo?[{id:1,title:'Nhóm thử nghiệm'}]:(await groups.listTelegramGroups()).filter(g=>g.announcements_enabled)};
  if(path==='/select'){
    const rows=await parse(d,true);
    const visible=(await products()).filter(p=>p.active);
    const {ids}=preview(visible,rows.map(({product_id,sku,name})=>({product_id,sku,name})));
    return {ids};
  }
  if(path==='/preview'||path==='/apply'){
    const rows=await parse(d);
    if(path==='/preview')return preview(await products(),rows);
    if(!demo)return db.apply(rows,d.token,'SHEET',null,user.id);
    const plan=preview(sample,rows);
    if(plan.token!==d.token)throw Error('Hãy xem trước lại.');
    for(const x of plan.changes)Object.assign(sample.find(p=>p.id===x.id),x,{stamp:Date.now()});
    return {count:plan.changes.length};
  }
  if(path==='/contact'){
    if(!d.contact_name?.trim()||!d.phone?.trim())throw Error('Cần tên và điện thoại.');
    if(demo)contact=d;
    else await admin.contactSet(d.contact_name,d.phone,d.email,d.note,user.id);
  }else if(path==='/visible'){
    if(typeof d.active!=='boolean')throw Error('Thiếu trạng thái');
    if(demo)sample.find(p=>p.id===d.id).active=Number(d.active);
    else await admin.productVisibility(d.id,d.active,user.id);
  }else if(path==='/draft'){
    const date=d.when.slice(0,10),time=d.when.slice(11,16)+':00';
    const photos=parseAlbum(d);
    const quoteContacts=d.quoteContacts===undefined?undefined:cleanContacts(d.quoteContacts);
    const messageEn=d.messageEn;
    if(messageEn!==undefined && (typeof messageEn!=='string'||!messageEn.trim()||Array.from(messageEn).length>(photos.length?1024:4096)))
      throw Error('Kiểm tra độ dài bản tiếng Anh.');
    const input={photos,messageEn,quoteContacts,name:d.name,messageText:d.message,scheduleType:'FIXED_DATES',startDate:date,endDate:date,sendTime:time,fixedDates:[date]};
    const [occ]=buildCampaignOccurrences({start_date:date,end_date:date,send_time:time,schedule_type:'FIXED_DATES'},[date]);
    if(occ.scheduledAt<=new Date()||!d.name?.trim()||!d.message?.trim()||Array.from(d.message).length>4096)throw Error('Kiểm tra lại nội dung và chọn giờ trong tương lai.');
    if(demo&&quoteContacts)demoQuote=quoteContacts;
    if(demo&&photos.length)demoPhotos.set(drafts.length+1,photos);
    if(demo)drafts.unshift({id:drafts.length+1,has_photo:!!photos.length,photo_count:photos.length,name:d.name,status:'DRAFT',start_date:date,send_time:time,message_text:d.message,message_en:messageEn});
    else await campaigns.createCampaignDraft(input,user.id);
  }else if(path==='/activate'){
    if(!d.private&&!d.group)throw Error('Chọn người nhận.');
    const item=(demo?drafts:await campaigns.listCampaigns(100)).find(c=>c.id===d.id);
    if(!item||item.status!=='DRAFT'||Date.parse(item.start_date+'T'+item.send_time+'+07:00')<=Date.now())throw Error('Lịch đã qua hoặc không còn là bản nháp.');
    if(demo)item.status='SCHEDULED';
    else return campaigns.activateCampaign(item.id,{expectedCount:d.expectedCount,groupIds:d.group?[Number(d.group)]:[],includeConsentedPrivate:d.private===true},user.id);
  }else if(path==='/cancel'){
    if(demo)drafts.find(c=>c.id===d.id).status='CANCELLED';
    else await campaigns.updateCampaignStatus(d.id,'CANCELLED',user.id);
  }else throw Error('Thao tác không hợp lệ.');
  return {};
}
async function handle(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader('Referrer-Policy','no-referrer');
  try{
    if(req.headers.host!==host||!allowed(req.socket.remoteAddress))deny();
    if(req.method==='GET'&&Object.hasOwn(files,req.url)){
      res.setHeader('Content-Type',({'/system-ui.js':'text/javascript','/translate.js':'text/javascript','/intro.js':'text/javascript','/product-label.js':'text/javascript','/':'text/html','/app.js':'text/javascript','/search.js':'text/javascript','/style.css':'text/css'})[req.url]+'; charset=utf-8');
      return res.end(await readFile(new URL(files[req.url],import.meta.url)));
    }
    if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-nl']!=='admin')deny();
    if(demo&&req.headers.authorization!=='Bearer '+key)deny(401);
    const login=!demo&&req.url==='/login';
    const user=demo?{id:1,role:'OWNER'}:login?null:await auth.authenticate(req);
    if(!login&&!permitted(user.role,req.url))deny();
    if(req.url==='/export'){
      res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      return res.end(await workbook(await products()));
    }
    const chunks=[];let size=0;
    for await(const chunk of req){
      size+=chunk.length;if(size>(login?4096:8e6))throw Error('Tệp quá lớn.');
      chunks.push(chunk);
    }
    const d=JSON.parse(Buffer.concat(chunks).toString());
    if(req.url==='/chat-photo'){
      const bytes=demo?demoChatPhotos.get(d.id+'/'+d.messageId):
        await readChatPhoto(pool,new Telegram(config.clientBotToken),d,HISTORY_DAYS);
      if(!bytes)throw Error('Ảnh không còn trong phiên thử.');
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Content-Type','image/jpeg');
      return res.end(bytes);
    }
    let result;
    if(login)result=await auth.login(req,res,d);
    else{
      if(!demo)result=await auth.manage(req,res,user,d);
      if(result===undefined){
        result=await api(req.url,d,user);
        if(!demo&&['/visible','/save-samples','/edit','/member','/draft','/activate','/cancel','/contact','/apply'].includes(req.url)){
          await log(pool,user.id,req.url,d.id||d.username||result?.ref||'').catch(()=>console.error('Web audit unavailable'));
        }
      }
    }
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(result));
  }catch(e){
    res.writeHead(e.status||400);
    res.end(e.code?'Lỗi máy chủ. Kiểm tra kết nối và migration đến 015.':e.message);
  }
}
const identity=tls?readIdentity(process.env):null;
const server=tls?httpsServer(identity,handle):createServer(handle);
if(tls)setInterval(monitorIdentity(server,identity,()=>readIdentity(process.env),
  ()=>console.warn('Chưa nạp được chứng chỉ mới, giữ chứng chỉ trước.')),60000).unref();
let stop;
if(!demo){
  await report(pool);
  await pool.query('SELECT live_id FROM support_sessions LIMIT 0');
  await pool.query('SELECT telegram_file_id FROM support_photos LIMIT 0');
  await pool.query('SELECT slot FROM campaign_photos LIMIT 0');
  await pool.query('SELECT l.id FROM support_lookups l JOIN client_languages p ON p.telegram_id=l.chat_id LIMIT 0');
  await pool.query(`CREATE TABLE IF NOT EXISTS product_samples(
    product_id BIGINT UNSIGNED NOT NULL,slot TINYINT UNSIGNED NOT NULL,
    jpeg MEDIUMBLOB NOT NULL,PRIMARY KEY(product_id,slot)
  ) ENGINE=InnoDB`);
  const {ensureAnnouncementPreferences}=await import('../src/services/telegram-contact.service.js');
  await ensureAnnouncementPreferences(pool);
  await ensureIntroSettings(pool);
  await ensureInvites(pool);
  await backup.init();
  await ensureGuestInbox(pool);
  const clean=()=>pruneSupport(pool).catch(e=>console.warn('Chưa dọn được dữ liệu hỗ trợ',e.code));
  await clean();
  setInterval(clean,3600000).unref();
}
if(!demo&&process.env.BOT_ONLY==='1'){
  stop=runner.start();
  console.log('Bot node only. Web server disabled.');
}else server.listen(port,address,()=>{
  stop=runner?.start();
  if(!demo)backup.start();
  console.log(demo?'Dữ liệu mẫu '+origin+'/#'+key:'Web Admin '+origin);
});
function close(){
  stop?.();
  if(server.listening)server.close();
  bots.stop();
  const wait=setInterval(()=>{
    if(bots.state().status==='STOPPED'&&!backup.status().busy){clearInterval(wait);process.exit(0)}
  },150);
}
process.once('SIGTERM',close);
process.once('SIGINT',close);
