export async function receive(pool,accountId,chatId,messageId,text){
  const [result]=await pool.execute(`INSERT INTO support_messages(account_id,chat_id,telegram_message_id,body)
    SELECT id,telegram_user_id,?,? FROM member_accounts WHERE id=? AND telegram_user_id=? AND is_active=1
    ON DUPLICATE KEY UPDATE id=support_messages.id`,[messageId,text,accountId,chatId]);
  return result.affectedRows>0;
}

export async function inbox(pool,id){
  const [threads]=await pool.query(`SELECT a.id,a.username,a.is_active,MAX(m.id) latest
    FROM member_accounts a JOIN support_messages m ON m.account_id=a.id AND m.chat_id=a.telegram_user_id
    GROUP BY a.id,a.username,a.is_active ORDER BY latest DESC`);
  const selected=threads.find(x=>x.id===id)||(!id&&threads[0]);
  if(!selected)return {threads,messages:[]};
  const [messages]=await pool.execute(`SELECT m.id,m.body,m.delivery,m.operator_id,m.created_at
    FROM support_messages m JOIN member_accounts a ON a.id=m.account_id AND a.telegram_user_id=m.chat_id
    WHERE a.id=? ORDER BY m.id DESC LIMIT 100`,[selected.id]);
  return {threads,selected,messages:messages.reverse()};
}

export async function reply(pool,send,actor,{id,body,last}){
  const text=String(body||'').trim();
  if(!text||text.length>3500)throw Error('Nhập từ 1 đến 3.500 ký tự.');
  const c=await pool.getConnection();
  let chat,row;
  try{
    await c.beginTransaction();
    const [[target]]=await c.execute('SELECT telegram_user_id FROM member_accounts WHERE id=? AND is_active=1 FOR UPDATE',[id]);
    chat=target?.telegram_user_id;
    if(!chat)throw Error('Tài khoản đã khóa hoặc bị xóa.');
    const [[thread]]=await c.execute(`SELECT MAX(id) latest,COUNT(IF(operator_id IS NULL,1,NULL)) incoming
      FROM support_messages WHERE account_id=? AND chat_id=?`,[id,chat]);
    if(!Number(thread.incoming)||thread.latest!==last)throw Error('Hội thoại đã thay đổi. Kiểm tra lại tin mới trước khi gửi.');
    const [result]=await c.execute("INSERT INTO support_messages(account_id,chat_id,operator_id,body,delivery) VALUES(?,?,?,?,'SENDING')",[id,chat,actor,text]);
    row=result.insertId;
    await c.commit();
  }catch(e){await c.rollback();throw e}finally{c.release()}
  try{
    const sent=await send(String(chat),'💬 Nhật Linh · Hỗ trợ\n\n'+text,{
      reply_markup:{inline_keyboard:[[{text:'↩ Trả lời nhân viên',callback_data:'client:support'}],[{text:'⌂ Trang chủ',callback_data:'client:home'}]]}
    });
    await pool.execute("UPDATE support_messages SET delivery='SENT',telegram_message_id=? WHERE id=?",[sent.message_id,row]);
  }catch{
    await pool.execute("UPDATE support_messages SET delivery='UNKNOWN' WHERE id=?",[row]);
    throw Error('Chưa xác nhận được Telegram đã nhận tin. Hãy kiểm tra trước khi gửi lại.');
  }
  return {};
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
