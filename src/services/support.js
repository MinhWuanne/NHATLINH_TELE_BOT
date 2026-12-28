import {languageOf} from './client-language.js';
import {choosePhoto,prepareReply,saveReference,photoIntro} from './support-photo.js';

// Keep one snapshot, never a transcript of bot activity. All live transitions
// serialize on the same member row, including when two web nodes are running.
export const LIVE_MINUTES=15;
export const HISTORY_DAYS=30;
const active='live_until>CURRENT_TIMESTAMP';
const clearLive='operator_id=NULL, live_id=NULL, live_until=NULL';

async function withMember(pool,id,fn){
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const [[member]]=await c.execute(`SELECT a.telegram_user_id AS chat
      FROM member_accounts a JOIN member_account_sessions s
        ON s.account_id=a.id AND s.telegram_user_id=a.telegram_user_id
      WHERE a.id=? AND a.is_active=1 AND s.revoked_at IS NULL FOR UPDATE`,[id]);
    if(!member)throw Error('Khách chưa đăng nhập hoặc tài khoản đã bị khóa.');
    const [[state]]=await c.execute(`SELECT *, ${active} AS live,
      activity_at>CURRENT_TIMESTAMP-INTERVAL ${LIVE_MINUTES} MINUTE AS recent
      FROM support_sessions WHERE account_id=? AND chat_id=? FOR UPDATE`,[id,member.chat]);
    const result=await fn(c,member.chat,state);
    await c.commit();
    return result;
  }catch(e){await c.rollback();throw e}finally{c.release()}
}

async function snapshot(c,id,chat,activity){
  await c.execute(`INSERT INTO support_sessions(account_id,chat_id,activity)
    VALUES(?,?,?)
    ON DUPLICATE KEY UPDATE activity=VALUES(activity),activity_at=CURRENT_TIMESTAMP,
      product_id=IF(chat_id=VALUES(chat_id),product_id,NULL),
      product_at=IF(chat_id=VALUES(chat_id),product_at,NULL),
      operator_id=IF(chat_id=VALUES(chat_id),operator_id,NULL),
      live_id=IF(chat_id=VALUES(chat_id),live_id,NULL),
      live_until=IF(chat_id=VALUES(chat_id),live_until,NULL),chat_id=VALUES(chat_id)`,
    [id,chat,activity]);
}

export async function productViewed(pool,id,chat,product){
  await pool.execute(`UPDATE support_sessions SET activity='PRODUCT',product_id=?,product_at=CURRENT_TIMESTAMP
    WHERE account_id=? AND chat_id=? AND live_id IS NULL`,[product,id,chat]);
}

// The caller has already checked private chat, login and password entry.
// A single transaction decides between support and normal catalogue routing.
export function routeCustomer(pool,id,chatId,{activity='BROWSE',messageId,text,photoId,request=false,exit=false,liveId}={}){
  return withMember(pool,id,async(c,chat,state)=>{
    if(String(chat)!==String(chatId))throw Error('Liên kết Telegram đã thay đổi.');
    if(liveId!==undefined&&state?.live_id!==liveId)return 'STALE';
    if(state?.live_id&&(exit||!state.live)){
      await c.execute(`UPDATE support_sessions SET ${clearLive} WHERE account_id=?`,[id]);
      if(!exit&&(text||photoId))return 'EXPIRED';
    }
    if(exit){
      await snapshot(c,id,chat,'HOME');
      return 'CLOSED';
    }
    if(state?.live||request){
      if(!text&&!photoId)return 'LIVE';
      await snapshot(c,id,chat,'SUPPORT');
      const [incoming]=await c.execute(`INSERT INTO support_messages(account_id,chat_id,telegram_message_id,body)
        VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE id=support_messages.id`,[id,chat,messageId,text||'']);
      if(photoId&&incoming.insertId)await saveReference(c,incoming.insertId,photoId);
      if(state?.live)await c.execute(`UPDATE support_sessions SET live_until=CURRENT_TIMESTAMP+INTERVAL ${LIVE_MINUTES} MINUTE WHERE account_id=?`,[id]);
      return state?.live?'RECEIVED':'REQUESTED';
    }
    await snapshot(c,id,chat,activity);
    return 'BOT';
  });
}

// Only call for authenticated catalogue lookups, after live chat and login handling.
export function lookupText(raw){
  const value=String(raw).trim();
  if(/(?:password|passcode|mật khẩu|mã xác (?:thực|minh)|\botp\b|\bpin\b|\btoken\b|^member_[a-f0-9]+$|^\d{4,8}$|^[\w-]{24,}$)/iu.test(value))return '[Đã ẩn nội dung có thể nhạy cảm]';
  const chars=Array.from(value);
  return chars.length>500?chars.slice(0,499).join('')+'…':value;
}

export async function recordLookup(pool,ctx,query,total,products){
  const id=ctx.state.memberAccount?.id,chat=ctx.from.id;
  if(!id||ctx.chat?.type!=='private'||!Number.isSafeInteger(ctx.update?.update_id))return;
  const ids=products.map(p=>p.id);
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const [[session]]=await c.execute('SELECT account_id FROM support_sessions WHERE account_id=? AND chat_id=? FOR UPDATE',[id,chat]);
    if(!session){await c.rollback();return}
    await c.execute(`INSERT INTO support_lookups(account_id,chat_id,update_id,query_text,result_count,shown_ids)
      VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=support_lookups.id`,
      [id,chat,ctx.update.update_id,query===null?null:lookupText(query),total,JSON.stringify(ids)]);
    const [[cutoff]]=await c.execute('SELECT id FROM support_lookups WHERE account_id=? ORDER BY id DESC LIMIT 1 OFFSET 9',[id]);
    if(cutoff)await c.execute('DELETE FROM support_lookups WHERE account_id=? AND id<?',[id,cutoff.id]);
    await c.commit();
  }catch(error){await c.rollback();throw error}finally{c.release()}
}

async function lookupHistory(pool,id){
  const [turns]=await pool.execute(`SELECT l.id,l.query_text,l.result_count,l.shown_ids,l.created_at
    FROM support_lookups l JOIN member_accounts a ON a.id=l.account_id AND a.telegram_user_id=l.chat_id
    JOIN member_account_sessions s ON s.account_id=l.account_id AND s.telegram_user_id=l.chat_id
    WHERE l.account_id=? AND s.revoked_at IS NULL AND a.is_active=1
      AND l.created_at>CURRENT_TIMESTAMP-INTERVAL 1 DAY ORDER BY l.id DESC LIMIT 10`,[id]);
  for(const row of turns)if(typeof row.shown_ids==='string')row.shown_ids=JSON.parse(row.shown_ids);
  const ids=[...new Set(turns.flatMap(row=>row.shown_ids))];
  const [names]=ids.length?await pool.query('SELECT id,name FROM products WHERE id IN (?)',[ids]):[[]];
  const byId=new Map(names.map(p=>[p.id,p.name]));
  return turns.reverse().map(({shown_ids,...row})=>({...row,products:shown_ids.map(i=>byId.get(i)||'#'+i)}));
}

// Share the same eligibility rule between the navigation badge and inbox.
const missedCondition=`a.is_active=1 AND s.account_id IS NOT NULL AND l.result_count=0
  AND l.created_at>CURRENT_TIMESTAMP-INTERVAL ${LIVE_MINUTES} MINUTE
  AND (t.live_until IS NULL OR t.live_until<=CURRENT_TIMESTAMP)
  AND NOT EXISTS(SELECT 1 FROM support_messages z WHERE z.account_id=a.id
    AND z.chat_id=a.telegram_user_id AND z.delivery='SENT' AND z.created_at>=l.created_at)`;

export async function countMissed(pool){
  const [[row]]=await pool.query(`SELECT COUNT(*) AS n FROM support_lookups l
    JOIN member_accounts a ON a.id=l.account_id AND a.telegram_user_id=l.chat_id
    JOIN support_sessions t ON t.account_id=l.account_id AND t.chat_id=l.chat_id
    JOIN member_account_sessions s ON s.account_id=a.id AND s.telegram_user_id=l.chat_id AND s.revoked_at IS NULL
    WHERE ${missedCondition} AND NOT EXISTS(SELECT 1 FROM support_lookups newer
      WHERE newer.account_id=l.account_id AND newer.chat_id=l.chat_id AND newer.id>l.id)`);
  return Number(row.n);
}

export async function inbox(pool,id,known){
  const [threads]=await pool.query(`SELECT a.id,a.username,a.is_active,
    (s.account_id IS NOT NULL AND a.is_active=1) AS signed_in,
    t.activity, TIMESTAMPDIFF(SECOND,t.activity_at,CURRENT_TIMESTAMP) AS seconds_ago,
    IF(t.live_until>CURRENT_TIMESTAMP AND s.account_id IS NOT NULL,t.operator_id,NULL) AS agent,
    IF(t.live_until>CURRENT_TIMESTAMP AND s.account_id IS NOT NULL,t.live_id,NULL) AS live_id,
    p.name AS product,p.sku,m.id AS latest,m.delivery AS delivery,
    COALESCE(pref.lang,'vi') AS lang,l.id AS lookup_id,l.query_text AS keyword,l.result_count,
    LEFT(m.body,85) AS preview,(${missedCondition}) AS needs_help,
    (SELECT MAX(r.id) FROM support_lookups r WHERE r.account_id=a.id AND r.chat_id=a.telegram_user_id
      AND r.created_at>CURRENT_TIMESTAMP-INTERVAL 1 DAY) AS context_id
    FROM member_accounts a
    LEFT JOIN member_account_sessions s ON s.account_id=a.id AND s.telegram_user_id=a.telegram_user_id AND s.revoked_at IS NULL
    LEFT JOIN support_sessions t ON t.account_id=a.id AND t.chat_id=a.telegram_user_id
    LEFT JOIN client_languages pref ON pref.telegram_id=a.telegram_user_id
    LEFT JOIN support_lookups l ON l.id=(SELECT x.id FROM support_lookups x
      WHERE x.account_id=a.id AND x.chat_id=a.telegram_user_id AND x.query_text IS NOT NULL AND s.account_id IS NOT NULL
        AND x.created_at>CURRENT_TIMESTAMP-INTERVAL 1 DAY ORDER BY x.id DESC LIMIT 1)
    LEFT JOIN products p ON p.id=t.product_id AND t.product_at>CURRENT_TIMESTAMP-INTERVAL 1 DAY
    LEFT JOIN support_messages m ON m.id=(SELECT x.id FROM support_messages x
      WHERE x.account_id=a.id AND x.chat_id=a.telegram_user_id
      AND x.created_at>=CURRENT_TIMESTAMP-INTERVAL ${HISTORY_DAYS} DAY ORDER BY x.id DESC LIMIT 1)
    WHERE (s.account_id IS NOT NULL AND t.activity_at>CURRENT_TIMESTAMP-INTERVAL 1 DAY)
      OR m.id IS NOT NULL
    ORDER BY agent IS NOT NULL DESC,IFNULL(m.delivery='RECEIVED',0) DESC,
      GREATEST(COALESCE(t.activity_at,'1970-01-01'),COALESCE(m.created_at,'1970-01-01')) DESC,a.id`);
  for(const t of threads){
    t.recent=!!(t.signed_in&&t.seconds_ago!==null&&t.seconds_ago<LIVE_MINUTES*60);
    t.missed=!!t.needs_help&&t.lookup_id===t.context_id;
    t.available=!!(t.signed_in&&(t.recent||t.latest));
  }
  threads.sort((a,b)=>Number(b.missed)-Number(a.missed));
  const selected=threads.find(x=>x.id===id)||(!id?threads[0]:undefined);
  if(!selected)return {threads,messages:[],days:HISTORY_DAYS};
  // Unchanged polls skip message bodies. Refresh periodically for retention and late delivery updates.
  const cursor=[selected.id,selected.latest,selected.delivery,selected.context_id,selected.signed_in,Math.floor(Date.now()/60000)].join('/');
  if(known===cursor)return {threads,selected,cursor,days:HISTORY_DAYS};
  const [messages]=await pool.execute(`SELECT m.id,m.body,m.delivery,m.operator_id,m.created_at,
    EXISTS(SELECT 1 FROM support_photos p WHERE p.message_id=m.id) AS has_photo
    FROM support_messages m JOIN member_accounts a ON a.id=m.account_id AND a.telegram_user_id=m.chat_id
    WHERE a.id=? AND m.created_at>=CURRENT_TIMESTAMP-INTERVAL ${HISTORY_DAYS} DAY ORDER BY m.id DESC LIMIT 100`,[selected.id]);
  return {threads,selected,cursor,lookups:await lookupHistory(pool,selected.id),messages:messages.reverse(),days:HISTORY_DAYS};
}

export async function reply(pool,send,actor,input,sendPhoto){
  const {id,last,liveId}=input;
  const {text,bytes}=prepareReply(input);
  const {chat,row,session,lang}=await withMember(pool,id,async(c,chat,state)=>{
    const [[operator]]=await c.execute("SELECT id FROM web_operators WHERE id=? AND active=1 AND role IN ('MANAGER','OWNER') LOCK IN SHARE MODE",[actor]);
    if(!operator)throw Error('Bạn không có quyền hỗ trợ.');
    if(state?.live&&state.operator_id!==actor)throw Error('Đã có người khác hỗ trợ khách này.');
    if((state?.live?state.live_id:null)!==liveId)throw Error('Phiên đã thay đổi. Hãy tải lại hộp thư.');
    const [[thread]]=await c.execute(`SELECT id FROM support_messages
      WHERE account_id=? AND chat_id=? AND created_at>=CURRENT_TIMESTAMP-INTERVAL ${HISTORY_DAYS} DAY
      ORDER BY id DESC LIMIT 1`,[id,chat]);
    if(!thread&&!state?.recent)throw Error('Khách không còn hoạt động gần đây.');
    if((thread?.id??null)!==last)throw Error('Hội thoại đã thay đổi. Kiểm tra tin mới trước khi gửi.');
    if(!state)await snapshot(c,id,chat,'SUPPORT');
    const [result]=await c.execute("INSERT INTO support_messages(account_id,chat_id,operator_id,body,delivery) VALUES(?,?,?,?,'SENDING')",[id,chat,actor,text]);
    const session=liveId??result.insertId;
    await c.execute(`UPDATE support_sessions SET operator_id=?,live_id=?,
      live_until=CURRENT_TIMESTAMP+INTERVAL ${LIVE_MINUTES} MINUTE WHERE account_id=?`,[actor,session,id]);
    return {chat,row:result.insertId,session,lang:await languageOf(c,chat)};
  });
  // Do not hold a DB connection over Telegram I/O or retry an ambiguous send.
  try{
    const en=lang==='en';
    const caption=[liveId?'':photoIntro(lang),text].filter(Boolean).join('\n\n');
    const intro=liveId?'':en?'\nLive chat is on. Reply here without sharing passwords. Use /endchat to search again. Chat closes after 15 minutes of inactivity.\n':'\nBạn đang chat trực tiếp. Nhắn tiếp tại đây, không gửi mật khẩu. Gửi /endchat để tra cứu lại. Phiên tự kết thúc sau '+LIVE_MINUTES+' phút không có tin nhắn.\n';
    const options={
      reply_markup:{inline_keyboard:[[{text:en?'End chat and search':'Kết thúc và tra cứu',callback_data:'client:endchat:'+session}]]}
    };
    const sent=bytes
      ?await sendPhoto(String(chat),{source:bytes,filename:'nhat-linh.jpg'},{...options,caption})
      :await send(String(chat),(en?'💬 Nhật Linh · Support\n':'💬 Nhật Linh · Hỗ trợ\n')+intro+'\n'+text,options);
    const c=await pool.getConnection();
    try{
      await c.beginTransaction();
      const fileId=bytes&&choosePhoto(sent.photo);
      if(bytes&&!fileId)throw Error('Thiếu mã ảnh Telegram.');
      if(fileId)await saveReference(c,row,fileId);
      await c.execute("UPDATE support_messages SET delivery='SENT',telegram_message_id=? WHERE id=?",[sent.message_id,row]);
      await c.commit();
    }catch(error){await c.rollback();throw error}finally{c.release()}
  }catch{
    if(!liveId)await pool.execute(`UPDATE support_sessions SET ${clearLive} WHERE account_id=? AND live_id=?`,[id,session]);
    await pool.execute("UPDATE support_messages SET delivery='UNKNOWN' WHERE id=?",[row]);
    throw Error('Chưa xác nhận được Telegram đã nhận tin. Hãy kiểm tra trước khi gửi lại.');
  }
  return {};
}

export async function release(pool,actor,{id,liveId}){
  return withMember(pool,id,async(c,chat,state)=>{
    if(!state?.live||state.live_id!==liveId||state.operator_id!==actor)
      throw Error('Bạn không phụ trách phiên này hoặc phiên đã kết thúc.');
    await c.execute(`UPDATE support_sessions SET ${clearLive} WHERE account_id=?`,[id]);
    return String(chat);
  });
}

// Run periodically, independent of the web inbox being open.
export async function pruneSupport(pool){
  await pool.query('DELETE FROM support_lookups WHERE created_at<=CURRENT_TIMESTAMP-INTERVAL 1 DAY');
  await pool.query(`DELETE FROM support_messages WHERE created_at<CURRENT_TIMESTAMP-INTERVAL ${HISTORY_DAYS} DAY LIMIT 5000`);
  await pool.query(`DELETE m FROM support_messages m JOIN (
    SELECT id,ROW_NUMBER() OVER(PARTITION BY account_id,chat_id ORDER BY id DESC) AS position_in_thread
    FROM support_messages
  ) ranked ON ranked.id=m.id WHERE ranked.position_in_thread>100`);
  await pool.query(`DELETE FROM support_sessions WHERE activity_at<CURRENT_TIMESTAMP-INTERVAL 1 DAY
    AND (live_until IS NULL OR live_until<=CURRENT_TIMESTAMP)`);
}

export async function deleteMember(pool,actor,{id,username}){
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const [[member]]=await c.execute('SELECT username,telegram_user_id FROM member_accounts WHERE id=? FOR UPDATE',[id]);
    if(!member||member.username!==username)throw Error('Sai tên xác nhận hoặc tài khoản đã thay đổi.');
    const tg=member.telegram_user_id;
    if(tg){
      await c.execute('DELETE FROM client_languages WHERE telegram_id=?',[tg]);
      await c.execute('DELETE FROM member_access_requests WHERE telegram_user_id=?',[tg]);
      await c.execute('DELETE f FROM user_favorites f JOIN bot_users u ON u.id=f.bot_user_id WHERE u.telegram_id=?',[tg]);
      await c.execute(`UPDATE telegram_contact_consents cc JOIN telegram_contacts t ON cc.contact_id=t.id
        SET cc.revoked_at=UTC_TIMESTAMP() WHERE t.telegram_user_id=? AND cc.revoked_at IS NULL`,[tg]);
    }
    await c.execute('DELETE FROM member_accounts WHERE id=?',[id]);
    await c.execute("INSERT INTO web_events(actor,action,detail) VALUES(?,'member.delete',?)",[actor,String(id)]);
    await c.commit();
    return {};
  }catch(e){await c.rollback();throw e}finally{c.release()}
}
