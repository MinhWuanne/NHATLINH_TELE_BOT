const GRACE_WINDOW_MS = 60_000;

function parseDate(value) {
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw new Error('Ngày phải có định dạng YYYY-MM-DD.');
  const [,year,month,day] = match.map(Number);
  const date = new Date(Date.UTC(year,month-1,day));
  if (date.getUTCFullYear()!==year || date.getUTCMonth()!==month-1 || date.getUTCDate()!==day) {
    throw new Error('Ngày lịch không hợp lệ.');
  }
  return date;
}

function addDays(date,days) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate()+days);
  return next;
}

function localDateTimeToUtc(dateText,timeText,timeZone) {
  const date = parseDate(dateText);
  const time = String(timeText).slice(0,8);
  if (!/^\d{2}:\d{2}:\d{2}$/.test(time)) throw new Error('Giờ gửi phải có định dạng HH:mm:ss.');
  const [hour,minute,second] = time.split(':').map(Number);
  if (hour>23 || minute>59 || second>59) throw new Error('Giờ gửi không hợp lệ.');
  const target = Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate(),hour,minute,second);
  let guess = target;
  const formatter = new Intl.DateTimeFormat('en-CA',{
    timeZone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
  });
  for (let i=0;i<3;i++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(guess))
      .filter(part=>part.type!=='literal').map(part=>[part.type,Number(part.value)]));
    const represented = Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute,parts.second);
    const delta = target-represented;
    if (delta===0) return new Date(guess);
    guess += delta;
  }
  const verify = formatter.format(new Date(guess));
  const expected = dateText+' '+time;
  if (!verify.includes(dateText) || !verify.includes(time.slice(0,5))) {
    throw new Error('Không thể chuyển đổi giờ theo múi giờ '+timeZone+'.');
  }
  return new Date(guess);
}

export function buildCampaignOccurrences(campaign, fixedDates = []) {
  const start = parseDate(campaign.start_date);
  const end = parseDate(campaign.end_date);
  if (end < start) throw new Error('Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.');
  const timezone = campaign.timezone || 'Asia/Ho_Chi_Minh';
  let dates = [];
  if (campaign.schedule_type === 'INTERVAL') {
    const interval = Number(campaign.interval_days);
    if (!Number.isSafeInteger(interval) || interval < 1) throw new Error('Chu kỳ gửi phải là số ngày nguyên dương.');
    for (let current=start; current<=end; current=addDays(current,interval)) {
      dates.push(current.toISOString().slice(0,10));
    }
  } else if (campaign.schedule_type === 'FIXED_DATES') {
    dates = [...new Set(fixedDates.map(value=>String(value).slice(0,10)))].sort();
    if (!dates.length) throw new Error('Chiến dịch phải có ít nhất một ngày gửi cố định.');
    for (const value of dates) {
      const date = parseDate(value);
      if (date<start || date>end) throw new Error('Ngày gửi '+value+' nằm ngoài thời gian chiến dịch.');
    }
  } else {
    throw new Error('Loại lịch gửi không hợp lệ.');
  }
  return dates.map(date=>({
    localDate:date,
    scheduledAt:localDateTimeToUtc(date,campaign.send_time,timezone)
  }));
}

export function missedDeadline(scheduledAt) {
  return new Date(scheduledAt).getTime()+GRACE_WINDOW_MS;
}

export function isMissedOccurrence(scheduledAt, now = new Date()) {
  return now.getTime()>missedDeadline(scheduledAt);
}

export function isClaimableOccurrence(scheduledAt, now = new Date()) {
  const scheduled = new Date(scheduledAt).getTime();
  return now.getTime()>=scheduled && now.getTime()<=scheduled+GRACE_WINDOW_MS;
}

export const CAMPAIGN_GRACE_WINDOW_MS = GRACE_WINDOW_MS;

export function assertFirstOccurrenceIsFuture(occurrences, now = new Date()) {
  const first = occurrences[0]?.scheduledAt;
  if (!first) throw new Error('Chiến dịch chưa có lịch gửi hợp lệ.');
  if (new Date(first).getTime() <= now.getTime()) {
    throw new Error('Lịch gửi đầu tiên đã qua hoặc đang đến hạn. Hãy chỉnh ngày/giờ gửi về tương lai trước khi kích hoạt.');
  }
  return first;
}
