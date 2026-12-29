import {randomUUID} from 'node:crypto';
import {log,transaction} from './access.js';

export function sourceName(value){
  if(typeof value!=='string'||!(/^[a-z][a-z0-9_-]{0,47}$/).test(value))throw Error('BOT_SOURCE không hợp lệ.');
  return value;
}

export async function probeTelegram(tokens){
  const ids=await Promise.all(tokens.map(async token=>{
    const r=await fetch('https://api.telegram.org/bot'+token+'/getMe',{
      signal:AbortSignal.timeout(4500),redirect:'error'
    });
    const body=await r.json();
    if(!r.ok||!body.ok||!body.result?.is_bot)throw Error('Telegram chưa sẵn sàng');
    return body.result.id;
  }));
  if(ids[0]===ids[1])throw Error('Cần hai bot khác nhau');
  return ids.join('/');
}

async function route(c,lock=false){
  const [[row]]=await c.query(`SELECT r.*,b.enabled,
    IFNULL(r.valid_until>UTC_TIMESTAMP(3),0) live
    FROM bot_route r JOIN bot_control b ON b.id=r.id WHERE r.id=1`+(lock?' FOR UPDATE':''));
  if(!row)throw Error('Thiếu migration điều phối bot.');
  return row;
}
export async function report(pool){
  const r=await route(pool);
  const [sources]=await pool.query(`SELECT name,status,DATE_FORMAT(seen,'%Y-%m-%dT%H:%i:%sZ') AS seen,
    (seen>=UTC_TIMESTAMP(3)-INTERVAL 12 SECOND AND bot_pair<>'' AND (bot_pair=? OR ?='')) AS ready
    FROM bot_sources ORDER BY name`,[r.bot_pair,r.bot_pair]);
  const target=sources.find(s=>s.name===r.selected);
  const active=r.live?r.holder_name:null;
  const status=active&&(!r.enabled||active!==r.selected)?'STOPPING':
    !r.enabled?'STOPPED':!target?.ready?'OFFLINE':!active?'WAITING':target.status;
  return {desired:!!r.enabled,selected:r.selected,active,status,sources,generation:r.generation};
}
export async function change(pool,actor,d,switching){
  await transaction(pool,async c=>{
    const r=await route(c,true);
    if(r.generation!==d.generation)throw Error('Cấu hình đã thay đổi. Hãy tải lại.');
    const name=switching?sourceName(d.name):r.selected;
    const enabled=switching?!!r.enabled:d.enabled;
    if(typeof enabled!=='boolean')throw Error('Trạng thái không hợp lệ.');
    if(enabled||switching){
      const [[target]]=await c.execute(`SELECT bot_pair FROM bot_sources WHERE name=?
        AND seen>=UTC_TIMESTAMP(3)-INTERVAL 12 SECOND AND bot_pair<>'' FOR UPDATE`,[name]);
      if(!target||(r.bot_pair&&target.bot_pair!==r.bot_pair))throw Error('Máy đích ngoại tuyến hoặc sai cặp bot.');
      if(!r.bot_pair)await c.execute('UPDATE bot_route SET bot_pair=? WHERE id=1',[target.bot_pair]);
    }
    await c.execute('UPDATE bot_route SET selected=?,generation=generation+1 WHERE id=1',[name]);
    await c.execute('UPDATE bot_control SET enabled=?,changed_by=? WHERE id=1',[enabled,actor]);
    await log(c,actor,switching?'switch.request':'control.request',r.selected+' → '+name+' '+(enabled?'ON':'OFF'));
  });
  return report(pool);
}

// Only the selected live instance can renew. Release after the child exits, never on stop request.
export function coordinator(pool,bots,name,probe){
  sourceName(name);
  const instance=randomUUID();
  let pair='',lastCheck=0,closing=false,busy=false,deadline=0,lease=null;
  async function tick(){
    if(busy||closing)return;
    busy=true;
    try{
      if(Date.now()-lastCheck>30000){
        pair=await probe().catch(()=>'');
        lastCheck=Date.now();
      }
      const started=performance.now();
      const run=await transaction(pool,async c=>{
        const r=await route(c,true);
        const [[other]]=await c.execute(`SELECT instance,status FROM bot_sources WHERE name=?
          AND seen>=UTC_TIMESTAMP(3)-INTERVAL 12 SECOND FOR UPDATE`,[name]);
        if(other&&other.instance!==instance)throw Object.assign(Error('Trùng BOT_SOURCE'),{code:'DUPLICATE_SOURCE_WAIT_12S'});
        const state=bots.state().status;
        await c.execute(`INSERT INTO bot_sources(name,instance,status,bot_pair,seen)
          VALUES(?,?,?,?,UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE instance=VALUES(instance),
          status=VALUES(status),bot_pair=VALUES(bot_pair),seen=VALUES(seen)`,[name,instance,state,pair]);
        if(other?.status!==state)await log(c,null,'source.status',name+' '+state);
        const mine=lease&&r.holder===lease;
        const wanted=!closing&&pair&&r.enabled&&r.selected===name&&(!r.bot_pair||r.bot_pair===pair);
        if(!wanted||state==='STOPPING'||(r.live&&!mine)||(!r.live&&state!=='STOPPED')){
          if(mine&&state==='STOPPED'){
            await c.query('UPDATE bot_route SET holder=NULL,holder_name=NULL,valid_until=NULL WHERE id=1');
            await log(c,null,'source.release',name);
          }
          return null;
        }
        const token=r.live?lease:randomUUID();
        await c.execute(`UPDATE bot_route SET holder=?,holder_name=?,bot_pair=?,
          valid_until=UTC_TIMESTAMP(3)+INTERVAL 45 SECOND WHERE id=1`,[token,name,pair]);
        if(!r.live)await log(c,null,'source.claim',name);
        return token;
      });
      if(!run||closing||performance.now()-started>=12000){bots.stop();return}
      lease=run;
      deadline=started+15000;
      bots.start(lease);
    }catch(e){
      bots.stop();
      console.error('Source unavailable',name,e.code||'check source name / database');
    }finally{busy=false}
  }
  function start(){
    const watch=setInterval(()=>{if(performance.now()>deadline&&bots.state().desired)bots.stop()},500);
    const interval=setInterval(tick,3000);
    tick();
    return ()=>{closing=true;clearInterval(interval);clearInterval(watch);bots.stop()};
  }
  return {tick,start};
}
export async function assertLease(pool,token){
  if(!token)throw Error('Hãy khởi động qua Web Admin.');
  const start=performance.now();
  const [[row]]=await pool.execute(`SELECT r.id FROM bot_route r JOIN bot_control b ON b.id=r.id
    WHERE r.id=1 AND b.enabled=1 AND r.holder=? AND r.selected=r.holder_name
    AND r.valid_until>UTC_TIMESTAMP(3)+INTERVAL 10 SECOND`,[token]);
  if(!row||performance.now()-start>4000)throw Error('Nguồn chạy đã hết quyền.');
}
