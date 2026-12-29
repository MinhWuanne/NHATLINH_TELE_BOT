import {readFile} from 'node:fs/promises';
import {choosePhoto,prepareReply} from './support-photo.js';

export const guestId=id=>Number.isSafeInteger(id)&&id<0;
const closed='operator_id=NULL,live_id=NULL,live_until=NULL';
const joining=`FROM guest_sessions g
  LEFT JOIN telegram_contacts t ON t.telegram_user_id=g.chat_id
  LEFT JOIN member_access_requests r ON r.telegram_user_id=g.chat_id
  LEFT JOIN member_accounts a ON a.telegram_user_id=g.chat_id
  LEFT JOIN member_account_sessions s ON s.account_id=a.id AND s.telegram_user_id=g.chat_id AND s.revoked_at IS NULL`;
const eligible=`COALESCE(t.is_blocked,0)=0 AND s.account_id IS NULL
  AND ((a.id IS NULL AND r.status='PENDING') OR a.is_active=1)`;
const retryable=`(g.delivery_state='FAILED' OR (g.delivery_state='SENDING' AND g.delivery_at<CURRENT_TIMESTAMP-INTERVAL 5 MINUTE))`;

// Only install additive tables where missing. Reconcile requests made before this upgrade.
export async function ensureGuestInbox(pool){
  const sql=await readFile(new URL('../../database/migrations/015_guest_inbox.sql',import.meta.url),'utf8');
  const statements=sql.trim().split(/;\s*/).filter(Boolean);
  try{
    await pool.query('SELECT g.login_until,g.delivery_state,g.delivery_at,m.telegram_file_id FROM guest_sessions g JOIN guest_messages m ON m.chat_id=g.chat_id LIMIT 0');
  }catch(e){
    if(e.code!=='ER_NO_SUCH_TABLE')throw e;
    for(const ddl of statements.slice(0,-1))await pool.query(ddl);
  }
  await pool.query(statements.at(-1));
}

export async function markStart(pool,chat){
  await pool.execute(`INSERT INTO guest_sessions(chat_id) VALUES(?)
    ON DUPLICATE KEY UPDATE started_at=CURRENT_TIMESTAMP,login_until=NULL,${closed}`,[chat]);
}
export async function pauseGuest(pool,chat,signingIn=false){
  await pool.execute(`UPDATE guest_sessions SET ${closed},
    login_until=IF(?,CURRENT_TIMESTAMP+INTERVAL 10 MINUTE,NULL) WHERE chat_id=?`,[signingIn,chat]);
}

export async function pendingGuests(pool){
  const [[row]]=await pool.query(`SELECT COUNT(*) AS n ${joining} WHERE ${eligible} AND a.id IS NULL`);
  return Number(row.n);
}

export async function guestThreads(pool,days){
  const [guests]=await pool.query(`SELECT g.chat_id AS telegram_id,g.started_at,
    t.first_name,t.last_name,t.username AS handle,r.first_name AS request_first,r.last_name AS request_last,
    r.telegram_username AS request_handle,a.username AS member_name,
    (a.id IS NULL) AS pending,COALESCE(p.lang,'vi') AS lang,
    TIMESTAMPDIFF(SECOND,g.started_at,CURRENT_TIMESTAMP) AS seconds_ago,
    IF(g.live_until>CURRENT_TIMESTAMP,g.operator_id,NULL) AS agent,
    IF(g.live_until>CURRENT_TIMESTAMP,g.live_id,NULL) AS live_id,
    IF(g.login_until>CURRENT_TIMESTAMP,1,0) AS signing_in,
    (a.id IS NOT NULL AND ${retryable}) AS retry,
    m.id AS latest,m.delivery,LEFT(m.body,85) AS preview
    ${joining}
    LEFT JOIN client_languages p ON p.telegram_id=g.chat_id
    LEFT JOIN guest_messages m ON m.id=(SELECT MAX(x.id) FROM guest_messages x
      WHERE x.chat_id=g.chat_id AND x.created_at>=CURRENT_TIMESTAMP-INTERVAL ? DAY)
    WHERE ${eligible} ORDER BY g.started_at DESC,g.chat_id`,[days]);
  // Negative UI identifiers can never alias positive member account IDs.
  return guests.map(({first_name,last_name,request_first,request_last,request_handle,...g})=>{
    const display=[first_name||request_first,last_name||request_last].filter(Boolean).join(' ').trim();
    return {...g,id:-Number(g.telegram_id),username:display||g.member_name||String(g.telegram_id),
      handle:g.handle||request_handle,guest:true,signed_in:false,available:!g.signing_in};
  });
}

export async function guestHistory(pool,id,days){
  const [messages]=await pool.execute(`SELECT m.id,m.body,m.delivery,m.operator_id,m.created_at,
    m.telegram_file_id IS NOT NULL AS has_photo ${joining}
    JOIN guest_messages m ON m.chat_id=g.chat_id
    WHERE g.chat_id=? AND ${eligible} AND m.created_at>=CURRENT_TIMESTAMP-INTERVAL ? DAY
    ORDER BY m.id DESC LIMIT 100`,[-id,days]);
  return messages.reverse();
}
export async function guestPhoto(pool,id,messageId,days){
  const [[row]]=await pool.execute(`SELECT m.telegram_file_id ${joining}
    JOIN guest_messages m ON m.chat_id=g.chat_id WHERE g.chat_id=? AND ${eligible}
    AND m.id=? AND m.created_at>=CURRENT_TIMESTAMP-INTERVAL ? DAY
    AND (SELECT COUNT(*) FROM guest_messages n WHERE n.chat_id=g.chat_id AND n.id>m.id)<100`,[-id,messageId,days]);
  return row?.telegram_file_id;
}

async function withGuest(pool,chat,fn){
  if(!Number.isSafeInteger(chat)||chat<=0)throw Error('Telegram ID không hợp lệ.');
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const [[g]]=await c.execute(`SELECT g.*,g.live_until>CURRENT_TIMESTAMP AS live,
      g.login_until>CURRENT_TIMESTAMP AS signing_in, g.delivery_at>CURRENT_TIMESTAMP-INTERVAL 5 MINUTE AS sending ${joining}
      WHERE g.chat_id=? AND ${eligible} FOR UPDATE`,[chat]);
    const result=await fn(c,g);
    await c.commit();
    return result;
  }catch(e){await c.rollback();throw e}finally{c.release()}
}

export async function receiveGuest(pool,chat,{messageId,text,photoId},minutes){
  return withGuest(pool,chat,async(c,g)=>{
    if(!g?.live||g.signing_in)return false;
    await c.execute(`INSERT INTO guest_messages(chat_id,telegram_message_id,body,telegram_file_id)
      VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE id=guest_messages.id`,[chat,messageId,text||'',photoId||null]);
    await c.execute('UPDATE guest_sessions SET live_until=CURRENT_TIMESTAMP+INTERVAL ? MINUTE WHERE chat_id=?',[minutes,chat]);
    return true;
  });
}

export async function replyGuest(pool,send,actor,input,sendPhoto,minutes,days){
  const {id,last,liveId}=input,chat=-id;
  const {bytes,text}=prepareReply(input);
  const row=await withGuest(pool,chat,async(c,g)=>{
    if(!g||g.signing_in||g.delivery_state==='SENDING'&&g.sending)throw Error('Khách đã đổi trạng thái hoặc đang đăng nhập. Hãy làm mới Hộp thư.');
    const [[operator]]=await c.execute("SELECT id FROM web_operators WHERE id=? AND active=1 AND role IN ('MANAGER','OWNER') LOCK IN SHARE MODE",[actor]);
    if(!operator)throw Error('Bạn không có quyền hỗ trợ.');
    if(g.live&&g.operator_id!==actor)throw Error('Đã có người khác hỗ trợ khách này.');
    if((g.live?g.live_id:null)!==liveId)throw Error('Phiên đã thay đổi. Hãy tải lại hộp thư.');
    const [[thread]]=await c.execute('SELECT MAX(id) AS latest FROM guest_messages WHERE chat_id=? AND created_at>=CURRENT_TIMESTAMP-INTERVAL ? DAY',[chat,days]);
    if(thread.latest!==last)throw Error('Hội thoại đã thay đổi. Kiểm tra tin mới trước khi gửi.');
    const [result]=await c.execute("INSERT INTO guest_messages(chat_id,operator_id,body,delivery) VALUES(?,?,?,'SENDING')",[chat,actor,text]);
    await c.execute('UPDATE guest_sessions SET operator_id=?,live_id=?,live_until=CURRENT_TIMESTAMP+INTERVAL ? MINUTE WHERE chat_id=?',[actor,liveId??result.insertId,minutes,chat]);
    return result.insertId;
  });
  try{
    const sent=bytes?await sendPhoto(String(chat),{source:bytes,filename:'nhat-linh.jpg'},{caption:text}):await send(String(chat),text);
    const fileId=bytes?choosePhoto(sent.photo):null;
    if(bytes&&!fileId)throw Error('Thiếu mã ảnh Telegram.');
    await pool.execute("UPDATE guest_messages SET delivery='SENT',telegram_message_id=?,telegram_file_id=? WHERE id=?",[sent.message_id,fileId,row]);
  }catch{
    if(!liveId)await pool.execute(`UPDATE guest_sessions SET ${closed} WHERE chat_id=? AND live_id=?`,[chat,row]);
    await pool.execute("UPDATE guest_messages SET delivery='UNKNOWN' WHERE id=?",[row]);
    throw Error('Chưa xác nhận được Telegram đã nhận tin. Kiểm tra trước khi gửi lại.');
  }
  return {};
}

export async function releaseGuest(pool,actor,{id,liveId}){
  return withGuest(pool,-id,async(c,g)=>{
    if(!g?.live||g.live_id!==liveId||g.operator_id!==actor)throw Error('Phiên đã thay đổi hoặc bạn không phụ trách.');
    await c.execute(`UPDATE guest_sessions SET ${closed} WHERE chat_id=?`,[-id]);
    return String(-id);
  });
}

export async function pruneGuests(pool,days){
  await pool.query('DELETE FROM guest_messages WHERE created_at<CURRENT_TIMESTAMP-INTERVAL ? DAY LIMIT 5000',[days]);
  await pool.query(`DELETE m FROM guest_messages m JOIN (
    SELECT id,ROW_NUMBER() OVER(PARTITION BY chat_id ORDER BY id DESC) AS seq FROM guest_messages
  ) ranked ON ranked.id=m.id WHERE ranked.seq>100`);
}

// Called inside the account creation/reset transaction. Never keep the password in chat storage.
export async function reserveWebDelivery(c,chat,actor,retry=false){
  const [[user]]=await c.execute("SELECT id FROM web_operators WHERE id=? AND active=1 AND role IN ('MANAGER','OWNER') LOCK IN SHARE MODE",[actor]);
  if(!user)throw Error('Bạn không có quyền duyệt khách.');
  const [[g]]=await c.execute(`SELECT g.chat_id,g.operator_id,g.live_until>CURRENT_TIMESTAMP AS live
    ${joining} WHERE g.chat_id=? AND ${eligible}
    AND (g.login_until IS NULL OR g.login_until<=CURRENT_TIMESTAMP)
    AND ${retry?'a.id IS NOT NULL AND '+retryable:'a.id IS NULL'} FOR UPDATE`,[chat]);
  if(!g)throw Error('Yêu cầu đã thay đổi. Hãy làm mới Hộp thư.');
  if(g.live&&g.operator_id!==actor)throw Error('Nhân viên khác đang hỗ trợ khách này.');
  await c.execute(`UPDATE guest_sessions SET ${closed},delivery_state='SENDING',delivery_at=CURRENT_TIMESTAMP WHERE chat_id=?`,[chat]);
}
