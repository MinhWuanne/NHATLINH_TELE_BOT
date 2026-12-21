import { pool } from '../db/pool.js';

const GROUP_TYPES = new Set(['group','supergroup']);

export async function handleGroupUpdate(ctx) {
  const chat = ctx.chat;
  if (!chat || !GROUP_TYPES.has(chat.type)) return;

  const botId = ctx.botInfo?.id;
  const membership = ctx.myChatMember?.new_chat_member?.status;
  if (ctx.myChatMember) {
    const active = membership === 'member' || membership === 'administrator';
    if (active) {
      const chatInfo = ctx.chat;
      const [result] = await pool.execute(
        `INSERT INTO telegram_groups(telegram_chat_id,chat_type,title,username,is_active,added_by_telegram_id,joined_at)
         VALUES(?,?,?,?,1,?,UTC_TIMESTAMP())
         ON DUPLICATE KEY UPDATE chat_type=VALUES(chat_type),title=VALUES(title),username=VALUES(username),
           is_active=1,left_at=NULL`,
        [chatInfo.id, chatInfo.type, chatInfo.title || 'Telegram group', chatInfo.username || null, ctx.from?.id || null]
      );
      const [[row]] = await pool.execute('SELECT id FROM telegram_groups WHERE telegram_chat_id=?',[chatInfo.id]);
      await pool.execute(
        'INSERT IGNORE INTO telegram_group_settings(group_id) VALUES(?)',
        [row.id]
      );
    } else if (membership === 'left' || membership === 'kicked') {
      await pool.execute(
        'UPDATE telegram_groups SET is_active=0,left_at=UTC_TIMESTAMP() WHERE telegram_chat_id=?',
        [chat.id]
      );
    }
    return;
  }

  // Register groups where the bot is introduced via a service message as well.
  const newMembers = ctx.message?.new_chat_members || [];
  if (newMembers.some(member => member.id === botId)) {
    await pool.execute(
      `INSERT INTO telegram_groups(telegram_chat_id,chat_type,title,username,is_active,added_by_telegram_id,joined_at)
       VALUES(?,?,?,?,1,?,UTC_TIMESTAMP())
       ON DUPLICATE KEY UPDATE title=VALUES(title),username=VALUES(username),is_active=1,left_at=NULL`,
      [chat.id,chat.type,chat.title || 'Telegram group',chat.username || null,ctx.from?.id || null]
    );
    const [[row]] = await pool.execute('SELECT id FROM telegram_groups WHERE telegram_chat_id=?',[chat.id]);
    await pool.execute('INSERT IGNORE INTO telegram_group_settings(group_id) VALUES(?)',[row.id]);
  }

  if (!newMembers.length) return;
  const [[group]] = await pool.execute(
    `SELECT g.id,s.welcome_enabled,s.welcome_message
     FROM telegram_groups g
     LEFT JOIN telegram_group_settings s ON s.group_id=g.id
     WHERE g.telegram_chat_id=? AND g.is_active=1`,
    [chat.id]
  );
  if (!group || !Number(group.welcome_enabled)) return;

  const welcomees = newMembers.filter(member => member.id !== botId);
  if (!welcomees.length) return;
  const names = welcomees.map(member => {
    const name = [member.first_name,member.last_name].filter(Boolean).join(' ').trim();
    return name || 'bạn';
  });
  const text = welcomees.length === 1
    ? group.welcome_message.replaceAll('{name}',names[0])
    : 'Chào mừng '+names.join(', ')+' đã tham gia nhóm!';
  await ctx.telegram.sendMessage(chat.id,text,{disable_web_page_preview:true});
}

export async function listTelegramGroups() {
  const [rows]=await pool.execute(
    'SELECT g.id,g.telegram_chat_id,g.title,g.username,g.chat_type,g.joined_at,s.welcome_enabled,s.announcements_enabled FROM telegram_groups g LEFT JOIN telegram_group_settings s ON s.group_id=g.id WHERE g.is_active=1 ORDER BY g.title'
  );
  return rows;
}

export async function setTelegramGroupSetting(groupId,setting,enabled) {
  const columns={welcome:'welcome_enabled',announcements:'announcements_enabled'};
  const column=columns[setting];
  if(!column)throw new Error('Cấu hình nhóm không hợp lệ.');
  const [[group]]=await pool.execute(
    'SELECT id FROM telegram_groups WHERE id=? AND is_active=1',[groupId]
  );
  if(!group)throw new Error('Không tìm thấy nhóm đang hoạt động.');
  await pool.execute(
    `UPDATE telegram_group_settings SET ${column}=? WHERE group_id=?`,
    [enabled?1:0,groupId]
  );
  return true;
}
