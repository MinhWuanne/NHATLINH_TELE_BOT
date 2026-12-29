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

// Never record an explicit consent just because a contact uses the default.
// Older installations kept a revocation only when a prior grant existed.
export const eligibleForAnnouncements=`c.is_blocked=0
  AND NOT EXISTS (SELECT 1 FROM telegram_announcement_opt_outs o WHERE o.contact_id=c.id)
  AND (NOT EXISTS (SELECT 1 FROM telegram_contact_consents h
                   WHERE h.contact_id=c.id AND h.purpose='MARKETING')
       OR EXISTS (SELECT 1 FROM telegram_contact_consents h
                  WHERE h.contact_id=c.id AND h.purpose='MARKETING' AND h.revoked_at IS NULL))`;

export async function ensureAnnouncementPreferences(db){
  await db.query(`CREATE TABLE IF NOT EXISTS telegram_announcement_opt_outs(
    contact_id BIGINT UNSIGNED PRIMARY KEY,
    stopped_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(contact_id) REFERENCES telegram_contacts(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
}

async function setPreference(user,enabled){
  const id=await upsertTelegramContact(user);
  if(!id)throw Error('Không xác định được tài khoản Telegram.');
  const db=await pool.getConnection();
  try{
    await db.beginTransaction();
    await db.execute('SELECT id FROM telegram_contacts WHERE id=? FOR UPDATE',[id]);
    if(enabled){
      await db.execute(`INSERT INTO telegram_contact_consents(contact_id,purpose,consented_at,consent_source)
        SELECT ?, 'MARKETING', UTC_TIMESTAMP(), 'member_bot'
        WHERE NOT EXISTS (SELECT 1 FROM telegram_contact_consents
          WHERE contact_id=? AND purpose='MARKETING' AND revoked_at IS NULL)`,[id,id]);
      await db.execute('DELETE FROM telegram_announcement_opt_outs WHERE contact_id=?',[id]);
    }else{
      await db.execute('INSERT INTO telegram_announcement_opt_outs(contact_id) VALUES(?) ON DUPLICATE KEY UPDATE stopped_at=CURRENT_TIMESTAMP',[id]);
      await db.execute(`UPDATE telegram_contact_consents SET revoked_at=UTC_TIMESTAMP()
        WHERE contact_id=? AND purpose='MARKETING' AND revoked_at IS NULL`,[id]);
    }
    await db.commit();
    return enabled?id:true;
  }catch(error){await db.rollback();throw error}
  finally{db.release()}
}

export const grantMarketingConsent=user=>setPreference(user,true);
export const revokeMarketingConsent=user=>setPreference(user,false);

export async function hasMarketingConsent(telegramUserId){
  const [[row]]=await pool.execute(
    `SELECT 1 FROM telegram_contacts c WHERE c.telegram_user_id=? AND ${eligibleForAnnouncements}`,
    [telegramUserId]);
  return Boolean(row);
}
