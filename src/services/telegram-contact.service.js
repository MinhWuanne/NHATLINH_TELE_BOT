import { pool } from '../db/pool.js';

export async function upsertTelegramContact(user) {
  if (!user?.id) return null;
  await pool.execute(
    `INSERT INTO telegram_contacts(telegram_user_id,username,first_name,last_name)
     VALUES(?,?,?,?)
     ON DUPLICATE KEY UPDATE username=VALUES(username),first_name=VALUES(first_name),
       last_name=VALUES(last_name),last_seen_at=CURRENT_TIMESTAMP`,
    [user.id,user.username || null,user.first_name || null,user.last_name || null]
  );
  const [[contact]] = await pool.execute(
    'SELECT id FROM telegram_contacts WHERE telegram_user_id=?',
    [user.id]
  );
  return contact?.id || null;
}

export async function grantMarketingConsent(user) {
  const contactId = await upsertTelegramContact(user);
  if (!contactId) throw new Error('Không xác định được tài khoản Telegram.');
  await pool.execute(
    `INSERT INTO telegram_contact_consents(contact_id,purpose,consented_at,consent_source)
     SELECT ?, 'MARKETING', UTC_TIMESTAMP(), 'member_bot'
     WHERE NOT EXISTS (
       SELECT 1 FROM telegram_contact_consents
       WHERE contact_id=? AND purpose='MARKETING' AND revoked_at IS NULL
     )`,
    [contactId,contactId]
  );
  return contactId;
}

export async function revokeMarketingConsent(user) {
  const contactId = await upsertTelegramContact(user);
  if (!contactId) return false;
  const [result] = await pool.execute(
    `UPDATE telegram_contact_consents SET revoked_at=UTC_TIMESTAMP()
     WHERE contact_id=? AND purpose='MARKETING' AND revoked_at IS NULL`,
    [contactId]
  );
  return result.affectedRows > 0;
}

export async function hasMarketingConsent(telegramUserId) {
  const [[row]] = await pool.execute(
    `SELECT 1 AS allowed FROM telegram_contacts c
     JOIN telegram_contact_consents cc ON cc.contact_id=c.id
     WHERE c.telegram_user_id=? AND c.is_blocked=0
       AND cc.purpose='MARKETING' AND cc.revoked_at IS NULL LIMIT 1`,
    [telegramUserId]
  );
  return Boolean(row);
}
