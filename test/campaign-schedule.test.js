import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCampaignOccurrences,isMissedOccurrence,isClaimableOccurrence,
  CAMPAIGN_GRACE_WINDOW_MS
} from '../src/services/campaign-schedule.js';

test('INTERVAL creates inclusive occurrences by interval in Vietnam timezone',()=>{
  const rows=buildCampaignOccurrences({
    schedule_type:'INTERVAL',start_date:'2026-12-21',end_date:'2026-12-27',
    interval_days:1,send_time:'12:00:00',timezone:'Asia/Ho_Chi_Minh'
  });
  assert.deepEqual(rows.map(row=>row.localDate),[
    '2026-12-21','2026-12-22','2026-12-23','2026-12-24',
    '2026-12-25','2026-12-26','2026-12-27'
  ]);
  assert.equal(rows[0].scheduledAt.toISOString(),'2026-12-21T05:00:00.000Z');
});

test('FIXED_DATES keeps only selected dates and rejects out-of-window dates',()=>{
  const rows=buildCampaignOccurrences({
    schedule_type:'FIXED_DATES',start_date:'2026-12-20',end_date:'2026-12-27',
    send_time:'12:00:00',timezone:'Asia/Ho_Chi_Minh'
  },['2026-12-26','2026-12-21','2026-12-26']);
  assert.deepEqual(rows.map(row=>row.localDate),['2026-12-21','2026-12-26']);
  assert.throws(()=>buildCampaignOccurrences({
    schedule_type:'FIXED_DATES',start_date:'2026-12-20',end_date:'2026-12-27',
    send_time:'12:00:00',timezone:'Asia/Ho_Chi_Minh'
  },['2026-12-28']),/nằm ngoài/);
});

test('missed-run policy allows only the 60-second grace window',()=>{
  const scheduled=new Date('2026-12-21T05:00:00.000Z');
  assert.equal(CAMPAIGN_GRACE_WINDOW_MS,60_000);
  assert.equal(isClaimableOccurrence(scheduled,new Date('2026-12-21T05:00:59.999Z')),true);
  assert.equal(isClaimableOccurrence(scheduled,new Date('2026-12-21T05:01:00.001Z')),false);
  assert.equal(isMissedOccurrence(scheduled,new Date('2026-12-21T05:01:00.001Z')),true);
});
