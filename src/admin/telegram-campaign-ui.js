import { Markup } from 'telegraf';
import {
  createCampaignDraft,
  activateCampaign,
  updateCampaignStatus,
  listCampaigns,
  getCampaignReport,
  getCampaignActivationPreview
} from '../services/message-campaign.service.js';
import { listTelegramGroups, setTelegramGroupSetting } from '../services/telegram-group.service.js';

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

export function registerTelegramCampaignUi({
  adminBot,
  renderScreen,
  fail,
  setFlow,
  getFlow,
  clearFlow
}) {
  async function showGroups(ctx) {
    const groups = await listTelegramGroups();
    const rows = groups.map(group => [
      Markup.button.callback(
        (Number(group.announcements_enabled) ? '🟢 ' : '⚪ ') +
          String(group.title || 'Nhóm không tên').slice(0, 42) + ' · #' + group.id,
        'admin:group:' + group.id
      )
    ]);
    rows.push([Markup.button.callback('🔄 Làm mới', 'admin:groups')]);
    rows.push([Markup.button.callback('⬅️ Bảng điều khiển', 'admin:home')]);
    return renderScreen(
      ctx,
      '👥 NHÓM TELEGRAM ĐANG KẾT NỐI\nTổng số nhóm hoạt động: ' + groups.length +
        '\n\n🟢 Đang cho phép nhận chiến dịch · ⚪ Đang chặn nhận chiến dịch' +
        '\nChọn một nhóm để cấu hình.' +
        (groups.length ? '' : '\n\nChưa có nhóm. Hãy thêm Member Bot vào nhóm thử nghiệm; bot sẽ tự ghi nhận khi được thêm.'),
      Markup.inlineKeyboard(rows)
    );
  }

  async function showGroup(ctx, groupId) {
    const group = (await listTelegramGroups()).find(item => Number(item.id) === Number(groupId));
    if (!group) {
      return renderScreen(ctx, 'Không tìm thấy nhóm đang hoạt động. Hãy làm mới danh sách.', Markup.inlineKeyboard([
        [Markup.button.callback('⬅️ Danh sách nhóm', 'admin:groups')]
      ]));
    }
    const welcome = Number(group.welcome_enabled) === 1;
    const announcements = Number(group.announcements_enabled) === 1;
    const message =
      '👥 CẤU HÌNH NHÓM #' + group.id + '\n' +
      'Tên: ' + group.title + '\n' +
      'Loại: ' + group.chat_type + '\n' +
      'Telegram Chat ID: ' + group.telegram_chat_id + '\n' +
      'Username: ' + (group.username ? '@' + group.username : 'Nhóm riêng tư / không có username') + '\n\n' +
      'Lời chào thành viên mới: ' + (welcome ? 'ĐANG BẬT' : 'ĐANG TẮT') + '\n' +
      'Nhận chiến dịch gửi tin: ' + (announcements ? 'ĐANG CHO PHÉP' : 'ĐANG CHẶN');
    return renderScreen(ctx, message, Markup.inlineKeyboard([
      [Markup.button.callback(welcome ? '🔕 Tắt lời chào' : '👋 Bật lời chào', 'admin:group:toggle:welcome:' + group.id)],
      [Markup.button.callback(announcements ? '🚫 Chặn chiến dịch' : '📣 Cho phép chiến dịch', 'admin:group:toggle:announcements:' + group.id)],
      [Markup.button.callback('🔄 Làm mới', 'admin:group:' + group.id)],
      [Markup.button.callback('⬅️ Danh sách nhóm', 'admin:groups')],
      [Markup.button.callback('🏠 Bảng điều khiển', 'admin:home')]
    ]));
  }

  async function showCampaigns(ctx) {
    const campaigns = await listCampaigns(30);
    const rows = campaigns.map(campaign => [
      Markup.button.callback(
        '#' + campaign.id + ' · ' + String(campaign.name).slice(0, 40) + ' · ' + campaign.status,
        'admin:campaign:' + campaign.id
      )
    ]);
    rows.unshift([Markup.button.callback('➕ Tạo chiến dịch mới', 'admin:campaign:create')]);
    rows.push([Markup.button.callback('🔄 Làm mới', 'admin:campaigns')]);
    rows.push([Markup.button.callback('⬅️ Bảng điều khiển', 'admin:home')]);
    const summary = campaigns.map(item =>
      '#' + item.id + ' · ' + item.name + ' · ' + item.status +
      ' · ' + item.recipient_count + ' người nhận · ' + item.schedule_count + ' lượt gửi'
    ).join('\n');
    return renderScreen(
      ctx,
      '📣 CHIẾN DỊCH GỬI TIN\nTối đa 30 chiến dịch gần nhất. Chọn một chiến dịch để xem chi tiết.\n\n' +
        (summary.slice(0,3500) || 'Chưa có chiến dịch nào.'),
      Markup.inlineKeyboard(rows)
    );
  }

  async function showCampaign(ctx, campaignId) {
    const campaign = (await listCampaigns(100)).find(item => Number(item.id) === Number(campaignId));
    if (!campaign) {
      return renderScreen(ctx, 'Không tìm thấy chiến dịch. Hãy làm mới danh sách.', Markup.inlineKeyboard([
        [Markup.button.callback('⬅️ Danh sách chiến dịch', 'admin:campaigns')]
      ]));
    }
    const message =
      '📣 CHIẾN DỊCH #' + campaign.id + '\n' +
      'Tên: ' + campaign.name + '\n' +
      'Trạng thái: ' + campaign.status + '\n' +
      'Lịch: ' + campaign.schedule_type + '\n' +
      'Thời gian: ' + String(campaign.start_date).slice(0, 10) + ' → ' + String(campaign.end_date).slice(0, 10) + '\n' +
      'Giờ gửi: ' + String(campaign.send_time).slice(0, 5) + ' (' + campaign.timezone + ')\n' +
      'Người nhận đã cấu hình: ' + campaign.recipient_count + '\n' +
      'Số lượt gửi: ' + campaign.schedule_count + '\nẢnh: '+campaign.photo_count+'\n'+campaign.message_text.slice(0,1300)+
      (campaign.message_en?'\n\nEnglish\n'+campaign.message_en.slice(0,1300):'');
    const rows = [
      [Markup.button.callback('📊 Báo cáo gửi tin', 'admin:campaign:report:' + campaign.id)]
    ];
    if (campaign.status === 'DRAFT') {
      rows.push([Markup.button.callback('🚀 Chọn người nhận & kích hoạt', 'admin:campaign:activate:' + campaign.id)]);
    } else if (campaign.status === 'PAUSED') {
      rows.push([Markup.button.callback('▶️ Tiếp tục chiến dịch', 'admin:campaign:status:' + campaign.id + ':SCHEDULED')]);
      rows.push([Markup.button.callback('🛑 Hủy chiến dịch', 'admin:campaign:status:' + campaign.id + ':CANCELLED')]);
    } else if (['SCHEDULED', 'RUNNING'].includes(campaign.status)) {
      rows.push([Markup.button.callback('⏸ Tạm dừng chiến dịch', 'admin:campaign:status:' + campaign.id + ':PAUSED')]);
      rows.push([Markup.button.callback('🛑 Hủy chiến dịch', 'admin:campaign:status:' + campaign.id + ':CANCELLED')]);
    }
    rows.push([Markup.button.callback('🔄 Làm mới', 'admin:campaign:' + campaign.id)]);
    rows.push([Markup.button.callback('⬅️ Danh sách chiến dịch', 'admin:campaigns')]);
    return renderScreen(ctx, message, Markup.inlineKeyboard(rows));
  }

  async function showActivationGroups(ctx, campaignId) {
    const flow = getFlow(ctx.from.id);
    if (!flow || flow.step !== 'campaign-activate-groups' || Number(flow.campaignId) !== Number(campaignId)) {
      return renderScreen(ctx, 'Phiên chọn người nhận đã hết. Hãy mở lại chiến dịch.', Markup.inlineKeyboard([
        [Markup.button.callback('⬅️ Chiến dịch', 'admin:campaign:' + campaignId)]
      ]));
    }
    const groups = await listTelegramGroups();
    const eligibleGroups = groups.filter(group => Number(group.announcements_enabled) === 1);
    const blockedGroups = groups.length - eligibleGroups.length;
    const selected = new Set(flow.groupIds || []);
    const rows = eligibleGroups.map(group => [
      Markup.button.callback(
        (selected.has(Number(group.id)) ? '☑️ ' : '⬜ ') + String(group.title).slice(0, 42),
        'admin:campaign:recipient:group:' + group.id
      )
    ]);
    rows.push([Markup.button.callback(
      flow.includeConsentedPrivate ? '☑️ Khách chưa tắt thông báo' : '⬜ Khách chưa tắt thông báo',
      'admin:campaign:recipient:private'
    )]);
    rows.push([Markup.button.callback('➡️ Xem trước người nhận', 'admin:campaign:activate:preview:' + campaignId)]);
    rows.push([Markup.button.callback('❌ Hủy', 'admin:campaign:activate:cancel')]);
    const selectedNames = eligibleGroups.filter(group => selected.has(Number(group.id))).map(group => group.title);
    return renderScreen(
      ctx,
      '🚀 CHỌN NGƯỜI NHẬN · CHIẾN DỊCH #' + campaignId +
        '\n\nNhóm đã chọn: ' + (selectedNames.join(', ') || 'Chưa chọn') +
        '\nKhách riêng tư: ' + (flow.includeConsentedPrivate ? 'Có, trừ khách đã tắt thông báo' : 'Không') +
        '\n\nNhóm đủ điều kiện: ' + eligibleGroups.length + ' · Đang chặn nhận chiến dịch: ' + blockedGroups + '. Nhóm bị chặn không thể được chọn.',
      Markup.inlineKeyboard(rows)
    );
  }

  adminBot.action('admin:groups', async ctx => {
    await ctx.answerCbQuery();
    try { await showGroups(ctx); } catch (error) { await fail(ctx, error); }
  });
  adminBot.action(/^admin:group:(\d+)$/, async ctx => {
    await ctx.answerCbQuery();
    try { await showGroup(ctx, Number(ctx.match[1])); } catch (error) { await fail(ctx, error); }
  });
  adminBot.action(/^admin:group:toggle:(welcome|announcements):(\d+)$/, async ctx => {
    await ctx.answerCbQuery();
    try {
      const groupId = Number(ctx.match[2]);
      const group = (await listTelegramGroups()).find(item => Number(item.id) === groupId);
      if (!group) throw new Error('Không tìm thấy nhóm đang hoạt động.');
      const setting = ctx.match[1];
      const enabled = setting === 'welcome'
        ? !Number(group.welcome_enabled)
        : !Number(group.announcements_enabled);
      await setTelegramGroupSetting(groupId, setting, enabled);
      await showGroup(ctx, groupId);
    } catch (error) { await fail(ctx, error); }
  });

  adminBot.action('admin:campaigns', async ctx => {
    await ctx.answerCbQuery();
    try { await showCampaigns(ctx); } catch (error) { await fail(ctx, error); }
  });
  adminBot.action(/^admin:campaign:(\d+)$/, async ctx => {
    await ctx.answerCbQuery();
    try { await showCampaign(ctx, Number(ctx.match[1])); } catch (error) { await fail(ctx, error); }
  });
  adminBot.action(/^admin:campaign:report:(\d+)$/, async ctx => {
    await ctx.answerCbQuery();
    try {
      const report = await getCampaignReport(Number(ctx.match[1]));
      const scheduleLabels = {PENDING:'Chờ gửi',PROCESSING:'Đang xử lý',COMPLETED:'Hoàn tất đợt gửi',MISSED:'Bỏ lỡ lịch gửi',CANCELLED:'Đã hủy',FAILED:'Thất bại'};
      const deliveryLabels = {PENDING:'Chờ gửi',SENDING:'Đang gửi',SENT:'Gửi thành công',FAILED:'Gửi thất bại',SKIPPED:'Đã bỏ qua'};
      const lines = [
        'Người nhận: ' + report.recipientCount,
        'Số đợt gửi: ' + report.occurrenceCount,
        'Tổng số tin dự kiến: ' + report.expectedMessages,
        'Đã gửi thành công: ' + (report.deliveries.find(item=>item.status==='SENT')?.total || 0),
        'Gửi thất bại: ' + (report.deliveries.find(item=>item.status==='FAILED')?.total || 0),
        'Đang chờ: ' + (report.deliveries.find(item=>item.status==='PENDING')?.total || 0),
        ...report.schedules.map(item => 'Lịch ' + (scheduleLabels[item.status] || item.status) + ': ' + item.total),
        ...report.deliveries.map(item => 'Người nhận ' + (deliveryLabels[item.status] || item.status) + ': ' + item.total)
      ];
      const dateText = value => value ? new Date(String(value).replace(' ','T')+'Z').toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}) : 'Không có';
      const occurrenceLines = report.occurrences.map(item =>
        '• ' + dateText(item.scheduled_at) + ' · ' + (scheduleLabels[item.status] || item.status) +
        ' · Thành công: ' + (item.sent_count || 0) +
        ' · Thất bại: ' + (item.failed_count || 0) +
        ' · Chờ: ' + (item.pending_count || 0) +
        (item.missed_reason ? ' · ' + item.missed_reason : '')
      );
      const failedLines = report.failedDeliveries.map(item =>
        '• Chat ' + item.telegram_chat_id + ' · lần thử ' + item.attempt_count +
        ' · retry: ' + (item.next_retry_at ? dateText(item.next_retry_at) : 'Hết lượt / không tự retry') +
        ' · ' + (item.last_error || 'Không có mô tả lỗi')
      );
      const shortList=items=>{
        const body=items.join('\n');
        return body.length<=1300?body:body.slice(0,1300)+'… (đã rút gọn)';
      };
      const nextText = report.nextScheduledAt ? dateText(report.nextScheduledAt) : 'Không còn lịch chờ';
      await renderScreen(
        ctx,
        '📊 BÁO CÁO CHIẾN DỊCH #' + ctx.match[1] + ' · ' + report.campaign.name +
          '\nTrạng thái: ' + report.campaign.status +
          '\nLịch tiếp theo: ' + nextText +
          '\n\n' + lines.join('\n') +
          '\n\nCHI TIẾT TỪNG ĐỢT:\n' + (shortList(occurrenceLines) || 'Chưa có lịch gửi.') +
          '\n\nCHI TIẾT GỬI THẤT BẠI:\n' + (shortList(failedLines) || 'Không có tin thất bại.'),
        Markup.inlineKeyboard([
          [Markup.button.callback('⬅️ Chi tiết chiến dịch', 'admin:campaign:' + ctx.match[1])],
          [Markup.button.callback('📋 Danh sách chiến dịch', 'admin:campaigns')]
        ])
      );
    } catch (error) { await fail(ctx, error); }
  });

  adminBot.action('admin:campaign:create', async ctx => {
    await ctx.answerCbQuery();
    setFlow(ctx.from.id, { step: 'campaign-name', data: {} });
    await renderScreen(ctx, '➕ TẠO CHIẾN DỊCH\nNhập tên chiến dịch (tối đa 160 ký tự):', Markup.inlineKeyboard([
      [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
    ]));
  });
  adminBot.action('admin:campaign:create:cancel', async ctx => {
    await ctx.answerCbQuery('Đã hủy');
    clearFlow(ctx.from.id);
    await showCampaigns(ctx);
  });
  adminBot.action('admin:campaign:create:interval', async ctx => {
    await ctx.answerCbQuery();
    const flow = getFlow(ctx.from.id);
    if (!flow || flow.step !== 'campaign-schedule-type') return ctx.reply('Phiên tạo chiến dịch đã hết.');
    setFlow(ctx.from.id, { ...flow, step: 'campaign-interval-days' });
    await ctx.reply('Nhập chu kỳ lặp lại theo số ngày (ví dụ: 7):', Markup.inlineKeyboard([
      [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
    ]));
  });
  adminBot.action('admin:campaign:create:fixed', async ctx => {
    await ctx.answerCbQuery();
    const flow = getFlow(ctx.from.id);
    if (!flow || flow.step !== 'campaign-schedule-type') return ctx.reply('Phiên tạo chiến dịch đã hết.');
    setFlow(ctx.from.id, { ...flow, step: 'campaign-fixed-dates' });
    await ctx.reply('Nhập các ngày gửi, định dạng YYYY-MM-DD, phân cách bằng dấu phẩy:', Markup.inlineKeyboard([
      [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
    ]));
  });
  adminBot.action('admin:campaign:create:save', async ctx => {
    await ctx.answerCbQuery('Đang lưu bản nháp...');
    const flow = getFlow(ctx.from.id);
    if (!flow || flow.step !== 'campaign-review') return ctx.reply('Phiên tạo chiến dịch đã hết. Hãy tạo lại.');
    try {
      const result = await createCampaignDraft({
        ...flow.data,
        sendTime: flow.data.sendTime + ':00',
        timezone: 'Asia/Ho_Chi_Minh'
      }, ctx.from.id);
      clearFlow(ctx.from.id);
      await showCampaign(ctx, result.id);
    } catch (error) { await fail(ctx, error); }
  });

  adminBot.action(/^admin:campaign:activate:(\d+)$/, async ctx => {
    await ctx.answerCbQuery();
    try {
      const groups = await listTelegramGroups();
      setFlow(ctx.from.id, {
        step: 'campaign-activate-groups',
        campaignId: Number(ctx.match[1]),
        groupIds: [],
        includeConsentedPrivate: false
      });
      await showActivationGroups(ctx, Number(ctx.match[1]));
    } catch (error) { await fail(ctx, error); }
  });
  adminBot.action(/^admin:campaign:recipient:group:(\d+)$/, async ctx => {
    await ctx.answerCbQuery();
    const flow = getFlow(ctx.from.id);
    if (!flow || flow.step !== 'campaign-activate-groups') return ctx.reply('Phiên chọn người nhận đã hết.');
    const id = Number(ctx.match[1]);
    const ids = new Set(flow.groupIds || []);
    if (ids.has(id)) ids.delete(id); else ids.add(id);
    setFlow(ctx.from.id, { ...flow, groupIds: [...ids] });
    return showActivationGroups(ctx, flow.campaignId);
  });
  adminBot.action('admin:campaign:recipient:private', async ctx => {
    await ctx.answerCbQuery();
    const flow = getFlow(ctx.from.id);
    if (!flow || flow.step !== 'campaign-activate-groups') return ctx.reply('Phiên chọn người nhận đã hết.');
    setFlow(ctx.from.id, { ...flow, includeConsentedPrivate: !flow.includeConsentedPrivate });
    return showActivationGroups(ctx, flow.campaignId);
  });
  adminBot.action(/^admin:campaign:activate:preview:(\d+)$/, async ctx => {
    await ctx.answerCbQuery();
    const flow = getFlow(ctx.from.id);
    if (!flow || flow.step !== 'campaign-activate-groups') return ctx.reply('Phiên chọn người nhận đã hết.');
    try {
      const preview = await getCampaignActivationPreview(Number(ctx.match[1]), {
        groupIds: flow.groupIds,
        includeConsentedPrivate: flow.includeConsentedPrivate
      });
      if (!preview.recipientCount) throw new Error('Chưa chọn người nhận hợp lệ.');
      setFlow(ctx.from.id, { ...flow, expectedCount:preview.recipientCount, step: 'campaign-activate-confirm' });
      const groupLines = preview.groups.map(group => '• ' + group.title).join('\n') || 'Không chọn nhóm';
      return renderScreen(
        ctx,
        '⚠️ XÁC NHẬN KÍCH HOẠT CHIẾN DỊCH #' + ctx.match[1] +
          '\n\nNhóm nhận tin:\n' + groupLines +
          '\n\nKhách nhận thông báo riêng: ' + preview.privateCount +
          '\nTổng người nhận: ' + preview.recipientCount +
          '\nSố đợt gửi: ' + preview.occurrenceCount +
          '\nTổng số tin dự kiến: ' + preview.expectedMessages +
          '\nLịch gửi đầu tiên: ' + (preview.firstScheduledAt ? preview.firstScheduledAt.toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}) : 'Không có') +
          '\nMúi giờ: Asia/Ho_Chi_Minh' +
          '\n\nSau khi xác nhận, chiến dịch sẽ được đưa vào lịch gửi. Bot có thể gửi tin thật đến các đối tượng đã chọn.',
        Markup.inlineKeyboard([
          [Markup.button.callback('🚀 XÁC NHẬN KÍCH HOẠT', 'admin:campaign:activate:confirm:' + ctx.match[1])],
          [Markup.button.callback('⬅️ Chọn lại người nhận', 'admin:campaign:activate:back:' + ctx.match[1])],
          [Markup.button.callback('❌ Hủy', 'admin:campaign:activate:cancel')]
        ])
      );
    } catch (error) { await fail(ctx, error); }
  });
  adminBot.action(/^admin:campaign:activate:back:(\d+)$/, async ctx => {
    await ctx.answerCbQuery();
    const flow = getFlow(ctx.from.id);
    if (!flow || Number(flow.campaignId)!==Number(ctx.match[1]) || flow.step !== 'campaign-activate-confirm') return ctx.reply('Phiên chọn người nhận đã hết.');
    setFlow(ctx.from.id, { ...flow, step: 'campaign-activate-groups' });
    return showActivationGroups(ctx, Number(ctx.match[1]));
  });
  adminBot.action(/^admin:campaign:activate:confirm:(\d+)$/, async ctx => {
    await ctx.answerCbQuery('Đang kích hoạt...');
    const flow = getFlow(ctx.from.id);
    if (!flow || Number(flow.campaignId)!==Number(ctx.match[1]) || flow.step !== 'campaign-activate-confirm') return ctx.reply('Phiên xác nhận đã hết.');
    try {
      const preview = await getCampaignActivationPreview(Number(ctx.match[1]), {
        groupIds: flow.groupIds,
        includeConsentedPrivate: flow.includeConsentedPrivate
      });
      if (!preview.recipientCount) throw new Error('Không còn người nhận hợp lệ.');
      const result = await activateCampaign(Number(ctx.match[1]), {
        expectedCount:flow.expectedCount,
        groupIds: flow.groupIds,
        includeConsentedPrivate: flow.includeConsentedPrivate
      }, ctx.from.id);
      clearFlow(ctx.from.id);
      return renderScreen(
        ctx,
        '🚀 ĐÃ KÍCH HOẠT CHIẾN DỊCH #' + ctx.match[1] +
          '\nNgười nhận: ' + result.recipientCount +
          '\nLượt gửi: ' + result.occurrenceCount +
          '\nLịch quá 60 giây sẽ bị bỏ qua, không gửi bù.',
        Markup.inlineKeyboard([
          [Markup.button.callback('📊 Xem báo cáo', 'admin:campaign:report:' + ctx.match[1])],
          [Markup.button.callback('⬅️ Chi tiết chiến dịch', 'admin:campaign:' + ctx.match[1])]
        ])
      );
    } catch (error) { await fail(ctx, error); }
  });
  adminBot.action('admin:campaign:activate:cancel', async ctx => {
    await ctx.answerCbQuery('Đã hủy');
    clearFlow(ctx.from.id);
    await showCampaigns(ctx);
  });

  adminBot.action(/^admin:campaign:status:(\d+):(PAUSED|SCHEDULED|CANCELLED)$/, async ctx => {
    await ctx.answerCbQuery();
    const campaignId = Number(ctx.match[1]);
    const status = ctx.match[2];
    setFlow(ctx.from.id, { step: 'campaign-status-confirm', campaignId, status });
    const labels = { PAUSED: 'tạm dừng', SCHEDULED: 'tiếp tục', CANCELLED: 'hủy' };
    return renderScreen(
      ctx,
      'Bạn có chắc muốn ' + labels[status] + ' chiến dịch #' + campaignId + '?',
      Markup.inlineKeyboard([
        [Markup.button.callback('✅ Xác nhận', 'admin:campaign:status:confirm')],
        [Markup.button.callback('❌ Không, quay lại', 'admin:campaign:status:cancel')]
      ])
    );
  });
  adminBot.action('admin:campaign:status:confirm', async ctx => {
    await ctx.answerCbQuery();
    const flow = getFlow(ctx.from.id);
    if (!flow || flow.step !== 'campaign-status-confirm') return ctx.reply('Phiên xác nhận đã hết.');
    try {
      await updateCampaignStatus(flow.campaignId, flow.status, ctx.from.id);
      clearFlow(ctx.from.id);
      await showCampaign(ctx, flow.campaignId);
    } catch (error) { await fail(ctx, error); }
  });
  adminBot.action('admin:campaign:status:cancel', async ctx => {
    await ctx.answerCbQuery('Đã hủy');
    const flow = getFlow(ctx.from.id);
    clearFlow(ctx.from.id);
    if (flow?.campaignId) return showCampaign(ctx, flow.campaignId);
    return showCampaigns(ctx);
  });

  return async function handleCampaignTextFlow(ctx, flow, value) {
    if (!flow || !flow.step.startsWith('campaign-')) return false;
    if (flow.step === 'campaign-name') {
      if (value.length > 160) {
        await ctx.reply('Tên chiến dịch tối đa 160 ký tự. Nhập lại:', Markup.inlineKeyboard([
          [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
        ]));
        return true;
      }
      setFlow(ctx.from.id, { ...flow, data: { name: value }, step: 'campaign-message' });
      await ctx.reply('Nhập nội dung tin nhắn chiến dịch:', Markup.inlineKeyboard([
        [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
      ]));
      return true;
    }
    if (flow.step === 'campaign-message') {
      setFlow(ctx.from.id, { ...flow, data: { ...flow.data, messageText: value }, step: 'campaign-start-date' });
      await ctx.reply('Nhập ngày bắt đầu (YYYY-MM-DD):', Markup.inlineKeyboard([
        [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
      ]));
      return true;
    }
    if (flow.step === 'campaign-start-date') {
      if (!validDate(value)) {
        await ctx.reply('Ngày không hợp lệ. Dùng định dạng YYYY-MM-DD:', Markup.inlineKeyboard([
          [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
        ]));
        return true;
      }
      setFlow(ctx.from.id, { ...flow, data: { ...flow.data, startDate: value }, step: 'campaign-end-date' });
      await ctx.reply('Nhập ngày kết thúc (YYYY-MM-DD):', Markup.inlineKeyboard([
        [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
      ]));
      return true;
    }
    if (flow.step === 'campaign-end-date') {
      if (!validDate(value) || value < flow.data.startDate) {
        await ctx.reply('Ngày kết thúc phải hợp lệ và không trước ngày bắt đầu. Nhập lại:', Markup.inlineKeyboard([
          [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
        ]));
        return true;
      }
      setFlow(ctx.from.id, { ...flow, data: { ...flow.data, endDate: value }, step: 'campaign-send-time' });
      await ctx.reply('Nhập giờ gửi theo giờ Việt Nam (HH:mm, ví dụ 09:30):', Markup.inlineKeyboard([
        [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
      ]));
      return true;
    }
    if (flow.step === 'campaign-send-time') {
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
        await ctx.reply('Giờ không hợp lệ. Nhập theo HH:mm (00:00–23:59):', Markup.inlineKeyboard([
          [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
        ]));
        return true;
      }
      setFlow(ctx.from.id, { ...flow, data: { ...flow.data, sendTime: value }, step: 'campaign-schedule-type' });
      await ctx.reply('Chọn kiểu lịch gửi:', Markup.inlineKeyboard([
        [Markup.button.callback('🔁 Lặp lại theo chu kỳ', 'admin:campaign:create:interval')],
        [Markup.button.callback('📅 Chọn các ngày cố định', 'admin:campaign:create:fixed')],
        [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
      ]));
      return true;
    }
    if (flow.step === 'campaign-interval-days') {
      if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 365) {
        await ctx.reply('Chu kỳ phải là số ngày từ 1 đến 365. Nhập lại:', Markup.inlineKeyboard([
          [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
        ]));
        return true;
      }
      const data = { ...flow.data, scheduleType: 'INTERVAL', intervalDays: Number(value), fixedDates: [] };
      setFlow(ctx.from.id, { ...flow, data, step: 'campaign-review' });
      await ctx.reply(
        '📋 XÁC NHẬN BẢN NHÁP\nTên: ' + data.name +
          '\nNội dung: ' + data.messageText +
          '\nThời gian: ' + data.startDate + ' → ' + data.endDate + ' · ' + data.sendTime +
          '\nLịch: Lặp lại mỗi ' + data.intervalDays + ' ngày\n\nLưu thành bản nháp?',
        Markup.inlineKeyboard([
          [Markup.button.callback('💾 Lưu bản nháp', 'admin:campaign:create:save')],
          [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
        ])
      );
      return true;
    }
    if (flow.step === 'campaign-fixed-dates') {
      const dates = [...new Set(value.split(',').map(item => item.trim()).filter(Boolean))];
      if (!dates.length || dates.some(date =>
        !validDate(date) || date < flow.data.startDate || date > flow.data.endDate
      )) {
        await ctx.reply('Ngày gửi phải hợp lệ, nằm trong khoảng bắt đầu/kết thúc và phân cách bằng dấu phẩy. Nhập lại:', Markup.inlineKeyboard([
          [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
        ]));
        return true;
      }
      const data = { ...flow.data, scheduleType: 'FIXED_DATES', fixedDates: dates, intervalDays: null };
      setFlow(ctx.from.id, { ...flow, data, step: 'campaign-review' });
      await ctx.reply(
        '📋 XÁC NHẬN BẢN NHÁP\nTên: ' + data.name +
          '\nNội dung: ' + data.messageText +
          '\nThời gian: ' + data.startDate + ' → ' + data.endDate + ' · ' + data.sendTime +
          '\nNgày gửi: ' + dates.join(', ') + '\n\nLưu thành bản nháp?',
        Markup.inlineKeyboard([
          [Markup.button.callback('💾 Lưu bản nháp', 'admin:campaign:create:save')],
          [Markup.button.callback('❌ Hủy', 'admin:campaign:create:cancel')]
        ])
      );
      return true;
    }
    return false;
  };
}
