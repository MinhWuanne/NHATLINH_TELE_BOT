import {saveContacts} from './intro-settings.js';
import {eligibleForAnnouncements} from './telegram-contact.service.js';
import { pool } from '../db/pool.js';
import { buildCampaignOccurrences, assertFirstOccurrenceIsFuture } from './campaign-schedule.js';

function mysqlUtc(date) {
  return date.toISOString().slice(0,19).replace('T',' ');
}

export async function createCampaignDraft(input, adminTelegramId) {
  const fixedDates = input.scheduleType==='FIXED_DATES' ? [...new Set(input.fixedDates || [])] : [];
  const campaign = {
    schedule_type:input.scheduleType,
    start_date:input.startDate,
    end_date:input.endDate,
    interval_days:input.scheduleType==='INTERVAL' ? input.intervalDays : null,
    send_time:input.sendTime,
    timezone:input.timezone || 'Asia/Ho_Chi_Minh'
  };
  const occurrences = buildCampaignOccurrences(campaign,fixedDates);
  if (!String(input.name || '').trim() || String(input.name).trim().length>160) {
    throw new Error('Tên chiến dịch bắt buộc và tối đa 160 ký tự.');
  }
  if (!String(input.messageText || '').trim()) throw new Error('Nội dung tin nhắn không được để trống.');
  const connection=await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result]=await connection.execute(
      `INSERT INTO message_campaigns
       (name,message_text,parse_mode,schedule_type,start_date,end_date,send_time,timezone,interval_days,status,created_by_telegram_id)
       VALUES(?,?,?,?,?,?,?,?,?,'DRAFT',?)`,
      [String(input.name).trim(),input.messageText,input.parseMode || null,input.scheduleType,
       input.startDate,input.endDate,input.sendTime,campaign.timezone,campaign.interval_days,adminTelegramId]
    );
    if(input.messageEn){
      await connection.execute('INSERT INTO campaign_english(campaign_id,message_text) VALUES(?,?)',[result.insertId,input.messageEn]);
    }
    if(input.quoteContacts)await saveContacts(connection,adminTelegramId,input.quoteContacts);
    for(const [i,photo] of (input.photos||[]).entries()){
      await connection.execute('INSERT INTO campaign_photos(campaign_id,slot,jpeg) VALUES(?,?,?)',[result.insertId,i+1,photo]);
    }
    if (fixedDates.length) {
      for (const date of fixedDates) {
        await connection.execute(
          'INSERT INTO message_campaign_fixed_dates(campaign_id,send_date) VALUES(?,?)',
          [result.insertId,date]
        );
      }
    }
    await connection.execute(
      'INSERT INTO message_campaign_audit_logs(campaign_id,admin_telegram_id,action,details) VALUES(?,?,?,?)',
      [result.insertId,adminTelegramId,'CREATE_DRAFT',JSON.stringify({occurrences:occurrences.length})]
    );
    await connection.commit();
    return {id:result.insertId,occurrenceCount:occurrences.length};
  } catch(error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function activateCampaign(campaignId, options, adminTelegramId) {
  const connection=await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[campaign]]=await connection.query(
      "SELECT c.*,DATE_FORMAT(c.start_date,'%Y-%m-%d') AS start_date,DATE_FORMAT(c.end_date,'%Y-%m-%d') AS end_date,TIME_FORMAT(c.send_time,'%H:%i:%s') AS send_time FROM message_campaigns c WHERE c.id=? FOR UPDATE",[campaignId]
    );
    if (!campaign) throw new Error('Không tìm thấy chiến dịch.');
    if (campaign.status!=='DRAFT') throw new Error('Chỉ có thể kích hoạt chiến dịch ở trạng thái nháp.');
    const [groups]=await connection.execute(
      'SELECT g.id,g.telegram_chat_id FROM telegram_groups g JOIN telegram_group_settings s ON s.group_id=g.id WHERE g.is_active=1 AND s.announcements_enabled=1'
    );
    const selectedGroupIds=[...new Set((options.groupIds || []).map(Number))];
    const selectedGroups=groups.filter(group=>selectedGroupIds.includes(Number(group.id)));
    if (selectedGroups.length!==selectedGroupIds.length) throw new Error('Có nhóm không tồn tại hoặc bot không còn trong nhóm.');
    for (const group of selectedGroups) {
      await connection.execute(
        `INSERT IGNORE INTO message_campaign_recipients(campaign_id,target_type,group_id,telegram_chat_id)
         VALUES(?,'GROUP',?,?)`,
        [campaignId,group.id,group.telegram_chat_id]
      );
    }
    if (options.includeConsentedPrivate) {
      await connection.execute(
        `INSERT IGNORE INTO message_campaign_recipients(campaign_id,target_type,contact_id,telegram_chat_id)
         SELECT ?, 'PRIVATE', c.id, c.telegram_user_id
         FROM telegram_contacts c
         WHERE ${eligibleForAnnouncements}`,
        [campaignId]
      );
    }
    const [[recipientCount]]=await connection.execute(
      'SELECT COUNT(*) AS total FROM message_campaign_recipients WHERE campaign_id=?',[campaignId]
    );
    if (!Number(recipientCount.total)) throw new Error('Chiến dịch chưa có người nhận hợp lệ.');
    const [fixedRows]=await connection.execute(
      "SELECT DATE_FORMAT(send_date,'%Y-%m-%d') AS send_date FROM message_campaign_fixed_dates WHERE campaign_id=? ORDER BY send_date",[campaignId]
    );
    const occurrences=buildCampaignOccurrences(campaign,fixedRows.map(row=>{
      const date=String(row.send_date).slice(0,10);
      return date;
    }));
    assertFirstOccurrenceIsFuture(occurrences);
    if(options.expectedCount!=null && Number(recipientCount.total)!==options.expectedCount)
      throw Error('Số người nhận đã thay đổi. Hãy xem trước lại.');
    for (const occurrence of occurrences) {
      await connection.execute(
        `INSERT IGNORE INTO message_campaign_schedules(campaign_id,scheduled_at,status)
         VALUES(?,?,'PENDING')`,
        [campaignId,mysqlUtc(occurrence.scheduledAt)]
      );
    }
    await connection.execute(
      `UPDATE message_campaigns SET status='SCHEDULED',activated_at=COALESCE(activated_at,UTC_TIMESTAMP())
       WHERE id=?`,[campaignId]
    );
    await connection.execute(
      'INSERT INTO message_campaign_audit_logs(campaign_id,admin_telegram_id,action,details) VALUES(?,?,?,?)',
      [campaignId,adminTelegramId,'ACTIVATE',JSON.stringify({recipientCount:Number(recipientCount.total),occurrenceCount:occurrences.length})]
    );
    await connection.commit();
    return {recipientCount:Number(recipientCount.total),occurrenceCount:occurrences.length};
  } catch(error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function updateCampaignStatus(campaignId,status,adminTelegramId) {
  const allowed=new Set(['PAUSED','CANCELLED','SCHEDULED']);
  if (!allowed.has(status)) throw new Error('Trạng thái chiến dịch không hợp lệ.');
  const connection=await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[campaign]]=await connection.query('SELECT id,status FROM message_campaigns WHERE id=? FOR UPDATE',[campaignId]);
    if (!campaign) throw new Error('Không tìm thấy chiến dịch.');
    if (status==='SCHEDULED' && campaign.status!=='PAUSED') throw new Error('Chỉ tiếp tục được chiến dịch đang tạm dừng.');
    if (status==='PAUSED' && !['SCHEDULED','RUNNING'].includes(campaign.status)) throw new Error('Chiến dịch hiện không thể tạm dừng.');
    if (status==='CANCELLED' && ['COMPLETED','CANCELLED'].includes(campaign.status)) throw new Error('Chiến dịch đã kết thúc.');
    await connection.execute('UPDATE message_campaigns SET status=? WHERE id=?',[status,campaignId]);
    if (status==='CANCELLED') {
      await connection.execute(
        `UPDATE message_campaign_schedules SET status='CANCELLED'
         WHERE campaign_id=? AND status='PENDING'`,[campaignId]
      );
    }
    await connection.execute(
      'INSERT INTO message_campaign_audit_logs(campaign_id,admin_telegram_id,action) VALUES(?,?,?)',
      [campaignId,adminTelegramId,status]
    );
    await connection.commit();
    return true;
  } catch(error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function listCampaigns(limit=20) {
  const safeLimit=Math.max(1,Math.min(100,Number(limit)||20));
  const [rows]=await pool.query(
    `SELECT c.id,(SELECT COUNT(*) FROM campaign_photos p WHERE p.campaign_id=c.id) AS photo_count,(SELECT en.message_text FROM campaign_english en WHERE en.campaign_id=c.id) AS message_en,c.name,c.message_text,c.parse_mode,c.status,c.schedule_type,DATE_FORMAT(c.start_date,'%Y-%m-%d') AS start_date,DATE_FORMAT(c.end_date,'%Y-%m-%d') AS end_date,TIME_FORMAT(c.send_time,'%H:%i:%s') AS send_time,c.timezone,
      (SELECT COUNT(*) FROM message_campaign_recipients r WHERE r.campaign_id=c.id) AS recipient_count,
      (SELECT COUNT(*) FROM message_campaign_schedules s WHERE s.campaign_id=c.id) AS schedule_count
     FROM message_campaigns c ORDER BY c.created_at DESC,c.id DESC LIMIT ?`,[safeLimit]
  );
  return rows.map(c=>({...c,has_photo:c.photo_count>0}));
}

export async function getCampaignReport(campaignId) {
  const [[campaign]]=await pool.execute(
    'SELECT id,name,status FROM message_campaigns WHERE id=?',[campaignId]
  );
  if(!campaign)throw new Error('Không tìm thấy chiến dịch.');
  const [schedules]=await pool.execute(
    `SELECT status,COUNT(*) AS total FROM message_campaign_schedules
     WHERE campaign_id=? GROUP BY status ORDER BY status`,[campaignId]
  );
  const [deliveries]=await pool.execute(
    `SELECT d.status,COUNT(*) AS total FROM message_delivery_logs d
     JOIN message_campaign_schedules s ON s.id=d.schedule_id
     WHERE s.campaign_id=? GROUP BY d.status ORDER BY d.status`,[campaignId]
  );
  const [occurrences]=await pool.execute(
    `SELECT s.id,DATE_FORMAT(s.scheduled_at,'%Y-%m-%d %H:%i:%s') AS scheduled_at,s.status,s.started_at,s.completed_at,s.missed_reason,
       SUM(d.status='SENT') AS sent_count,
       SUM(d.status='FAILED') AS failed_count,
       SUM(d.status='PENDING') AS pending_count,
       SUM(d.status='SKIPPED') AS skipped_count
     FROM message_campaign_schedules s
     LEFT JOIN message_delivery_logs d ON d.schedule_id=s.id
     WHERE s.campaign_id=?
     GROUP BY s.id,s.scheduled_at,s.status,s.started_at,s.completed_at,s.missed_reason
     ORDER BY s.scheduled_at,s.id`,[campaignId]
  );
  const [failedDeliveries]=await pool.execute(
    `SELECT d.id,d.attempt_count,DATE_FORMAT(d.next_retry_at,'%Y-%m-%d %H:%i:%s') AS next_retry_at,d.last_error,
       r.telegram_chat_id,s.scheduled_at
     FROM message_delivery_logs d
     JOIN message_campaign_schedules s ON s.id=d.schedule_id
     JOIN message_campaign_recipients r ON r.id=d.campaign_recipient_id
     WHERE s.campaign_id=? AND d.status='FAILED'
     ORDER BY s.scheduled_at,d.id LIMIT 50`,[campaignId]
  );
  const [[counts]]=await pool.execute(
    `SELECT
       (SELECT COUNT(*) FROM message_campaign_recipients WHERE campaign_id=?) AS recipient_count,
       (SELECT COUNT(*) FROM message_campaign_schedules WHERE campaign_id=?) AS occurrence_count`,
    [campaignId,campaignId]
  );
  const [[next]]=await pool.execute(
    `SELECT DATE_FORMAT(MIN(scheduled_at),'%Y-%m-%d %H:%i:%s') AS next_scheduled_at
     FROM message_campaign_schedules
     WHERE campaign_id=? AND status='PENDING'`,[campaignId]
  );
  return {
    campaign,
    schedules,
    deliveries,
    occurrences,
    failedDeliveries,
    recipientCount:Number(counts.recipient_count || 0),
    occurrenceCount:Number(counts.occurrence_count || 0),
    expectedMessages:Number(counts.recipient_count || 0)*Number(counts.occurrence_count || 0),
    nextScheduledAt:next.next_scheduled_at
  };
}

export async function getCampaignActivationPreview(campaignId, options = {}) {
  const [[campaign]] = await pool.execute(
    `SELECT id,status,schedule_type,DATE_FORMAT(start_date,'%Y-%m-%d') AS start_date,
       DATE_FORMAT(end_date,'%Y-%m-%d') AS end_date,
       TIME_FORMAT(send_time,'%H:%i:%s') AS send_time,timezone,interval_days
     FROM message_campaigns WHERE id=?`,
    [campaignId]
  );
  if (!campaign) throw new Error('Không tìm thấy chiến dịch.');
  if (campaign.status !== 'DRAFT') {
    throw new Error('Chỉ xem trước kích hoạt cho chiến dịch ở trạng thái nháp.');
  }

  const groupIds = [...new Set((options.groupIds || []).map(Number))];
  if (groupIds.some(id => !Number.isSafeInteger(id) || id <= 0)) {
    throw new Error('Danh sách nhóm không hợp lệ.');
  }

  let groups = [];
  if (groupIds.length) {
    const marks = groupIds.map(() => '?').join(',');
    const [rows] = await pool.execute(
      `SELECT g.id,g.title
       FROM telegram_groups g
       JOIN telegram_group_settings s ON s.group_id=g.id
       WHERE g.is_active=1 AND s.announcements_enabled=1 AND g.id IN (${marks})
       ORDER BY g.title`,
      groupIds
    );
    groups = rows;
    if (groups.length !== groupIds.length) {
      throw new Error('Có nhóm không còn hoạt động hoặc đang tắt nhận chiến dịch. Hãy làm mới danh sách.');
    }
  }

  let privateCount = 0;
  if (options.includeConsentedPrivate) {
    const [[row]] = await pool.execute(
      `SELECT COUNT(DISTINCT c.id) AS total
       FROM telegram_contacts c
       WHERE ${eligibleForAnnouncements}`
    );
    privateCount = Number(row.total || 0);
  }

  const [fixedRows] = await pool.execute(
    "SELECT DATE_FORMAT(send_date,'%Y-%m-%d') AS send_date FROM message_campaign_fixed_dates WHERE campaign_id=? ORDER BY send_date",
    [campaignId]
  );
  const occurrences = buildCampaignOccurrences(campaign, fixedRows.map(row => String(row.send_date).slice(0,10)));
  const firstOccurrence = assertFirstOccurrenceIsFuture(occurrences);

  return {
    groups,
    privateCount,
    recipientCount: groups.length + privateCount,
    occurrenceCount: occurrences.length,
    expectedMessages: (groups.length + privateCount) * occurrences.length,
    firstScheduledAt: firstOccurrence
  };
}


export async function campaignPhoto(id,slot){
  const [[photo]]=await pool.execute('SELECT jpeg FROM campaign_photos WHERE campaign_id=? AND slot=?',[id,slot]);
  return photo?.jpeg;
}
