import {supervisor} from './supervisor.js';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {parse,preview,workbook} from './bridge.js';
import {buildCampaignOccurrences} from '../src/services/campaign-schedule.js';

const demo=process.argv.includes('--demo');
const db=demo?null:await import('./store.js');
const admin=demo?null:await import('../src/services/admin.service.js');
const campaigns=demo?null:await import('../src/services/message-campaign.service.js');
const groups=demo?null:await import('../src/services/telegram-group.service.js');
const bots=supervisor({demo});
const sample=[
 ['MCB-32','Aptomat 2P 32A',26],['CV-25','Dây điện CV 2.5 mm²',0],
 ['LED-18','Đèn LED tuýp 18W',145],['CB-63','Cầu dao tự động 63A',null],
 ['KM-12','Khởi động từ 12A',12],['AC-10','Ổ cắm âm tường 10A',40],
 ['R-24','Rơ le trung gian 24V',17],['LED-09','Đèn LED âm trần 9W',0]
].map(([sku,name,stock],i)=>({id:i+1,name,sku,stock,active:1,reserved:0,source:'SHEET',stamp:0}));
let contact={contact_name:'Nhật Linh',phone:'0900 000 000'},drafts=[];
const products=()=>demo?sample:db.products();
const key=randomBytes(32).toString('hex');
const host='127.0.0.1:4178';
const origin='http://'+host;
const files={'/':'index.html','/app.js':'app.js','/style.css':'style.css'};
async function api(path,d){
  if(path==='/status')return bots.state();
  if(path==='/control'){
    if(typeof d.enabled!=='boolean')throw Error('Trạng thái không hợp lệ.');
    if(!demo)await db.setEnabled(d.enabled);
    if(d.enabled)bots.start();else bots.stop();
    return bots.state();
  }
  if(path==='/data') return {demo,warehouse:db?.warehouse||'MAIN',products:await products(),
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
    if(!demo)return db.apply(rows,d.token);
    const plan=preview(sample,rows);
    if(plan.token!==d.token)throw Error('Hãy xem trước lại.');
    for(const x of plan.changes)Object.assign(sample.find(p=>p.id===x.id),x,{stamp:Date.now()});
    return {count:plan.changes.length};
  }
  if(path==='/contact'){
    if(!d.contact_name?.trim()||!d.phone?.trim())throw Error('Cần tên và điện thoại.');
    if(demo)contact=d;
    else await admin.contactSet(d.contact_name,d.phone,d.email,d.note,db.admin);
  }else if(path==='/visible'){
    if(typeof d.active!=='boolean')throw Error('Thiếu trạng thái');
    if(demo)sample.find(p=>p.id===d.id).active=Number(d.active);
    else await admin.productVisibility(d.id,d.active,db.admin);
  }else if(path==='/draft'){
    const date=d.when.slice(0,10),time=d.when.slice(11,16)+':00';
    const input={name:d.name,messageText:d.message,scheduleType:'FIXED_DATES',startDate:date,endDate:date,sendTime:time,fixedDates:[date]};
    const [occ]=buildCampaignOccurrences({start_date:date,end_date:date,send_time:time,schedule_type:'FIXED_DATES'},[date]);
    if(occ.scheduledAt<=new Date()||!d.name?.trim()||!d.message?.trim()||d.message.length>4096)throw Error('Kiểm tra lại nội dung và chọn giờ trong tương lai.');
    if(demo)drafts.unshift({id:drafts.length+1,name:d.name,status:'DRAFT',start_date:date,send_time:time,message_text:d.message});
    else await campaigns.createCampaignDraft(input,db.admin);
  }else if(path==='/activate'){
    if(!d.private&&!d.group)throw Error('Chọn người nhận.');
    const item=(demo?drafts:await campaigns.listCampaigns(100)).find(c=>c.id===d.id);
    if(!item||item.status!=='DRAFT'||Date.parse(item.start_date+'T'+item.send_time+'+07:00')<=Date.now())throw Error('Lịch đã qua hoặc không còn là bản nháp.');
    if(demo)item.status='SCHEDULED';
    else return campaigns.activateCampaign(item.id,{groupIds:d.group?[Number(d.group)]:[],includeConsentedPrivate:d.private===true},db.admin);
  }else if(path==='/cancel'){
    if(demo)drafts.find(c=>c.id===d.id).status='CANCELLED';
    else await campaigns.updateCampaignStatus(d.id,'CANCELLED',db.admin);
  }else throw Error('Thao tác không hợp lệ.');
  return {};
}
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader('Referrer-Policy','no-referrer');
  try{
    if(req.headers.host!==host)throw Error('Sai địa chỉ.');
    if(req.method==='GET'&&Object.hasOwn(files,req.url)){
      res.setHeader('Content-Type',({'/':'text/html','/app.js':'text/javascript','/style.css':'text/css'})[req.url]+'; charset=utf-8');
      return res.end(await readFile(new URL(files[req.url],import.meta.url)));
    }
    if(req.method!=='POST'||req.headers.origin!==origin||req.headers.authorization!=='Bearer '+key){
      res.writeHead(403);return res.end('Mở lại đường dẫn đầy đủ trong cửa sổ chạy Web Admin.');
    }
    if(req.url==='/export'){
      res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      return res.end(await workbook(await products()));
    }
    const chunks=[];let size=0;
    for await(const chunk of req){
      size+=chunk.length;if(size>8e6)throw Error('Tệp quá lớn.');
      chunks.push(chunk);
    }
    const result=await api(req.url,JSON.parse(Buffer.concat(chunks).toString()));
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(result));
  }catch(e){res.writeHead(400);res.end(e.code?'Kiểm tra kết nối, dữ liệu và migration 007. Mã '+e.code:e.message)}
});
server.listen(4178,'127.0.0.1',async()=>{
  if(!demo&&await db.enabled())bots.start();
  if(process.env.WEB_LINK_FILE&&!demo){
    await writeFile(process.env.WEB_LINK_FILE,origin+'/#'+key+'\n',{mode:0o600});
    console.log('Web Admin ready');
  }else console.log(demo?'Dữ liệu mẫu':'MySQL',origin+'/#'+key);
});
function close(){
  server.close();
  bots.stop();
  const wait=setInterval(()=>{
    if(bots.state().status==='STOPPED'){clearInterval(wait);process.exit(0)}
  },150);
}
process.once('SIGTERM',close);
process.once('SIGINT',close);
