import {languageOf} from '../services/client-language.js';
import {pool} from '../db/pool.js';
import { Telegraf, Telegram, Markup } from 'telegraf';
import { env } from '../config/env.js';
import { approveMemberAccessRequest, getMemberAccessRequest, listMemberAccounts, searchMemberAccounts, listMemberAccessRequests, setMemberAccountActive, unbindMemberTelegram, resetMemberPassword } from '../services/member-auth.service.js';
import { requireAdmin } from '../shared/access.js';
import { adminHomeKeyboard, adminSectionKeyboard } from '../shared/keyboards.js';
import { changeInventory,findInventoryProducts,getInventoryHistory,getInventoryProduct,listInventory } from '../services/inventory.service.js';
import { createCampaignDraft,activateCampaign,updateCampaignStatus,listCampaigns,getCampaignReport } from '../services/message-campaign.service.js';
import { listTelegramGroups,setTelegramGroupSetting } from '../services/telegram-group.service.js';
import { categories,categoryAdd,categoryEdit,categoryDelete,categoryRestore,products,searchProductsPage,productAdd,productEdit,productVisibility,specsVisibility,specSet,contactGet,contactSet,auditList,auditPage,searchAdminProductsPage,adminProductFilterOptions } from '../services/admin.service.js';
export const adminBot=new Telegraf(env.adminBotToken);
const clientTelegram = new Telegram(env.clientBotToken);
adminBot.catch((error, ctx) => {
  console.error('Admin bot update failed:', error);
  return ctx.reply('❌ Đã xảy ra lỗi khi xử lý thao tác. Vui lòng thử lại.').catch(replyError => {
    console.error('Admin bot error reply failed:', replyError);
  });
});
adminBot.use(requireAdmin);
const fail=(ctx,e)=>ctx.reply('❌ '+(e.message||'Có lỗi xảy ra.'));
// Keep callback-driven navigation inside one Telegram message whenever possible.
async function renderScreen(ctx,text,keyboard){
 if(ctx.callbackQuery?.message){
  try{return await ctx.editMessageText(text,keyboard);}
  catch(e){if(String(e.description||e.message).includes('message is not modified'))return;}
 }
 return ctx.reply(text,keyboard);
}
const split=s=>s.split('|').map(x=>x.trim());
const line=p=>(p.approximate?'≈ ':'')+'#'+p.id+' · '+p.name+(p.sku?' · SKU '+p.sku:'');
function status(p){return !p||!Number(p.is_initialized)?'⚪ Chưa cập nhật tồn kho':Number(p.quantity_on_hand)>0?'🟢 Còn hàng':'🔴 Hết hàng';}
const sectionInfo = {
  accounts: ['👤 QUẢN LÝ TÀI KHOẢN MEMBER', 'Duyệt yêu cầu, tự tạo thông tin đăng nhập và khóa/mở quyền truy cập.'],
  products: ['📦 QUẢN LÝ SẢN PHẨM', 'Quản lý danh sách, thông tin và thông số kỹ thuật sản phẩm.'],
  categories: ['📂 QUẢN LÝ DANH MỤC', 'Quản lý danh mục gốc và danh mục con.'],
  inventory: ['🏬 QUẢN LÝ TỒN KHO', 'Tra cứu tồn kho, nhập, xuất, khởi tạo và điều chỉnh số lượng.'],
  import: ['📥 NHẬP DỮ LIỆU EXCEL', 'Nhập danh sách sản phẩm từ tệp .xlsx.'],
  contact: ['☎️ THÔNG TIN LIÊN HỆ', 'Thông tin hiển thị cho khách khi bấm “Xin giá sản phẩm này”.'],
  audit: ['📜 LỊCH SỬ THAO TÁC', 'Theo dõi các thay đổi do quản trị viên thực hiện.']
};
const adminHelpText = [
  '🛠 HƯỚNG DẪN NHATLINH ADMIN',
  '━━━━━━━━━━━━━━━━━━',
  'MENU VÀ LỆNH CHUNG',
  '/start — Mở bảng điều khiển.',
  '/help — Mở hướng dẫn và danh sách lệnh.',
  '/groups — Danh sách nhóm Telegram đang kết nối.',
  '/group_welcome id on|off — Bật/tắt lời chào.',
  '/group_announcements id on|off — Cho phép/chặn chiến dịch gửi vào nhóm.',
  '/campaign_report id — Báo cáo gửi tin của chiến dịch.',
  '/campaigns — Danh sách chiến dịch gửi tin.',
  '/campaign_create name|start|end|HH:mm|INTERVAL|days|message',
  '/campaign_create name|start|end|HH:mm|FIXED_DATES|date1,date2|message',
  '/campaign_activate id|group_ids|private_0_or_1',
  '/campaign_pause id | /campaign_resume id | /campaign_cancel id',
  '',
  '1. DANH MỤC',
  '/cats — Xem cây danh mục.',
  '/catadd Tên',
  '/catadd Tên|parent_id — Thêm danh mục gốc hoặc danh mục con.',
  '/catedit id Tên mới — Đổi tên danh mục.',
  '/catdelete id — Ẩn danh mục.',
  '/catrestore id — Khôi phục danh mục.',
  '',
  '2. SẢN PHẨM',
  '/products từ_khóa — Tìm sản phẩm theo từ khóa.',
  '/productadd category_id|Tên|SKU|Model|Thương_hiệu — Thêm sản phẩm.',
  '/productedit id name|sku|model|description|category|brand Giá_trị — Sửa thông tin.',
  '/productdelete id — Ẩn sản phẩm.',
  '/productrestore id — Khôi phục sản phẩm.',
  'Dùng dấu | để phân cách các trường khi thêm sản phẩm.',
  '',
  '3. THÔNG SỐ KỸ THUẬT',
  '/specset product_id|Tên|Giá_trị|Đơn_vị — Thêm/cập nhật thông số.',
  '/spechide spec_id — Ẩn thông số.',
  '/specshow spec_id — Hiện thông số.',
  '',
  '4. TỒN KHO',
  '/inventory [trang] — Xem danh sách tồn kho.',
  '/stockfind từ_khóa — Tìm sản phẩm trong kho.',
  '/stock product_id — Xem tồn kho một sản phẩm.',
  '/stockinit product_id số_lượng — Khởi tạo tồn.',
  '/stockin product_id số_lượng [ghi_chú] — Nhập kho.',
  '/stockout product_id số_lượng [ghi_chú] — Xuất kho.',
  '/stockadjust product_id số_lượng_mới [ghi_chú] — Điều chỉnh tồn.',
  '/stockhistory product_id — Xem lịch sử tồn kho.',
  '',
  '5. LIÊN HỆ VÀ NHẬT KÝ',
  '/contact — Xem thông tin liên hệ hiện tại.',
  '/contactset Tên|Điện_thoại|Email|Ghi_chú — Cập nhật liên hệ.',
  '/audit [số_lượng] — Xem lịch sử thao tác quản trị.',
  '',
  '6. THAO TÁC BẰNG MENU',
  'Có thể dùng các nút Sản phẩm, Danh mục, Tồn kho, Nhập Excel, Thông tin liên hệ, Lịch sử thao tác và Tài khoản Member trên bảng điều khiển. Nhập liệu theo hướng dẫn của bot; menu là cách khuyến nghị để tránh sai cú pháp.',
  '',
  'LƯU Ý AN TOÀN',
  'Chỉ thao tác sau khi đã xác minh đúng sản phẩm/tài khoản. Xóa sản phẩm và danh mục là ẩn dữ liệu, không phải xóa vật lý. Không gửi PIN, mật khẩu hoặc thông tin bí mật vào nhóm chat.'
].join('\n');
adminBot.command('help', ctx => ctx.reply(adminHelpText));

adminBot.command('groups', async ctx => {
  const rows=await listTelegramGroups();
  return ctx.reply('👥 NHÓM TELEGRAM ĐANG KẾT NỐI\n\n'+(rows.map(row=>'ID #'+row.id+' · '+row.title+'\nChat ID: '+row.telegram_chat_id+' · '+row.chat_type).join('\n\n')||'Chưa có nhóm. Hãy thêm Member Bot vào nhóm.'));
});


adminBot.command('group_welcome',async ctx=>{
  try{
    const [,id,value]=ctx.message.text.trim().split(/\s+/);
    if(!/^\d+$/.test(id||'')||!['on','off'].includes(value))throw new Error('Cú pháp: /group_welcome id on|off');
    await setTelegramGroupSetting(Number(id),'welcome',value==='on');
    return ctx.reply('✅ Đã '+(value==='on'?'bật':'tắt')+' lời chào cho nhóm #'+id+'.');
  }catch(error){return fail(ctx,error);}
});
adminBot.command('group_announcements',async ctx=>{
  try{
    const [,id,value]=ctx.message.text.trim().split(/\s+/);
    if(!/^\d+$/.test(id||'')||!['on','off'].includes(value))throw new Error('Cú pháp: /group_announcements id on|off');
    await setTelegramGroupSetting(Number(id),'announcements',value==='on');
    return ctx.reply('✅ Đã '+(value==='on'?'cho phép':'chặn')+' chiến dịch gửi vào nhóm #'+id+'.');
  }catch(error){return fail(ctx,error);}
});
adminBot.command('campaign_report',async ctx=>{
  try{
    const id=ctx.message.text.trim().split(/\s+/)[1];
    if(!/^\d+$/.test(id||''))throw new Error('Cú pháp: /campaign_report id');
    const report=await getCampaignReport(Number(id));
    const lines=[...report.schedules.map(x=>'Lịch '+x.status+': '+x.total),...report.deliveries.map(x=>'Người nhận '+x.status+': '+x.total)];
    return ctx.reply('📊 BÁO CÁO CHIẾN DỊCH #'+id+' · '+report.campaign.name+'\nTrạng thái: '+report.campaign.status+'\n'+(lines.join('\n')||'Chưa có dữ liệu gửi.'));
  }catch(error){return fail(ctx,error);}
});

adminBot.command('campaigns', async ctx => {
  const rows=await listCampaigns(30);
  if(!rows.length)return ctx.reply('Chưa có chiến dịch nào.');
  const body=rows.map(row=>
    '#'+row.id+' · '+row.name+'\nTrạng thái: '+row.status+' | '+row.schedule_type+
    '\nThời gian: '+String(row.start_date).slice(0,10)+' → '+String(row.end_date).slice(0,10)+
    ' lúc '+String(row.send_time).slice(0,5)+' ('+row.timezone+')'+
    '\nNgười nhận: '+row.recipient_count+' | Lượt gửi: '+row.schedule_count
  ).join('\n\n');
  return ctx.reply('📣 CHIẾN DỊCH GỬI TIN\n\n'+body);
});

adminBot.command('campaign_create', async ctx => {
  try {
    const raw=ctx.message.text.replace(/^\/campaign_create(?:@\w+)?\s*/,'');
    const fields=split(raw);
    if(fields.length<7)throw new Error('Cú pháp: /campaign_create name|start|end|HH:mm|INTERVAL|days|message hoặc FIXED_DATES|date1,date2|message.');
    const [name,startDate,endDate,sendTime,scheduleType,rule]=fields;
    const messageText=fields.slice(6).join('|');
    const time=/^\d{2}:\d{2}$/.test(sendTime)?sendTime+':00':sendTime;
    const input={
      name,startDate,endDate,sendTime:time,scheduleType,messageText,
      intervalDays:scheduleType==='INTERVAL'?Number(rule):null,
      fixedDates:scheduleType==='FIXED_DATES'?rule.split(',').map(value=>value.trim()).filter(Boolean):[]
    };
    const result=await createCampaignDraft(input,ctx.from.id);
    return ctx.reply('✅ Đã tạo chiến dịch nháp #'+result.id+' · '+name+
      '\nSố lượt gửi dự kiến: '+result.occurrenceCount+
      '\nTiếp theo: /campaign_activate '+result.id+'|group_ids|private_0_or_1'+
      '\nVí dụ: /campaign_activate '+result.id+'|1,2|1');
  } catch(error){return fail(ctx,error);}
});

adminBot.command('campaign_activate', async ctx => {
  try {
    const fields=split(ctx.message.text.replace(/^\/campaign_activate(?:@\w+)?\s*/,''));
    if(fields.length!==3)throw new Error('Cú pháp: /campaign_activate id|group_ids|private_0_or_1');
    const [id,groupText,privateFlag]=fields;
    if(!/^\d+$/.test(id) || !['0','1'].includes(privateFlag))throw new Error('ID hoặc lựa chọn người nhận không hợp lệ.');
    const groupIds=groupText?groupText.split(',').map(value=>Number(value.trim())):[];
    if(groupIds.some(value=>!Number.isSafeInteger(value)||value<=0))throw new Error('Danh sách group_ids không hợp lệ.');
    const result=await activateCampaign(Number(id),{groupIds,includeConsentedPrivate:privateFlag==='1'},ctx.from.id);
    return ctx.reply('🚀 Đã kích hoạt chiến dịch #'+id+
      '\nNgười nhận: '+result.recipientCount+
      '\nLượt gửi: '+result.occurrenceCount+
      '\nLịch quá 60 giây sẽ bị bỏ qua, không gửi bù.');
  } catch(error){return fail(ctx,error);}
});

for(const [command,status] of [['campaign_pause','PAUSED'],['campaign_resume','SCHEDULED'],['campaign_cancel','CANCELLED']]) {
  adminBot.command(command,async ctx=>{
    try {
      const id=ctx.message.text.trim().split(/\s+/)[1];
      if(!/^\d+$/.test(id||''))throw new Error('Cú pháp: /'+command+' campaign_id');
      await updateCampaignStatus(Number(id),status,ctx.from.id);
      return ctx.reply('✅ Đã cập nhật chiến dịch #'+id+' thành '+status+'.');
    } catch(error){return fail(ctx,error);}
  });
}

adminBot.start(ctx => ctx.reply('🛠 NHATLINH ADMIN\nBảng điều khiển quản trị\n\nChọn nhóm chức năng bên dưới để bắt đầu.', adminHomeKeyboard()));
adminBot.action('admin:help', async ctx => {
  await ctx.answerCbQuery();
  return renderScreen(ctx, adminHelpText, Markup.inlineKeyboard([
    [Markup.button.callback('⬅️ Bảng điều khiển', 'admin:home')]
  ]));
});
adminBot.action('admin:home', async ctx => {
  await ctx.answerCbQuery();
  try { await ctx.editMessageText('🛠 NHATLINH ADMIN\nBảng điều khiển quản trị\n\nChọn nhóm chức năng:', adminHomeKeyboard()); }
  catch { await ctx.reply('🛠 NHATLINH ADMIN\nBảng điều khiển quản trị', adminHomeKeyboard()); }
});
adminBot.action(/^admin:(products|categories|inventory|import|contact|audit)$/, async ctx => {
  await ctx.answerCbQuery();
  const key = ctx.match[1];
  const [title, description] = sectionInfo[key];
  try { await ctx.editMessageText(title+'\n'+description+'\n\nChọn thao tác:', adminSectionKeyboard(key)); }
  catch { await ctx.reply(title+'\n'+description+'\n\nChọn thao tác:', adminSectionKeyboard(key)); }
});
adminBot.action('admin:accounts', async ctx => {
  await ctx.answerCbQuery();
  const requests = await listMemberAccessRequests();
  const buttons = requests.map(x => [Markup.button.callback(
    '👤 '+([x.first_name,x.last_name].filter(Boolean).join(' ')||'Người dùng')+' · '+(x.telegram_username?'@'+x.telegram_username:'Chưa có username'),
    'admin:account:request:'+x.telegram_user_id
  )]);
  buttons.push([Markup.button.callback('📋 Danh sách tài khoản đã cấp','admin:account:list')]);
  buttons.push([Markup.button.callback('🔄 Làm mới yêu cầu','admin:accounts')]);
  buttons.push([Markup.button.callback('⬅️ Bảng điều khiển','admin:home')]);
  await renderScreen(ctx,'👤 YÊU CẦU TRUY CẬP MEMBER\nChọn đúng người dựa trên Telegram username và ID trước khi cấp tài khoản.\n\n'+(requests.length?'Yêu cầu đang chờ: '+requests.length:'Hiện không có yêu cầu chờ.'),Markup.inlineKeyboard(buttons));
});
adminBot.action(/^admin:account:request:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const telegramId=ctx.match[1];
  const request=await getMemberAccessRequest(telegramId);
  if(!request)return renderScreen(ctx,'Yêu cầu này không còn chờ cấp quyền.',Markup.inlineKeyboard([[Markup.button.callback('⬅️ Quay lại','admin:accounts')]]));
  const displayName=[request.first_name,request.last_name].filter(Boolean).join(' ') || 'Chưa cung cấp';
  const profileLine=request.telegram_username?'Username: @'+request.telegram_username:'Username: Chưa thiết lập';
  const detailKeyboard=Markup.inlineKeyboard([
    [Markup.button.callback('✅ DUYỆT & TẠO TÀI KHOẢN','admin:account:approve:'+telegramId)],
    ...(request.telegram_username?[[Markup.button.url('🔗 MỞ HỒ SƠ TELEGRAM','https://t.me/'+request.telegram_username)]]:[]),
    [Markup.button.callback('⬅️ Quay lại yêu cầu','admin:accounts')]
  ]);
  await renderScreen(ctx,'🔐 THÔNG TIN NGƯỜI YÊU CẦU TRUY CẬP\n\nTên hiển thị: '+displayName+'\n'+profileLine+'\nTelegram ID: '+request.telegram_user_id+'\nThời điểm gửi: '+new Date(request.created_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+'\n\nHãy xác minh đúng người trước khi duyệt. Khi xác nhận, hệ thống tự tạo username và mật khẩu tạm thời rồi gửi trực tiếp qua Member Bot.',detailKeyboard);
});
adminBot.action(/^admin:account:approve:(\d+)$/, async ctx => {
  await ctx.answerCbQuery('Đang tạo tài khoản...');
  const telegramId=ctx.match[1];
  try {
    const credentials=await approveMemberAccessRequest({telegramId,createdBy:ctx.from.id});
    try {
      const english=await languageOf(pool,telegramId)==='en';
      await clientTelegram.sendMessage(telegramId,
        english?'🎉 Access approved\n\nUsername: '+credentials.username+'\nTemporary password: '+credentials.password+
          '\n\nKeep these details safe. Use the button below to sign in and never share your password.':
        '🎉 TÀI KHOẢN MEMBER ĐÃ ĐƯỢC CẤP QUYỀN\n\n'+
        'Yêu cầu truy cập của bạn đã được Admin phê duyệt.\n\n'+
        '🔐 THÔNG TIN ĐĂNG NHẬP\n'+
        'Tài khoản: '+credentials.username+'\n'+
        'Mật khẩu tạm thời: '+credentials.password+'\n\n'+
        'Hãy lưu thông tin này an toàn và đăng nhập bằng nút bên dưới. Không chia sẻ mật khẩu cho người khác.',
        Markup.inlineKeyboard([
          [{ text: english?'📋 Copy username':'📋 Sao chép tài khoản', copy_text: { text: credentials.username } }],
          [{ text: english?'📋 Copy password':'📋 Sao chép mật khẩu', copy_text: { text: credentials.password } }],
          [Markup.button.callback(english?'🔐 Sign in':'🔐 ĐĂNG NHẬP','client:login')]
        ])
      );
      await renderScreen(ctx,'✅ ĐÃ CẤP TÀI KHOẢN MEMBER\n\nTên hiển thị: '+credentials.displayName+'\nUsername: '+credentials.username+'\nTelegram ID: '+telegramId+'\n\nHệ thống đã gửi thông tin đăng nhập trực tiếp đến Member Bot. Mật khẩu chỉ hiển thị trong tin nhắn gửi cho Member.',
        Markup.inlineKeyboard([[Markup.button.callback('📋 Danh sách tài khoản','admin:account:list')],[Markup.button.callback('⬅️ Yêu cầu truy cập','admin:accounts')]]));
    } catch(deliveryError) {
      console.error('Member credential delivery failed:',deliveryError);
      await renderScreen(ctx,'⚠️ Tài khoản '+credentials.username+' đã được tạo và liên kết Telegram ID '+telegramId+', nhưng không gửi được tin nhắn đến Member. Người dùng cần mở Member Bot và nhấn /start; hãy liên hệ Admin để được hỗ trợ cấp lại thông tin đăng nhập sau khi xác minh danh tính.',
        Markup.inlineKeyboard([
          [Markup.button.callback('🔁 Tạo mật khẩu mới và gửi lại','admin:account:reset:'+credentials.username)],
          [Markup.button.callback('📋 Danh sách tài khoản','admin:account:list')],
          [Markup.button.callback('⬅️ Yêu cầu truy cập','admin:accounts')]
        ]));
    }
  } catch(e) { await fail(ctx,e); }
});
adminBot.action('admin:account:list', async ctx => {
  await ctx.answerCbQuery();
  setFlow(ctx.from.id,{step:'member-account-search'});
  await ctx.reply('🔎 TÌM KIẾM TÀI KHOẢN MEMBER\nNhập username, Telegram username hoặc Telegram ID cần tìm:',Markup.inlineKeyboard([
    [Markup.button.callback('⬅️ Quản lý Member','admin:accounts')],
    [Markup.button.callback('🏠 Bảng điều khiển','admin:home')]
  ]));
});
adminBot.action(/^admin:account:open:([a-zA-Z0-9_.-]+)$/, async ctx => {
  await ctx.answerCbQuery();
  const rows=await searchMemberAccounts(ctx.match[1],1);
  const account=rows.find(x=>x.username===ctx.match[1]);
  if(!account)return renderScreen(ctx,'Không tìm thấy tài khoản. Hãy tìm kiếm lại.',Markup.inlineKeyboard([[Markup.button.callback('🔎 Tìm tài khoản','admin:account:list')]]));
  const state=Number(account.is_active)?'Đang hoạt động':'Đã khóa';
  const telegram=account.telegram_user_id||'Chưa liên kết';
  const pending=account.pending_telegram_user_id?'\nTelegram ID chờ liên kết: '+account.pending_telegram_user_id:'';
  return renderScreen(ctx,'👤 HỒ SƠ TÀI KHOẢN MEMBER\n━━━━━━━━━━━━━━━━━━\nUsername: '+account.username+'\nTrạng thái: '+state+'\nTelegram ID: '+telegram+pending+'\nTelegram username được cho phép: '+(account.allowed_telegram_username?'@'+account.allowed_telegram_username:'—')+'\nNgày tạo: '+new Date(account.created_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}),Markup.inlineKeyboard([
    [Markup.button.callback(Number(account.is_active)?'🔒 Khóa tài khoản':'🔓 Mở khóa tài khoản','admin:account:toggle:'+account.username+':'+(Number(account.is_active)?'0':'1'))],
    [Markup.button.callback('🔑 Đặt lại mật khẩu','admin:account:reset:'+account.username)],
    [Markup.button.callback('🔎 Tìm tài khoản khác','admin:account:list')],
    [Markup.button.callback('⬅️ Quản lý Member','admin:accounts')]
  ]));
});
async function sendMemberAccountSearch(ctx,query){
  const rows=await searchMemberAccounts(query,10);
  if(!rows.length)return renderScreen(ctx,'Không tìm thấy tài khoản phù hợp với: '+query+'\nHãy thử username hoặc Telegram ID khác.',Markup.inlineKeyboard([
    [Markup.button.callback('🔎 Tìm lại','admin:account:list')],
    [Markup.button.callback('⬅️ Quản lý Member','admin:accounts')]
  ]));
  const buttons=rows.map(x=>[Markup.button.callback((Number(x.is_active)?'🟢 ':'🔒 ')+x.username,'admin:account:open:'+x.username)]);
  buttons.push([Markup.button.callback('🔎 Tìm kiếm khác','admin:account:list')]);
  buttons.push([Markup.button.callback('⬅️ Quản lý Member','admin:accounts')]);
  return renderScreen(ctx,'🔎 KẾT QUẢ TÌM KIẾM MEMBER\nTừ khóa: '+query+'\nTìm thấy: '+rows.length+(rows.length===10?' (tối đa 10 kết quả hiển thị)':'')+'\nChọn tài khoản để xem hồ sơ và thao tác.',Markup.inlineKeyboard(buttons));
}

adminBot.action(/^admin:account:reset:([a-zA-Z0-9_.-]+)$/, async ctx => {
  await ctx.answerCbQuery('Đang đặt lại mật khẩu...');
  const username=ctx.match[1];
  try {
    const result=await resetMemberPassword(username,ctx.from.id);
    const english=await languageOf(pool,result.telegramId)==='en';
    await clientTelegram.sendMessage(result.telegramId,
      english?'🔐 Password reset\n\nUsername: '+username+'\nNew password: '+result.password+
        '\n\nYour previous session has been revoked. Please sign in again and keep this password private.':
      '🔐 MẬT KHẨU MEMBER ĐÃ ĐƯỢC ĐẶT LẠI\n\n'+
      'Admin đã tạo mật khẩu mới cho tài khoản: '+username+'\n'+
      'Mật khẩu mới: '+result.password+'\n\n'+
      'Phiên đăng nhập cũ đã bị thu hồi. Hãy đăng nhập lại và không chia sẻ mật khẩu cho người khác.',
      Markup.inlineKeyboard([
        [{text:english?'📋 Copy password':'📋 Sao chép mật khẩu',copy_text:{text:result.password}}],
        [Markup.button.callback(english?'🔐 Sign in':'🔐 ĐĂNG NHẬP','client:login')]
      ])
    );
    await renderScreen(ctx,'✅ Đã đặt lại mật khẩu cho '+username+' và gửi mật khẩu mới qua Member Bot. Phiên đăng nhập cũ đã bị thu hồi.',
      Markup.inlineKeyboard([[Markup.button.callback('⬅️ Danh sách tài khoản','admin:account:list')]]));
  } catch(e) { await fail(ctx,e); }
});
adminBot.action(/^admin:account:toggle:([a-zA-Z0-9_.-]+):(0|1)$/, async ctx => {
  await ctx.answerCbQuery();
  try { await setMemberAccountActive(ctx.match[1],ctx.match[2]==='1',ctx.from.id); await renderScreen(ctx,'✅ Đã cập nhật trạng thái tài khoản '+ctx.match[1]+'.',Markup.inlineKeyboard([[Markup.button.callback('📋 Danh sách tài khoản','admin:account:list')]])); }
  catch(e) { await fail(ctx,e); }
});

const categoryFlows = new Map();
const ADMIN_FLOW_TTL_MS = 30 * 60 * 1000;
const MAX_ADMIN_FLOWS = 500;
function setFlow(id, flow) {
  categoryFlows.delete(id);
  categoryFlows.set(id, { ...flow, updatedAt: Date.now() });
  while (categoryFlows.size > MAX_ADMIN_FLOWS) categoryFlows.delete(categoryFlows.keys().next().value);
}
function getFlow(id) {
  const flow = categoryFlows.get(id);
  if (!flow) return null;
  if (Date.now() - flow.updatedAt > ADMIN_FLOW_TTL_MS) {
    categoryFlows.delete(id);
    return null;
  }
  flow.updatedAt = Date.now();
  return flow;
}
const categoryMenu = (rows, includeHidden = false) => {
  const visible = rows.filter(x => includeHidden || Number(x.is_active));
  const buttons = visible.map(x => [Markup.button.callback(
    (Number(x.is_active) ? '📂 ' : '🙈 ') + '#'+x.id+' '+x.name,
    'admin:category:pick:'+x.id
  )]);
  buttons.push([Markup.button.callback('⬅️ Quay lại Danh mục', 'admin:categories')]);
  return Markup.inlineKeyboard(buttons);
};
const categoryFlowBack = () => Markup.inlineKeyboard([[Markup.button.callback('❌ Hủy thao tác', 'admin:category:cancel')]]);
adminBot.action('admin:category:add', async ctx => {
  await ctx.answerCbQuery();
  setFlow(ctx.from.id,{step:'add-mode'});
  await ctx.reply('➕ THÊM DANH MỤC\nBạn muốn tạo danh mục gốc hay danh mục con?',Markup.inlineKeyboard([
    [Markup.button.callback('📁 Danh mục gốc','admin:category:add-root')],
    [Markup.button.callback('↳ Danh mục con','admin:category:add-child')],
    [Markup.button.callback('❌ Hủy','admin:category:cancel')]
  ]));
});
adminBot.action('admin:category:add-root', async ctx => {
  await ctx.answerCbQuery();
  setFlow(ctx.from.id,{step:'add-name',parentId:null});
  await ctx.reply('Nhập tên danh mục gốc:',categoryFlowBack());
});
adminBot.action('admin:category:add-child', async ctx => {
  await ctx.answerCbQuery();
  try {
    const rows=await categories();
    const active=rows.filter(x=>Number(x.is_active));
    if(!active.length) return ctx.reply('Chưa có danh mục cha đang hoạt động.',categoryFlowBack());
    setFlow(ctx.from.id,{step:'add-parent'});
    await ctx.reply('Chọn danh mục cha:',categoryMenu(active));
  } catch(e) { await fail(ctx,e); }
});
adminBot.action(/^admin:category:parent:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  setFlow(ctx.from.id,{step:'add-name',parentId:Number(ctx.match[1])});
  await ctx.reply('Nhập tên danh mục con:',categoryFlowBack());
});
adminBot.action('admin:category:edit', async ctx => {
  await ctx.answerCbQuery();
  try {
    const rows=await categories();
    if(!rows.some(x=>Number(x.is_active))) return ctx.reply('Không có danh mục đang hoạt động.');
    setFlow(ctx.from.id,{step:'edit-pick'});
    await ctx.reply('Chọn danh mục muốn đổi tên:',categoryMenu(rows));
  } catch(e) { await fail(ctx,e); }
});
adminBot.action('admin:category:visibility', async ctx => {
  await ctx.answerCbQuery();
  try {
    const rows=await categories();
    setFlow(ctx.from.id,{step:'visibility-pick'});
    await ctx.reply('Chọn danh mục cần ẩn hoặc khôi phục:',categoryMenu(rows,true));
  } catch(e) { await fail(ctx,e); }
});
adminBot.action(/^admin:category:pick:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const id=Number(ctx.match[1]);
  const flow=getFlow(ctx.from.id);
  if(!flow) return ctx.reply('Phiên thao tác đã hết. Hãy mở lại chức năng từ menu.');
  if(flow.step==='add-parent') {
    setFlow(ctx.from.id,{step:'add-name',parentId:id});
    return ctx.reply('Nhập tên danh mục con:',categoryFlowBack());
  }
  if(flow.step==='edit-pick') {
    setFlow(ctx.from.id,{step:'edit-name',categoryId:id});
    return ctx.reply('Nhập tên mới cho danh mục #'+id+':',categoryFlowBack());
  }
  if(flow.step==='visibility-pick') {
    const row=(await categories()).find(x=>Number(x.id)===id);
    if(!row) return ctx.reply('Không tìm thấy danh mục.');
    setFlow(ctx.from.id,{step:'visibility-confirm',categoryId:id,active:Number(row.is_active)});
    const action=Number(row.is_active)?'ẩn':'khôi phục';
    return ctx.reply('Bạn xác nhận '+action+' danh mục #'+id+' '+row.name+'?',Markup.inlineKeyboard([
      [Markup.button.callback('✅ Xác nhận','admin:category:visibility-confirm')],
      [Markup.button.callback('❌ Hủy','admin:category:cancel')]
    ]));
  }
});
adminBot.action('admin:category:visibility-confirm', async ctx => {
  await ctx.answerCbQuery();
  const flow=getFlow(ctx.from.id);
  if(!flow||flow.step!=='visibility-confirm') return ctx.reply('Phiên thao tác đã hết. Hãy thực hiện lại.');
  try {
    if(flow.active) await categoryDelete(flow.categoryId,ctx.from.id);
    else await categoryRestore(flow.categoryId,ctx.from.id);
    categoryFlows.delete(ctx.from.id);
    await ctx.reply('✅ Đã '+(flow.active?'ẩn':'khôi phục')+' danh mục #'+flow.categoryId+'.',adminSectionKeyboard('categories'));
  } catch(e) { await fail(ctx,e); }
});
adminBot.action('admin:category:cancel', async ctx => {
  await ctx.answerCbQuery('Đã hủy');
  categoryFlows.delete(ctx.from.id);
  await ctx.reply('Đã hủy thao tác danh mục.',adminSectionKeyboard('categories'));
});

const adminFlowBack = () => Markup.inlineKeyboard([[Markup.button.callback('❌ Hủy thao tác','admin:flow:cancel')]]);
const PRODUCT_SEARCH_PAGE_SIZE = 5;
const productButtons = (rows, page=1, total=rows.length, mode='product') => {
 const prefix=mode==='spec'?'admin:product:spec:':'admin:product:open:';
 const buttons=rows.map(p=>{
  const label=Array.from((p.approximate?'≈ ':'')+'#'+p.id+' · '+p.name).slice(0,64).join('');
  return [Markup.button.callback(label,prefix+p.id)];
 });
 const pages=Math.max(1,Math.ceil(total/PRODUCT_SEARCH_PAGE_SIZE));const nav=[];
 if(page>1)nav.push(Markup.button.callback('⬅️ Trước','admin:product:page:'+(page-1)+':'+mode));
 nav.push(Markup.button.callback('📄 '+page+'/'+pages,'admin:product:page:'+page+':'+mode));
 if(page<pages)nav.push(Markup.button.callback('Tiếp ➡️','admin:product:page:'+(page+1)+':'+mode));
 if(nav.length)buttons.push(nav);
 buttons.push([Markup.button.callback('🔎 Tìm lại','admin:product:search'),Markup.button.callback('⬅️ Sản phẩm','admin:products')]);
 return Markup.inlineKeyboard(buttons);
};
async function sendProductSearchPage(ctx,query,page=1,mode='product',edit=false,filters={}){
 const result=mode==='product'?await searchAdminProductsPage({...filters,query},page,PRODUCT_SEARCH_PAGE_SIZE):await searchProductsPage(query,page,PRODUCT_SEARCH_PAGE_SIZE);
 const pages=result.pages??Math.max(1,Math.ceil(result.total/PRODUCT_SEARCH_PAGE_SIZE));
 if(!result.rows.length)return ctx.reply('Không còn kết quả ở trang này.',adminFlowBack());
 const heading=mode==='spec'?'🧩 CHỌN SẢN PHẨM QUẢN LÝ THÔNG SỐ':'🔎 KẾT QUẢ TÌM KIẾM';
 const filterText=mode==='product'?'\nBộ lọc: danh mục '+(filters.categoryId??'tất cả')+' · thương hiệu '+(filters.brandId??'tất cả')+' · '+({all:'mọi trạng thái',active:'đang hiển thị',hidden:'đang ẩn'}[filters.visibility||'all']):'';
 const message=heading+'\nTừ khóa: '+(query||'tất cả')+filterText+'\nTìm thấy: '+result.total+' sản phẩm · Trang '+result.page+'/'+pages;
 const keyboard=productButtons(result.rows,result.page,result.total,mode);
 if(edit){try{return await ctx.editMessageText(message,keyboard);}catch(e){if(String(e.description||e.message).includes('message is not modified'))return;throw e;}}
 return ctx.reply(message,keyboard);
}
const productDetailKeyboard = id => Markup.inlineKeyboard([
  [Markup.button.callback('✏️ Sửa tên','admin:product:field:name:'+id),Markup.button.callback('🏷 SKU','admin:product:field:sku:'+id)],
  [Markup.button.callback('🧾 Model','admin:product:field:model:'+id),Markup.button.callback('📝 Mô tả','admin:product:field:description:'+id)],
  [Markup.button.callback('📂 Đổi danh mục','admin:product:field:category:'+id),Markup.button.callback('🏢 Thương hiệu','admin:product:field:brand:'+id)],
  [Markup.button.callback('🧩 Thông số','admin:product:spec:'+id),Markup.button.callback('🙈 Ẩn / hiện','admin:product:visibility:'+id)],
  [Markup.button.callback('⬅️ Kết quả','admin:product:search')]
]);
const categoryButtons = rows => Markup.inlineKeyboard([
  ...rows.filter(x=>Number(x.is_active)).map(x=>[Markup.button.callback('#'+x.id+' · '+x.name.slice(0,48),'admin:product:category:'+x.id)]),
  [Markup.button.callback('❌ Hủy','admin:flow:cancel')]
]);
async function showProduct(ctx,id){
  const rows=await products(String(id));
  const p=rows.find(x=>Number(x.id)===Number(id));
  if(!p) return ctx.reply('Không tìm thấy sản phẩm. Hãy tìm lại trong danh sách.');
  await renderScreen(ctx,'📦 SẢN PHẨM #'+p.id+'\n'+p.name+'\nSKU: '+(p.sku||'—')+'\nModel: '+(p.model||'—')+'\nDanh mục: '+(p.category_name||'—')+'\nThương hiệu: '+(p.brand_name||'—')+'\nMô tả: '+(p.short_description||'—')+'\nTrạng thái: '+(Number(p.is_active)?'Đang hiển thị':'Đang ẩn'),productDetailKeyboard(p.id));
}
adminBot.action('admin:product:search',async ctx=>{await ctx.answerCbQuery();try{const options=await adminProductFilterOptions();const categoryText=options.categories.map(x=>'#'+x.id+' '+x.name).join(' · ')||'Chưa có';const brandText=options.brands.map(x=>'#'+x.id+' '+x.name).join(' · ')||'Chưa có';setFlow(ctx.from.id,{step:'product-search'});await ctx.reply('🔎 BỘ LỌC TÌM KIẾM SẢN PHẨM\nNhập: từ khóa | category_id hoặc - | brand_id hoặc - | all/active/hidden\nVí dụ: vợt | 12 | 4 | active\nDùng - để bỏ qua ID.\n\nDanh mục đang hoạt động:\n'+categoryText+'\n\nThương hiệu đang hoạt động:\n'+brandText,adminFlowBack());}catch(e){await fail(ctx,e);}});
adminBot.action('admin:product:add',async ctx=>{await ctx.answerCbQuery();const rows=await categories();setFlow(ctx.from.id,{step:'product-add-name',data:{}});setFlow(ctx.from.id,{step:'product-add-category'});await ctx.reply('➕ Chọn danh mục cho sản phẩm mới:',categoryButtons(rows));});
adminBot.action(/^admin:product:category:(\d+)$/,async ctx=>{await ctx.answerCbQuery();const f=getFlow(ctx.from.id);if(!f)return ctx.reply('Phiên thao tác đã hết.');if(f.step==='product-add-category'){setFlow(ctx.from.id,{step:'product-add-name',data:{categoryId:Number(ctx.match[1])}});return ctx.reply('Nhập tên sản phẩm:',adminFlowBack());}if(f.step==='product-edit-category'){try{await productEdit(f.productId,'category',ctx.match[1],ctx.from.id);categoryFlows.delete(ctx.from.id);return ctx.reply('✅ Đã đổi danh mục sản phẩm #'+f.productId+'.',adminSectionKeyboard('products'));}catch(e){return fail(ctx,e);}}return ctx.reply('Phiên thao tác không còn phù hợp.');});
adminBot.action(/^admin:product:page:(\d+):(product|spec)$/,async ctx=>{await ctx.answerCbQuery();const flow=getFlow(ctx.from.id);if(!flow||(!flow.query&&flow.step!=='product-search'))return ctx.reply('Phiên tìm kiếm đã hết. Hãy tìm lại.');const page=Number(ctx.match[1]),mode=ctx.match[2];setFlow(ctx.from.id,{...flow,page,step:mode==='spec'?'spec-product-search':'product-search'});try{await sendProductSearchPage(ctx,flow.query||'',page,mode,true,flow.filters||{});}catch(e){await fail(ctx,e);}});
adminBot.action(/^admin:product:open:(\d+)$/,async ctx=>{await ctx.answerCbQuery();try{await showProduct(ctx,Number(ctx.match[1]));}catch(e){await fail(ctx,e);}});
adminBot.action(/^admin:product:field:(name|sku|model|description|category|brand):(\d+)$/,async ctx=>{
 await ctx.answerCbQuery();const field=ctx.match[1],id=Number(ctx.match[2]);
 if(field==='category'){try{setFlow(ctx.from.id,{step:'product-edit-category',productId:id});await ctx.reply('Chọn danh mục mới:',categoryButtons(await categories()));}catch(e){await fail(ctx,e);}return;}
 setFlow(ctx.from.id,{step:'product-edit-field',productId:id,field});
 const labels={name:'tên sản phẩm',sku:'SKU (để trống nếu muốn xóa)',model:'model (để trống nếu muốn xóa)',description:'mô tả (để trống nếu muốn xóa)',brand:'thương hiệu (để trống nếu muốn xóa)'};
 await ctx.reply('Nhập '+labels[field]+':',adminFlowBack());
});
adminBot.action(/^admin:product:visibility:(\d+)$/,async ctx=>{
 await ctx.answerCbQuery();const id=Number(ctx.match[1]);
 try{const rows=await products(String(id));const p=rows.find(x=>Number(x.id)===id);if(!p)return ctx.reply('Không tìm thấy sản phẩm.');
 const active=Number(p.is_active)===1;setFlow(ctx.from.id,{step:'product-visibility-confirm',productId:id,active});
 await ctx.reply('Xác nhận '+(active?'ẩn':'khôi phục')+' sản phẩm #'+id+' '+p.name+'?',Markup.inlineKeyboard([[Markup.button.callback('✅ Xác nhận','admin:product:visibility:confirm')],[Markup.button.callback('❌ Hủy','admin:flow:cancel')]]));
 }catch(e){await fail(ctx,e);}
});
adminBot.action('admin:product:visibility:confirm',async ctx=>{await ctx.answerCbQuery();const f=getFlow(ctx.from.id);if(!f||f.step!=='product-visibility-confirm')return ctx.reply('Phiên thao tác đã hết.');try{await productVisibility(f.productId,!f.active,ctx.from.id);categoryFlows.delete(ctx.from.id);await ctx.reply('✅ Đã '+(f.active?'ẩn':'khôi phục')+' sản phẩm.',adminSectionKeyboard('products'));}catch(e){await fail(ctx,e);}});
adminBot.action('admin:product:specs',async ctx=>{await ctx.answerCbQuery();setFlow(ctx.from.id,{step:'spec-product-search'});await ctx.reply('Nhập ID hoặc tên sản phẩm cần quản lý thông số:',adminFlowBack());});
adminBot.action(/^admin:product:spec:(\d+)$/,async ctx=>{await ctx.answerCbQuery();const id=Number(ctx.match[1]);await ctx.reply('🧩 THÔNG SỐ KỸ THUẬT · SẢN PHẨM #'+id,Markup.inlineKeyboard([[Markup.button.callback('➕ Thêm / cập nhật thông số','admin:product:spec-add:'+id)],[Markup.button.callback('🙈 Ẩn thông số với khách','admin:product:spec-hide:'+id)],[Markup.button.callback('👁 Hiện thông số với khách','admin:product:spec-show:'+id)],[Markup.button.callback('⬅️ Quay lại sản phẩm','admin:product:open:'+id)]]));});
adminBot.action(/^admin:product:spec-add:(\d+)$/,async ctx=>{await ctx.answerCbQuery();setFlow(ctx.from.id,{step:'spec-add-name',productId:Number(ctx.match[1])});await ctx.reply('Nhập tên thông số kỹ thuật:',adminFlowBack());});
adminBot.action(/^admin:product:spec-(hide|show):(\d+)$/,async ctx=>{await ctx.answerCbQuery();const visible=ctx.match[1]==='show',id=Number(ctx.match[2]);try{await specsVisibility(id,visible,ctx.from.id);await ctx.reply('✅ Đã '+(visible?'hiện':'ẩn')+' thông số kỹ thuật của sản phẩm #'+id+'.');}catch(e){await fail(ctx,e);}});
adminBot.action('admin:flow:cancel',async ctx=>{await ctx.answerCbQuery('Đã hủy');categoryFlows.delete(ctx.from.id);await ctx.reply('Đã hủy thao tác.',adminHomeKeyboard());});

const inventoryProductButtons = rows => Markup.inlineKeyboard([
 ...Array.from({length:Math.ceil(rows.length/2)},(_,i)=>rows.slice(i*2,i*2+2).map(p=>Markup.button.callback((p.approximate?'≈ ':'')+'#'+p.id+' · '+p.name.slice(0,24),'admin:inventory:product:'+p.id))),
 [Markup.button.callback('⬅️ Tồn kho','admin:inventory')]
]);
async function showInventoryProduct(ctx,id){
 const p=await getInventoryProduct(id);if(!p)return renderScreen(ctx,'Không tìm thấy sản phẩm đang hoạt động.',adminFlowBack());
 const qty=p.is_initialized?String(p.quantity_on_hand):'Chưa khởi tạo';
 const reserved=p.is_initialized?String(p.quantity_reserved):'—';
 await renderScreen(ctx,'🏬 '+line(p)+'\nTồn thực tế: '+qty+'\nĐang giữ chỗ: '+reserved+'\nKhả dụng: '+(p.is_initialized?p.quantity_available:'—')+'\n'+status(p),Markup.inlineKeyboard([
 [Markup.button.callback('📥 Khởi tạo tồn','admin:inventory:do:INITIALIZE:'+id),Markup.button.callback('➕ Nhập thêm','admin:inventory:do:IN:'+id)],
 [Markup.button.callback('📤 Xuất kho','admin:inventory:do:OUT:'+id),Markup.button.callback('⚖️ Điều chỉnh','admin:inventory:do:ADJUST:'+id)],
 [Markup.button.callback('🕘 Lịch sử','admin:inventory:history:'+id)],
 [Markup.button.callback('⬅️ Tồn kho','admin:inventory')]
 ]));
}
async function sendInventoryPage(ctx,page){const r=await listInventory(page,10);const rows=[...r.rows.map(p=>[Markup.button.callback('#'+p.id+' · '+p.name.slice(0,42),'admin:inventory:product:'+p.id)])];const pages=Math.max(1,Math.ceil(r.total/r.pageSize));const nav=[];if(r.page>1)nav.push(Markup.button.callback('⬅️ Trước','admin:inventory:page:'+(r.page-1)));nav.push(Markup.button.callback(r.page+'/'+pages,'admin:inventory:list'));if(r.page<pages)nav.push(Markup.button.callback('Tiếp ➡️','admin:inventory:page:'+(r.page+1)));if(nav.length)rows.push(nav);rows.push([Markup.button.callback('⬅️ Menu tồn kho','admin:inventory')]);await renderScreen(ctx,'🏬 TỒN KHO · Trang '+r.page+'/'+pages+' · '+r.total+' sản phẩm\n'+r.rows.map(p=>'#'+p.id+' '+p.name+' · '+(p.is_initialized?p.quantity_on_hand+' cái':'Chưa khởi tạo')).join('\n'),Markup.inlineKeyboard(rows));}
adminBot.action('admin:inventory:list',async ctx=>{await ctx.answerCbQuery();try{await sendInventoryPage(ctx,1);}catch(e){await fail(ctx,e);}});
adminBot.action(/^admin:inventory:page:(\d+)$/,async ctx=>{await ctx.answerCbQuery();try{await sendInventoryPage(ctx,Number(ctx.match[1]));}catch(e){await fail(ctx,e);}});
adminBot.action('admin:inventory:search',async ctx=>{await ctx.answerCbQuery();setFlow(ctx.from.id,{step:'inventory-search'});await ctx.reply('Nhập tên, SKU, model hoặc ID sản phẩm:',adminFlowBack());});
adminBot.action('admin:inventory:in',async ctx=>{await ctx.answerCbQuery();setFlow(ctx.from.id,{step:'inventory-search-for-action',types:['INITIALIZE','IN']});await ctx.reply('Nhập tên, SKU, model hoặc ID sản phẩm:',adminFlowBack());});
adminBot.action('admin:inventory:out',async ctx=>{await ctx.answerCbQuery();setFlow(ctx.from.id,{step:'inventory-search-for-action',types:['OUT','ADJUST']});await ctx.reply('Nhập tên, SKU, model hoặc ID sản phẩm:',adminFlowBack());});
adminBot.action(/^admin:inventory:product:(\d+)$/,async ctx=>{await ctx.answerCbQuery();try{await showInventoryProduct(ctx,Number(ctx.match[1]));}catch(e){await fail(ctx,e);}});
adminBot.action(/^admin:inventory:do:(INITIALIZE|IN|OUT|ADJUST):(\d+)$/,async ctx=>{await ctx.answerCbQuery();const type=ctx.match[1],id=Number(ctx.match[2]);setFlow(ctx.from.id,{step:'inventory-quantity',type,productId:id});await ctx.reply((({INITIALIZE:'Nhập số tồn ban đầu',IN:'Nhập số lượng nhập thêm',OUT:'Nhập số lượng xuất kho',ADJUST:'Nhập số tồn thực tế mới'})[type])+':',adminFlowBack());});
adminBot.action(/^admin:inventory:history:(\d+)$/,async ctx=>{await ctx.answerCbQuery();try{const rows=await getInventoryHistory(Number(ctx.match[1]),15);await renderScreen(ctx,'🕘 LỊCH SỬ TỒN KHO\n'+(rows.map(x=>x.movement_type+' · '+(x.quantity_before??'—')+' → '+x.quantity_after+' · '+new Date(x.created_at).toLocaleString('vi-VN')+(x.note?' · '+x.note:'')).join('\n')||'Chưa có lịch sử.'),Markup.inlineKeyboard([[Markup.button.callback('⬅️ Quay lại sản phẩm','admin:inventory:product:'+Number(ctx.match[1]))],[Markup.button.callback('⬅️ Menu tồn kho','admin:inventory')]]));}catch(e){await fail(ctx,e);}});
adminBot.action('admin:contact:edit',async ctx=>{await ctx.answerCbQuery();setFlow(ctx.from.id,{step:'contact-name',data:{}});await ctx.reply('Nhập tên người liên hệ:',adminFlowBack());});
adminBot.action('admin:import:start',async ctx=>{await ctx.answerCbQuery();setFlow(ctx.from.id,{step:'await-import-file'});await ctx.reply('📥 Gửi tệp .xlsx ngay trong cuộc trò chuyện này. Bot sẽ kiểm tra và nhập worksheet đầu tiên. Ô stock trống vẫn được giữ là chưa cập nhật tồn kho.',adminFlowBack());});

adminBot.on('text', async (ctx,next) => {
 const flow=getFlow(ctx.from.id);if(!flow)return next();
 const value=ctx.message.text.trim();if(!value)return ctx.reply('Nội dung không được để trống.',adminFlowBack());
 try{
  if(flow.step==='member-account-search'){categoryFlows.delete(ctx.from.id);return sendMemberAccountSearch(ctx,value);}
  if(flow.step==='add-name'){const id=await categoryAdd(value,flow.parentId,ctx.from.id);categoryFlows.delete(ctx.from.id);return ctx.reply('✅ Đã tạo danh mục #'+id+'.',adminSectionKeyboard('categories'));}
  if(flow.step==='edit-name'){await categoryEdit(flow.categoryId,value,ctx.from.id);categoryFlows.delete(ctx.from.id);return ctx.reply('✅ Đã đổi tên danh mục #'+flow.categoryId+'.',adminSectionKeyboard('categories'));}
  if(flow.step==='product-search'||flow.step==='spec-product-search'||flow.step==='inventory-search'||flow.step==='inventory-search-for-action'){
   if(flow.step.startsWith('inventory-')){const rows=await findInventoryProducts(value,10);if(!rows.length)return ctx.reply('Không tìm thấy kết quả. Hãy thử từ khóa khác hoặc hủy.',adminFlowBack());return ctx.reply('Chọn sản phẩm (tối đa 10 kết quả phù hợp nhất):',inventoryProductButtons(rows));}
   if(flow.step==='spec-product-search'){setFlow(ctx.from.id,{step:flow.step,query:value,page:1});return sendProductSearchPage(ctx,value,1,'spec');}
   const parts=value.split('|').map(x=>x.trim());
   if(parts.length>4)return ctx.reply('Sai cú pháp lọc. Hãy xem hướng dẫn ở tin nhắn trước.',adminFlowBack());
   const [query='',cat='-',brand='-',visibility='all']=parts;
   const categoryId=cat==='-'||!cat?null:Number(cat),brandId=brand==='-'||!brand?null:Number(brand);
   if((cat!=='-'&&cat!==''&&(!Number.isSafeInteger(categoryId)||categoryId<=0))||(brand!=='-'&&brand!==''&&(!Number.isSafeInteger(brandId)||brandId<=0))||!['all','active','hidden'].includes(visibility))return ctx.reply('Bộ lọc không hợp lệ: ID phải là số nguyên dương; trạng thái là all, active hoặc hidden.',adminFlowBack());
   const filters={categoryId,brandId,visibility};
   setFlow(ctx.from.id,{step:'product-search',query,page:1,filters});
   return sendProductSearchPage(ctx,query,1,'product',false,filters);
  }
  if(flow.step==='product-add-name'){flow.data.name=value;setFlow(ctx.from.id,{...flow,step:'product-add-sku'});return ctx.reply('Nhập SKU (không có thì gửi dấu -):',adminFlowBack());}
  if(flow.step==='product-add-sku'){flow.data.sku=value==='-'?'':value;setFlow(ctx.from.id,{...flow,step:'product-add-model'});return ctx.reply('Nhập model (không có thì gửi dấu -):',adminFlowBack());}
  if(flow.step==='product-add-model'){flow.data.model=value==='-'?'':value;setFlow(ctx.from.id,{...flow,step:'product-add-brand'});return ctx.reply('Nhập thương hiệu (không có thì gửi dấu -):',adminFlowBack());}
  if(flow.step==='product-add-brand'){const d=flow.data;const id=await productAdd(d.categoryId,d.name,d.sku,d.model,value==='-'?'':value,ctx.from.id);categoryFlows.delete(ctx.from.id);return ctx.reply('✅ Đã tạo sản phẩm #'+id+'.',adminSectionKeyboard('products'));}
  if(flow.step==='product-edit-field'){await productEdit(flow.productId,flow.field,value,ctx.from.id);categoryFlows.delete(ctx.from.id);return ctx.reply('✅ Đã cập nhật sản phẩm #'+flow.productId+'.',adminSectionKeyboard('products'));}
  if(flow.step==='product-edit-category'){await productEdit(flow.productId,'category',value,ctx.from.id);categoryFlows.delete(ctx.from.id);return ctx.reply('✅ Đã đổi danh mục sản phẩm #'+flow.productId+'.',adminSectionKeyboard('products'));}
  if(flow.step==='spec-add-name'){setFlow(ctx.from.id,{...flow,step:'spec-add-value',specName:value});return ctx.reply('Nhập giá trị thông số:',adminFlowBack());}
  if(flow.step==='spec-add-value'){setFlow(ctx.from.id,{...flow,step:'spec-add-unit',specValue:value});return ctx.reply('Nhập đơn vị (không có thì gửi dấu -):',adminFlowBack());}
  if(flow.step==='spec-add-unit'){await specSet(flow.productId,flow.specName,flow.specValue,value==='-'?'':value,ctx.from.id);categoryFlows.delete(ctx.from.id);return ctx.reply('✅ Đã lưu thông số cho sản phẩm #'+flow.productId+'.',adminSectionKeyboard('products'));}
  if(flow.step==='inventory-quantity'){if(!/^\d+$/.test(value)|| (flow.type!=='ADJUST'&&Number(value)<=0))return ctx.reply(flow.type==='ADJUST'?'Số lượng phải là số nguyên không âm. Nhập lại:':'Số lượng phải là số nguyên lớn hơn 0. Nhập lại:',adminFlowBack());setFlow(ctx.from.id,{...flow,quantity:Number(value),step:'inventory-note'});return ctx.reply('Nhập ghi chú (không có thì gửi dấu -):',adminFlowBack());}
  if(flow.step==='inventory-note'){const r=await changeInventory({productId:flow.productId,type:flow.type,quantity:flow.quantity,note:value==='-'?'':value,adminTelegramId:ctx.from.id});categoryFlows.delete(ctx.from.id);return ctx.reply('✅ Đã cập nhật tồn kho\n'+line(r.product)+'\n'+(r.before===null?'Chưa khởi tạo':r.before)+' → '+r.after+' (thay đổi '+(r.delta>0?'+':'')+r.delta+')',adminSectionKeyboard('inventory'));}
  if(flow.step==='contact-name'){flow.data.name=value;setFlow(ctx.from.id,{...flow,step:'contact-phone'});return ctx.reply('Nhập số điện thoại:',adminFlowBack());}
  if(flow.step==='contact-phone'){flow.data.phone=value;setFlow(ctx.from.id,{...flow,step:'contact-email'});return ctx.reply('Nhập email (không có thì gửi dấu -):',adminFlowBack());}
  if(flow.step==='contact-email'){flow.data.email=value==='-'?'':value;setFlow(ctx.from.id,{...flow,step:'contact-note'});return ctx.reply('Nhập ghi chú (không có thì gửi dấu -):',adminFlowBack());}
  if(flow.step==='contact-note'){const r=await contactSet(flow.data.name,flow.data.phone,flow.data.email,value==='-'?'':value,ctx.from.id);categoryFlows.delete(ctx.from.id);return ctx.reply('✅ Đã lưu thông tin liên hệ: '+r.contact_name+' · '+r.phone,adminSectionKeyboard('contact'));}
  return next();
 }catch(e){if(flow.step==='inventory-note'){setFlow(ctx.from.id,{step:'inventory-quantity',type:flow.type,productId:flow.productId});return ctx.reply('❌ '+(e.message||'Không thể cập nhật tồn kho.')+'\nNhập lại số lượng:',adminFlowBack());}return ctx.reply('❌ '+(e.message||'Không thể thực hiện.')+'\nBạn có thể nhập lại hoặc hủy thao tác.',adminFlowBack());}
});
async function sendCategoryPage(ctx,page=1,edit=false){
 const rows=await categories();
 const lines=categoryTreeLines(rows);
 const pageSize=10,pages=Math.max(1,Math.ceil(lines.length/pageSize));
 const current=Math.min(Math.max(1,Number(page)||1),pages);
 const shown=lines.slice((current-1)*pageSize,current*pageSize);
 const buttons=[];
 const nav=[];
 if(current>1)nav.push(Markup.button.callback('⬅️ Trước','admin:categories:page:'+(current-1)));
 nav.push(Markup.button.callback(current+'/'+pages,'admin:categories:list'));
 if(current<pages)nav.push(Markup.button.callback('Tiếp ➡️','admin:categories:page:'+(current+1)));
 buttons.push(nav);
 buttons.push([Markup.button.callback('⬅️ Danh mục','admin:categories')]);
 const message='📂 DANH SÁCH DANH MỤC · Trang '+current+'/'+pages+'\nTổng: '+lines.length+' danh mục\n\n'+(shown.join('\n')||'Chưa có danh mục.');
 if(edit){try{return await ctx.editMessageText(message,Markup.inlineKeyboard(buttons));}catch(e){if(String(e.description||e.message).includes('message is not modified'))return;throw e;}}
 return ctx.reply(message,Markup.inlineKeyboard(buttons));
}
adminBot.action('admin:categories:list', async ctx => {
 await ctx.answerCbQuery();
 try { await sendCategoryPage(ctx,1,true); } catch(e) { await fail(ctx,e); }
});
adminBot.action(/^admin:categories:page:(\d+)$/,async ctx=>{
 await ctx.answerCbQuery();
 try { await sendCategoryPage(ctx,Number(ctx.match[1]),true); } catch(e) { await fail(ctx,e); }
});
adminBot.action('admin:contact:view', async ctx => {
  await ctx.answerCbQuery();
  try {
    const r = await contactGet();
    if (!r) return ctx.reply('Chưa thiết lập thông tin liên hệ.',adminSectionKeyboard('contact'));
    const phone = String(r.phone || '').replace(/[^+\d]/g, '');
    const rows = [];
    if (phone) rows.push([{ text: '📋 SAO CHÉP SỐ ĐIỆN THOẠI', copy_text: { text: phone } }]);
    if (r.email) rows.push([{ text: '📋 SAO CHÉP EMAIL', copy_text: { text: r.email } }]);
    rows.push([Markup.button.callback('⬅️ Quay lại Thông tin liên hệ','admin:contact')]);
    await ctx.reply('☎️ THÔNG TIN LIÊN HỆ\n'+r.contact_name+'\nĐiện thoại: '+r.phone+(r.email?'\nEmail: '+r.email:'')+(r.note?'\nGhi chú: '+r.note:'' )+'\n\nChọn nút tương ứng để sao chép số điện thoại hoặc email.',Markup.inlineKeyboard(rows));
  } catch (e) { await fail(ctx,e); }
});
async function sendAuditPage(ctx,page=1,edit=false){
 const result=await auditPage(page,10);
 const rows=result.rows;
 const buttons=[],nav=[];
 if(result.page>1)nav.push(Markup.button.callback('⬅️ Trước','admin:audit:page:'+(result.page-1)));
 nav.push(Markup.button.callback(result.page+'/'+result.pages,'admin:audit:view'));
 if(result.page<result.pages)nav.push(Markup.button.callback('Tiếp ➡️','admin:audit:page:'+(result.page+1)));
 buttons.push(nav);
 buttons.push([Markup.button.callback('⬅️ Lịch sử thao tác','admin:audit')]);
 const actionNames = {
  PRODUCT_CREATE:'Thêm sản phẩm',PRODUCT_UPDATE:'Cập nhật thông tin sản phẩm',PRODUCT_SHOW:'Hiển thị sản phẩm',PRODUCT_HIDE:'Ẩn sản phẩm',
  CATEGORY_CREATE:'Tạo danh mục',CATEGORY_UPDATE:'Đổi tên danh mục',CATEGORY_DELETE:'Ẩn danh mục',CATEGORY_RESTORE:'Khôi phục danh mục',
  SPECS_VISIBILITY:'Thay đổi hiển thị thông số',SPEC_UPDATE:'Cập nhật thông số kỹ thuật',
  CONTACT_UPDATE:'Cập nhật thông tin liên hệ',CREATE_AND_AUTHORIZE_MEMBER:'Cấp tài khoản Member',
  ENABLE_MEMBER_ACCOUNT:'Mở khóa tài khoản Member',DISABLE_MEMBER_ACCOUNT:'Khóa tài khoản Member',
  UNBIND_MEMBER_TELEGRAM:'Gỡ liên kết Telegram',APPROVE_MEMBER_TELEGRAM:'Xác nhận liên kết Telegram',
  RESET_MEMBER_PASSWORD:'Đặt lại mật khẩu Member'
 };
 const entityNames = {product:'sản phẩm',category:'danh mục',contact:'thông tin liên hệ',member_account:'tài khoản Member'};
 const body=rows.map(x=>'#'+x.id+' · '+(actionNames[x.action]||'Thao tác khác ('+x.action+')')+'\nĐối tượng: '+(entityNames[x.entity_type]||x.entity_type)+' #'+(x.entity_id??'—')+'\nAdmin Telegram ID: '+x.admin_telegram_id+'\nThời điểm: '+new Date(x.created_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})).join('\n\n');
 const message='📜 LỊCH SỬ THAO TÁC · Trang '+result.page+'/'+result.pages+'\nTổng: '+result.total+' thao tác\n\n'+(body||'Chưa có lịch sử.');
 if(edit){try{return await ctx.editMessageText(message,Markup.inlineKeyboard(buttons));}catch(e){if(String(e.description||e.message).includes('message is not modified'))return;throw e;}}
 return ctx.reply(message,Markup.inlineKeyboard(buttons));
}
adminBot.action('admin:audit:view',async ctx=>{
 await ctx.answerCbQuery();
 try { await sendAuditPage(ctx,1,true); } catch(e) { await fail(ctx,e); }
});
adminBot.action(/^admin:audit:page:(\d+)$/,async ctx=>{
 await ctx.answerCbQuery();
 try { await sendAuditPage(ctx,Number(ctx.match[1]),true); } catch(e) { await fail(ctx,e); }
});
const actionHints = {
  'product-search':'Tìm sản phẩm hiện dùng lệnh /products <từ khóa>.',
  'product-add':'Thêm sản phẩm hiện dùng /productadd <category_id>|<tên>|<SKU>|<model>|<brand>.',
  'product-edit':'Chỉnh sửa: /productedit <id> <name|sku|model|description|category|brand> <giá trị>. Ẩn/khôi phục: /productdelete <id> hoặc /productrestore <id>.',
  'product-specs':'Thông số: /specset <id>|<tên>|<giá trị>|<đơn vị>; /spechide <id>; /specshow <id>.',
  'category-add':'Thêm danh mục gốc: /catadd <tên>. Danh mục con: /catadd <tên>|<parent_id>.',
  'category-edit':'Đổi tên: /catedit <id> <tên mới>.',
  'category-hide':'Ẩn: /catdelete <id>. Khôi phục: /catrestore <id>. Danh mục phải không có sản phẩm hoặc danh mục con.',
  'inventory-list':'Xem danh sách tồn kho: /inventory [trang].',
  'inventory-search':'Tìm sản phẩm trong kho: /stockfind <từ khóa>.',
  'stock-in':'Khởi tạo: /stockinit <id> <số lượng>. Nhập thêm: /stockin <id> <số lượng> [ghi chú].',
  'stock-out':'Xuất: /stockout <id> <số lượng> [ghi chú]. Điều chỉnh: /stockadjust <id> <số lượng_mới> [ghi chú].',
  'stock-history':'Lịch sử tồn kho: /stockhistory <id>.',
  'import':'Gửi tệp .xlsx kèm caption /import. Các cột bắt buộc: category_id, name.',
  'contact-edit':'Cập nhật: /contactset <tên>|<điện thoại>|<email>|<ghi chú>.'
};
adminBot.action(/^admin:hint:(.+)$/, async ctx => {
  await ctx.answerCbQuery();
  const message = actionHints[ctx.match[1]];
  if (message) await ctx.reply('ℹ️ HƯỚNG DẪN\n'+message, adminSectionKeyboard(ctx.match[1].startsWith('category-')?'categories':ctx.match[1].startsWith('product-')?'products':ctx.match[1].startsWith('stock-')||ctx.match[1].startsWith('inventory-')?'inventory':ctx.match[1]==='import'?'import':'contact'));
});
function categoryTreeLines(rows){const byParent=new Map();for(const row of rows){const key=row.parent_id===null?'root':String(row.parent_id);if(!byParent.has(key))byParent.set(key,[]);byParent.get(key).push(row);}const out=[];const walk=(parent,depth)=>{for(const row of byParent.get(parent)||[]){out.push('  '.repeat(depth)+(depth?'↳ ':'')+'#'+row.id+' '+row.name+' · '+row.product_count+' SP · '+(Number(row.is_active)?'Đang dùng':'Đã ẩn'));walk(String(row.id),depth+1);}};walk('root',0);return out;}
adminBot.command('cats',async ctx=>{try{const r=await categories();const lines=categoryTreeLines(r);await ctx.reply(lines.join('\n')||'Chưa có danh mục.');}catch(e){return fail(ctx,e);}});
adminBot.command('catadd',async ctx=>{try{const raw=ctx.message.text.replace(/^\/catadd(?:@\w+)?\s*/,'').trim();if(!raw)return ctx.reply('Cú pháp: /catadd <tên> hoặc /catadd <tên>|<parent_id>');const parts=raw.split('|').map(x=>x.trim());if(parts.length>2||!parts[0]||(parts.length===2&&!/^\d+$/.test(parts[1])))return ctx.reply('Cú pháp: /catadd <tên> hoặc /catadd <tên>|<parent_id>');const parent=parts.length===2?Number(parts[1]):null;const id=await categoryAdd(parts[0],parent,ctx.from.id);await ctx.reply('✅ Đã thêm danh mục #'+id+(parent?' (danh mục con của #'+parent+')':' (danh mục gốc)'));}catch(e){return fail(ctx,e);}});
adminBot.command('catedit',async ctx=>{try{const m=ctx.message.text.match(/^\/catedit(?:@\w+)?\s+(\d+)\s+(.+)$/);if(!m)return ctx.reply('Cú pháp: /catedit <id> <tên mới>');await categoryEdit(+m[1],m[2],ctx.from.id);await ctx.reply('✅ Đã cập nhật tên danh mục #'+m[1]);}catch(e){return fail(ctx,e);}});
adminBot.command('catdelete',async ctx=>{try{const m=ctx.message.text.match(/^\/catdelete(?:@\w+)?\s+(\d+)$/);if(!m)return ctx.reply('Cú pháp: /catdelete <id>');await categoryDelete(+m[1],ctx.from.id);await ctx.reply('✅ Đã ẩn danh mục #'+m[1]+'. Dữ liệu không bị xóa khỏi database.');}catch(e){return fail(ctx,e);}});
adminBot.command('catrestore',async ctx=>{try{const m=ctx.message.text.match(/^\/catrestore(?:@\w+)?\s+(\d+)$/);if(!m)return ctx.reply('Cú pháp: /catrestore <id>');await categoryRestore(+m[1],ctx.from.id);await ctx.reply('✅ Đã khôi phục danh mục #'+m[1]);}catch(e){return fail(ctx,e);}});
adminBot.command('products',async ctx=>{try{const q=ctx.message.text.replace(/^\/products\s*/,'').trim();if(!q)return ctx.reply('Cú pháp: /products <từ khóa>');const r=await products(q);await ctx.reply(r.map(line).join('\n')||'Không tìm thấy.');}catch(e){return fail(ctx,e);}});
adminBot.command('productadd',async ctx=>{try{const [cat,name,sku,model,brand]=split(ctx.message.text.replace(/^\/productadd(?:@\w+)?\s*/,''));if(!cat||!name)return ctx.reply('Cú pháp: /productadd <category_id>|<tên>|<SKU>|<model>|<brand>');const id=await productAdd(+cat,name,sku,model,brand,ctx.from.id);await ctx.reply('Đã thêm sản phẩm #'+id);}catch(e){return fail(ctx,e);}});
adminBot.command('productedit',async ctx=>{try{const m=ctx.message.text.match(/^\/productedit(?:@\w+)?\s+(\d+)\s+(name|sku|model|description|category|brand)\s+(.+)$/);if(!m)return ctx.reply('Cú pháp: /productedit <id> <name|sku|model|description|category> <giá trị>');await productEdit(+m[1],m[2],m[3],ctx.from.id);await ctx.reply('Đã sửa sản phẩm.');}catch(e){return fail(ctx,e);}});
adminBot.command('productdelete',async ctx=>{try{await productVisibility(+ctx.message.text.split(/\s+/)[1],false,ctx.from.id);await ctx.reply('Đã ẩn sản phẩm.');}catch(e){return fail(ctx,e);}});
adminBot.command('productrestore',async ctx=>{try{await productVisibility(+ctx.message.text.split(/\s+/)[1],true,ctx.from.id);await ctx.reply('Đã hiện sản phẩm.');}catch(e){return fail(ctx,e);}});
adminBot.command('specset',async ctx=>{try{const [id,name,value,unit]=split(ctx.message.text.replace(/^\/specset(?:@\w+)?\s*/,''));if(!id||!name||value===undefined)return ctx.reply('Cú pháp: /specset <id>|<tên>|<giá trị>|<đơn vị>');await specSet(+id,name,value,unit,ctx.from.id);await ctx.reply('Đã lưu thông số.');}catch(e){return fail(ctx,e);}});
adminBot.command('spechide',async ctx=>{try{await specsVisibility(+ctx.message.text.split(/\s+/)[1],false,ctx.from.id);await ctx.reply('Đã ẩn thông số.');}catch(e){return fail(ctx,e);}});
adminBot.command('specshow',async ctx=>{try{await specsVisibility(+ctx.message.text.split(/\s+/)[1],true,ctx.from.id);await ctx.reply('Đã hiện thông số.');}catch(e){return fail(ctx,e);}});
adminBot.command('contactset',async ctx=>{try{const [n,p,e,note]=split(ctx.message.text.replace(/^\/contactset(?:@\w+)?\s*/,''));if(!n||!p)return ctx.reply('Cú pháp: /contactset <tên>|<điện thoại>|<email>|<ghi chú>');const r=await contactSet(n,p,e,note,ctx.from.id);await ctx.reply('Đã lưu người liên hệ: '+r.contact_name+' · '+r.phone);}catch(e){return fail(ctx,e);}});
adminBot.command('contact',async ctx=>{const r=await contactGet();await ctx.reply(r?r.contact_name+' · '+r.phone+(r.email?' · '+r.email:'')+(r.note?'\n'+r.note:''):'Chưa đặt người liên hệ.');});
adminBot.command('audit',async ctx=>{try{const r=await auditList(+ctx.message.text.split(/\s+/)[1]||15);await ctx.reply(r.map(x=>'#'+x.id+' '+x.action+' '+x.entity_type+'#'+x.entity_id+' · '+new Date(x.created_at).toLocaleString('vi-VN')).join('\n')||'Chưa có lịch sử.');}catch(e){return fail(ctx,e);}});
adminBot.command('inventory',async ctx=>{try{const p=Math.max(1,+ctx.message.text.split(/\s+/)[1]||1),r=await listInventory(p,10);await ctx.reply('Tồn kho · trang '+p+'\n'+r.rows.map(x=>line(x)+'\n'+status(x)+(x.is_initialized?' · '+x.quantity_on_hand:'')).join('\n\n'));}catch(e){return fail(ctx,e);}});
adminBot.command('stockfind',async ctx=>{try{const q=ctx.message.text.replace(/^\/stockfind\s*/,'').trim();const r=await findInventoryProducts(q);await ctx.reply(r.map(line).join('\n')||'Không tìm thấy.');}catch(e){return fail(ctx,e);}});
adminBot.command('stock',async ctx=>{try{const r=await getInventoryProduct(+ctx.message.text.split(/\s+/)[1]);if(!r)return ctx.reply('Không tìm thấy.');await ctx.reply(line(r)+'\n'+status(r)+'\nTồn kho: '+(r.is_initialized?r.quantity_on_hand:'Chưa cập nhật'));}catch(e){return fail(ctx,e);}});
async function stock(ctx,type){try{const m=ctx.message.text.match(/^\/\w+(?:@\w+)?\s+(\d+)\s+(\d+)(?:\s+([\s\S]+))?$/);if(!m)return ctx.reply('Cú pháp: /stockinit|stockin|stockout|stockadjust <id> <số lượng> [ghi chú]');const r=await changeInventory({productId:+m[1],quantity:+m[2],note:m[3],type,adminTelegramId:ctx.from.id});await ctx.reply('Đã cập nhật '+line(r.product)+'\n'+r.before+' → '+r.after+' ('+(r.delta>0?'+':'')+r.delta+')');}catch(e){return fail(ctx,e);}}
for(const [c,t] of [['stockinit','INITIALIZE'],['stockin','IN'],['stockout','OUT'],['stockadjust','ADJUST']])adminBot.command(c,x=>stock(x,t));
adminBot.command('stockhistory',async ctx=>{try{const r=await getInventoryHistory(+ctx.message.text.split(/\s+/)[1],15);await ctx.reply(r.map(x=>x.movement_type+' '+x.quantity_before+' → '+x.quantity_after+' · '+new Date(x.created_at).toLocaleString('vi-VN')).join('\n')||'Chưa có lịch sử.');}catch(e){return fail(ctx,e);}});

adminBot.on('document',async ctx=>{
 try{
  const doc=ctx.message.document;
  if(!doc.file_name?.toLowerCase().endsWith('.xlsx'))return ctx.reply('Chỉ hỗ trợ file .xlsx.');
  const flow=getFlow(ctx.from.id);
  if(ctx.message.caption?.trim()!=='/import'&&flow?.step!=='await-import-file')return ctx.reply('Mở mục Nhập Excel hoặc gửi file với caption /import.');
  categoryFlows.delete(ctx.from.id);
  if(doc.file_size>10*1024*1024)return ctx.reply('File vượt giới hạn 10 MB.');
  const {importWorkbook}=await import('../services/excel.service.js');
  const link=await ctx.telegram.getFileLink(doc.file_id);
  const response=await fetch(link);
  if(!response.ok)throw Error('Không tải được file từ Telegram.');
  const result=await importWorkbook(Buffer.from(await response.arrayBuffer()),ctx.from.id);
  await ctx.reply('✅ Hoàn tất nhập Excel\nĐã nhập: '+result.imported+'\nBỏ qua: '+result.skipped+(result.errorCount?'\nSố lỗi: '+result.errorCount:'')+(result.errors.length?'\n\nChi tiết (tối đa 30 dòng):\n'+result.errors.join('\n'):'')+(result.errorsTruncated?'\n... còn '+result.errorsTruncated+' lỗi khác không hiển thị.':''));
 }catch(e){await ctx.reply('❌ '+(e.message||'Nhập Excel thất bại.'));}
});
