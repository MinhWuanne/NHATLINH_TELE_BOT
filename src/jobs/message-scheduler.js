import {eligibleForAnnouncements} from '../services/telegram-contact.service.js';
import {broadcast,createBudget} from './broadcast.js';
import {sendCampaign} from '../services/campaign-photo.js';
import { randomUUID } from 'node:crypto';
import { pool } from '../db/pool.js';

const POLL_MS=1_000;
const GRACE_SECONDS=60;
const MAX_ATTEMPTS=3;
const budget=createBudget();
const workerId=randomUUID();

function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms));}

function retryDelay(error,attempt) {
  const retryAfter=Number(error?.response?.parameters?.retry_after);
  if (Number.isFinite(retryAfter) && retryAfter>0) return retryAfter*1000;
  const code=error?.code || error?.cause?.code;
  if (['ECONNRESET','ETIMEDOUT','EAI_AGAIN','ECONNREFUSED'].includes(code)) return Math.min(60_000,5_000*attempt);
  return null;
}

async function markMissedSchedules() {
  const [result]=await pool.execute(
    `UPDATE message_campaign_schedules
     SET status='MISSED',missed_at=UTC_TIMESTAMP(),
       missed_reason='Missed send window; catch-up is disabled'
     WHERE status='PENDING'
       AND scheduled_at < DATE_SUB(UTC_TIMESTAMP(),INTERVAL ? SECOND)
       AND EXISTS (SELECT 1 FROM message_campaigns c WHERE c.id=message_campaign_schedules.campaign_id AND c.status IN ('SCHEDULED','RUNNING'))`,
    [GRACE_SECONDS]
  );
  if(result.affectedRows) console.log('Campaign scheduler skipped missed occurrences:',result.affectedRows);
}

async function claimDueSchedules() {
  const connection=await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows]=await connection.query(
      `SELECT s.id FROM message_campaign_schedules s
       JOIN message_campaigns c ON c.id=s.campaign_id
       WHERE s.status='PENDING' AND c.status IN ('SCHEDULED','RUNNING')
         AND s.scheduled_at<=UTC_TIMESTAMP()
         AND s.scheduled_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL ? SECOND)
       ORDER BY s.scheduled_at,s.id LIMIT 10 FOR UPDATE`,
      [GRACE_SECONDS]
    );
    const ids=rows.map(row=>row.id);
    if(ids.length) {
      const marks=ids.map(()=>'?').join(',');
      await connection.execute(
        `UPDATE message_campaign_schedules SET status='PROCESSING',started_at=UTC_TIMESTAMP(),
          claimed_at=UTC_TIMESTAMP(),worker_id=? WHERE status='PENDING' AND id IN (${marks})`,
        [workerId,...ids]
      );
    }
    await connection.commit();
    return ids;
  } catch(error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}

async function processSchedule(bot,scheduleId,isStopped) {
  await pool.execute(
    `INSERT IGNORE INTO message_delivery_logs(schedule_id,campaign_recipient_id,status)
     SELECT ?,r.id,'PENDING' FROM message_campaign_recipients r
     WHERE r.campaign_id=(SELECT campaign_id FROM message_campaign_schedules WHERE id=?)`,
    [scheduleId,scheduleId]
  );
  const [[campaign]]=await pool.execute(
    `SELECT c.id,c.message_text,en.message_text AS message_en,c.parse_mode,c.status,s.status AS schedule_status
     FROM message_campaign_schedules s JOIN message_campaigns c ON c.id=s.campaign_id
     LEFT JOIN campaign_english en ON en.campaign_id=c.id
     WHERE s.id=?`,[scheduleId]
  );
  if(!campaign || campaign.schedule_status!=='PROCESSING' || campaign.status==='CANCELLED') {
    if(campaign?.schedule_status==='PROCESSING') {
      await pool.execute(
        `UPDATE message_campaign_schedules SET status='CANCELLED',completed_at=UTC_TIMESTAMP()
         WHERE id=? AND status='PROCESSING'`,[scheduleId]
      );
    }
    return;
  }

  [campaign.photos]=await pool.execute(
    'SELECT slot,jpeg,telegram_file_id FROM campaign_photos WHERE campaign_id=? ORDER BY slot',[campaign.id]);
  const [deliveries]=await pool.execute(
    `SELECT d.id,d.status,d.attempt_count,l.lang,r.telegram_chat_id,r.target_type,r.contact_id,r.group_id
     FROM message_delivery_logs d
     JOIN message_campaign_recipients r ON r.id=d.campaign_recipient_id
     LEFT JOIN client_languages l ON r.target_type='PRIVATE' AND l.telegram_id=r.telegram_chat_id
     WHERE d.schedule_id=? AND (
       d.status='PENDING' OR (d.status='FAILED' AND d.next_retry_at IS NOT NULL AND d.next_retry_at<=UTC_TIMESTAMP())
     )
     ORDER BY d.id`,[scheduleId]
  );
  const stop=()=>isStopped()||budget.blocked();
  async function deliver(delivery){
    if(!await budget.reserve(Math.max(1,campaign.photos.length),isStopped))return;
    const [[current]]=await pool.execute(
      'SELECT c.status FROM message_campaigns c JOIN message_campaign_schedules s ON c.id=s.campaign_id WHERE s.id=?',[scheduleId]);
    if(!['SCHEDULED','RUNNING'].includes(current?.status) && !(current?.status==='PAUSED' && delivery.status==='PENDING'))return;
    const attempt=Number(delivery.attempt_count)+1;
    const [claim]=await pool.execute(
      `UPDATE message_delivery_logs SET status='SENDING',attempt_count=?,last_error=NULL
       WHERE id=? AND (status='PENDING' OR (status='FAILED' AND next_retry_at<=UTC_TIMESTAMP()))`,
      [attempt,delivery.id]
    );
    if(!claim.affectedRows) return;
    let submitted=false;
    try {
      if(delivery.target_type==='PRIVATE') {
        const [[consent]]=await pool.execute(
          `SELECT 1 AS allowed FROM telegram_contacts c
           WHERE c.id=? AND ${eligibleForAnnouncements} LIMIT 1`,
          [delivery.contact_id]
        );
        if(!consent) {
          await pool.execute("UPDATE message_delivery_logs SET status='SKIPPED',next_retry_at=NULL,last_error='Announcements disabled or contact blocked' WHERE id=? AND status='SENDING'",[delivery.id]);
          return;
        }
      }
      if(delivery.target_type==='GROUP'){
        const [[allowed]]=await pool.execute(
          'SELECT g.id FROM telegram_groups g JOIN telegram_group_settings s ON g.id=s.group_id WHERE g.id=? AND g.telegram_chat_id=? AND g.is_active=1 AND s.announcements_enabled=1',
          [delivery.group_id,delivery.telegram_chat_id]);
        if(!allowed){
          await pool.execute("UPDATE message_delivery_logs SET status='SKIPPED',next_retry_at=NULL WHERE id=?",[delivery.id]);
          return;
        }
      }
      const [[latest]]=await pool.execute('SELECT status FROM message_campaigns WHERE id=?',[campaign.id]);
      if(stop() || latest?.status==='CANCELLED' ||
          (delivery.status==='FAILED' && latest?.status==='PAUSED')){
        await pool.execute("UPDATE message_delivery_logs SET status=?,attempt_count=attempt_count-1 WHERE id=? AND status='SENDING'",[delivery.status,delivery.id]);
        return;
      }
      submitted=true;
      const localized=delivery.lang==='en' && campaign.message_en
        ? {...campaign,message_text:campaign.message_en} : campaign;
      const response=await sendCampaign(bot.telegram,String(delivery.telegram_chat_id),localized);
      const sent=Array.isArray(response)?response:[response];
      await pool.execute(
        `UPDATE message_delivery_logs SET status='SENT',telegram_message_id=?,sent_at=UTC_TIMESTAMP(),
          next_retry_at=NULL,last_error=NULL WHERE id=? AND status='SENDING'`,
        [sent[0].message_id,delivery.id]
      );
      for(const [index,photo] of campaign.photos.entries()){
        const fileId=sent[index]?.photo?.at(-1)?.file_id;
        if(!fileId||photo.telegram_file_id)continue;
        photo.telegram_file_id=fileId;
        await pool.execute('UPDATE campaign_photos SET telegram_file_id=? WHERE campaign_id=? AND slot=?',[fileId,campaign.id,photo.slot])
          .catch(()=>console.warn('Không lưu được mã ảnh cho chiến dịch',campaign.id));
      }
    } catch(error) {
      // Never automatically repeat a request with an unknown Telegram outcome.
      if(error?.response?.error_code===429)budget.pause(Number(error.response.parameters?.retry_after)||1);
      const delay=attempt<MAX_ATTEMPTS && (!submitted||error?.response?.error_code===429)
        ? retryDelay(error,attempt) ?? (error?.response?.error_code===429?1000:null) : null;
      await pool.execute(
        `UPDATE message_delivery_logs SET status='FAILED',next_retry_at=?,
          last_error=? WHERE id=? AND status='SENDING'`,
        [delay ? new Date(Date.now()+delay).toISOString().slice(0,19).replace('T',' ') : null,
         String(error?.description || error?.message || 'Telegram send failed').slice(0,4000),delivery.id]
      );
    }
  }
  // Upload a new album once, then reuse Telegram file IDs across the workers.
  if(deliveries.length && campaign.photos.some(photo=>!photo.telegram_file_id) && !stop())
    await deliver(deliveries.shift());
  await broadcast(deliveries,deliver,stop);

  const [[remaining]]=await pool.execute(
    `SELECT
      SUM(status IN ('PENDING','SENDING')) AS open_count,
      SUM(status='FAILED' AND next_retry_at IS NOT NULL) AS retry_count,
      MIN(next_retry_at) AS next_retry
     FROM message_delivery_logs WHERE schedule_id=?`,[scheduleId]
  );
  if(!Number(remaining.open_count || 0) && !Number(remaining.retry_count || 0)) {
    await pool.execute(
      `UPDATE message_campaign_schedules SET status='COMPLETED',completed_at=UTC_TIMESTAMP()
       WHERE id=? AND status='PROCESSING'`,[scheduleId]
    );
  }
}

async function finalizeCampaigns() {
  await pool.execute(
    `UPDATE message_campaigns c SET c.status='COMPLETED',c.completed_at=UTC_TIMESTAMP()
     WHERE c.status IN ('SCHEDULED','RUNNING')
       AND NOT EXISTS(SELECT 1 FROM message_campaign_schedules s
         WHERE s.campaign_id=c.id AND s.status IN ('PENDING','PROCESSING'))`
  );
}

export function startCampaignScheduler(bot,guard=async()=>{}) {
  let stopped=false;
  let running=false;
  let timer;
  async function tick() {
    if(stopped || running) return;
    running=true;
    try {
      await guard();
      await markMissedSchedules();
      await claimDueSchedules();
      const [processing]=await pool.execute(
        `SELECT s.id FROM message_campaign_schedules s JOIN message_campaigns c ON c.id=s.campaign_id
         WHERE s.status='PROCESSING' ORDER BY s.scheduled_at,s.id LIMIT 20`
      );
      for(const row of processing){if(stopped)break;await guard();await processSchedule(bot,row.id,()=>stopped)}
      await finalizeCampaigns();
    } catch(error) {
      console.error('Campaign scheduler tick failed:',error);
    } finally {
      running=false;
      if(!stopped) timer=setTimeout(tick,POLL_MS);
    }
  }
  tick();
  return async ()=>{stopped=true;clearTimeout(timer);while(running)await sleep(50);};
}

// An interrupted SENDING request has an ambiguous Telegram outcome. Never auto-send it
// again: mark it terminally failed to avoid duplicate marketing messages.
export async function recoverInterruptedDeliveries() {
  const [result]=await pool.execute(
    `UPDATE message_delivery_logs SET status='FAILED',next_retry_at=NULL,
      last_error='Interrupted while sending; outcome unknown, not retried to avoid duplicates'
     WHERE status='SENDING'`
  );
  if(result.affectedRows) console.warn('Campaign deliveries requiring manual review:',result.affectedRows);
}
