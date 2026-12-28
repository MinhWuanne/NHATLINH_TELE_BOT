import {choosePhoto,prepareReply,saveReference} from './support-photo.js';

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

export async function inbox(pool,id,known){
  const [threads]=await pool.query(`SELECT a.id,a.username,a.is_active,
    (s.account_id IS NOT NULL AND a.is_active=1) AS signed_in,
    t.activity, TIMESTAMPDIFF(SECOND,t.activity_at,CURRENT_TIMESTAMP) AS seconds_ago,
    IF(t.live_until>CURRENT_TIMESTAMP AND s.account_id IS NOT NULL,t.operator_id,NULL) AS agent,
    IF(t.live_until>CURRENT_TIMESTAMP AND s.account_id IS NOT NULL,t.live_id,NULL) AS live_id,
    p.name AS product,p.sku,m.id AS latest,m.delivery AS delivery
    FROM member_accounts a
    LEFT JOIN member_account_sessions s ON s.account_id=a.id AND s.telegram_user_id=a.telegram_user_id AND s.revoked_at IS NULL
    LEFT JOIN support_sessions t ON t.account_id=a.id AND t.chat_id=a.telegram_user_id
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
    t.available=!!(t.signed_in&&(t.recent||t.latest));
  }
  const selected=threads.find(x=>x.id===id)||(!id?threads[0]:undefined);
  if(!selected)return {threads,messages:[],days:HISTORY_DAYS};
  // Unchanged polls skip message bodies. Refresh periodically for retention and late delivery updates.
  const cursor=[selected.id,selected.latest,selected.delivery,Math.floor(Date.now()/60000)].join('/');
  if(known===cursor)return {threads,selected,cursor,days:HISTORY_DAYS};
  const [messages]=await pool.execute(`SELECT m.id,m.body,m.delivery,m.operator_id,m.created_at,
    EXISTS(SELECT 1 FROM support_photos p WHERE p.message_id=m.id) AS has_photo
    FROM support_messages m JOIN member_accounts a ON a.id=m.account_id AND a.telegram_user_id=m.chat_id
    WHERE a.id=? AND m.created_at>=CURRENT_TIMESTAMP-INTERVAL ${HISTORY_DAYS} DAY ORDER BY m.id DESC LIMIT 100`,[selected.id]);
  return {threads,selected,cursor,messages:messages.reverse(),days:HISTORY_DAYS};
}

export async function reply(pool,send,actor,input,sendPhoto){
  const {id,last,liveId}=input;
  const {text,caption,bytes}=prepareReply(input);
  const {chat,row,session}=await withMember(pool,id,async(c,chat,state)=>{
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
    return {chat,row:result.insertId,session};
  });
  // Do not hold a DB connection over Telegram I/O or retry an ambiguous send.
  try{
    const intro=liveId?'':'\nBạn đang chat trực tiếp. Nhắn tiếp tại đây, không gửi mật khẩu. Gửi /endchat để tra cứu lại. Phiên tự kết thúc sau '+LIVE_MINUTES+' phút không có tin nhắn.\n';
    const options={
      reply_markup:{inline_keyboard:[[{text:'Kết thúc và tra cứu',callback_data:'client:endchat:'+session}]]}
    };
    const sent=bytes
      ?await sendPhoto(String(chat),{source:bytes,filename:'nhat-linh.jpg'},{...options,caption})
      :await send(String(chat),'💬 Nhật Linh · Hỗ trợ\n'+intro+'\n'+text,options);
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
