import {choosePhoto} from '../services/support-photo.js';
import { routeCustomer, productViewed } from '../services/support.js';
import { Telegraf, Markup } from 'telegraf';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { clientHomeKeyboard } from '../shared/keyboards.js';
import { stockLabel } from '../shared/format.js';
import {
  getTopCategories, getChildCategories, getCategoryProductCount,
  getProductsByCategory, searchProducts, searchProductsInCategory, searchProductsAny, searchProductsAnyInCategory, getProductDetails
} from '../services/catalog.service.js';
import { contactGet } from '../services/admin.service.js';
import { registerMemberAccessRequest, establishMemberSession, getAuthorizedMember, getMemberAccountForTelegram, verifyMemberLogin, getMemberProfile, listMemberAccessHistory, endMemberSession } from '../services/member-auth.service.js';
import { handleGroupUpdate } from '../services/telegram-group.service.js';
import { upsertTelegramContact, grantMarketingConsent, revokeMarketingConsent } from '../services/telegram-contact.service.js';

export const clientBot = new Telegraf(env.clientBotToken);
clientBot.catch((error, ctx) => {
  console.error('Client bot update failed:', error);
  return ctx.reply('Đã xảy ra lỗi khi xử lý yêu cầu. Vui lòng thử lại sau.').catch(replyError => {
    console.error('Client bot error reply failed:', replyError);
  });
});
const supportPending=new Map();
const html=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const homeOptions=()=>({...clientHomeKeyboard(),parse_mode:'HTML'});
const welcome=name=>'<b>Nhật Linh</b>  ·  Tra cứu sản phẩm\n\nXin chào, '+html(name)+'!\nGõ tên, mã hàng hoặc model để kiểm tra tồn kho.\nNhân viên có thể xem sản phẩm gần nhất để hỗ trợ. Gửi /endchat để kết thúc trò chuyện.\n\n<i>Ví dụ</i>   <code>1.92T</code>  ·  <code>3.84T</code>';
const authFlows = new Map();
const AUTH_FLOW_TTL_MS = 10 * 60 * 1000;
function pruneAuthFlows() {
  const now = Date.now();
  for (const [id, flow] of authFlows) if (now - flow.updatedAt > AUTH_FLOW_TTL_MS) authFlows.delete(id);
  while (authFlows.size > 500) authFlows.delete(authFlows.keys().next().value);
}
const pendingCategorySearch = new Map();
const loginKeyboard = () => Markup.inlineKeyboard([[Markup.button.callback('🔐 ĐĂNG NHẬP TÀI KHOẢN', 'client:login')]]);

clientBot.use(async (ctx, next) => {
  if (ctx.chat && (ctx.chat.type === 'group' || ctx.chat.type === 'supergroup')) {
    await handleGroupUpdate(ctx);
    return;
  }
  pruneAuthFlows();
  if(ctx.callbackQuery||ctx.message?.text?.startsWith('/'))supportPending.delete(ctx.from?.id);
  if (!ctx.from) return next();

  // Public entry points: /start and explicit marketing consent controls.
  const commandText = ctx.message?.text?.trim() || '';
  if (/^\/(start|consent|stop)(?:@\w+)?(?:\s|$)/i.test(commandText)) return next();

  const assignedAccount = await getMemberAccountForTelegram(ctx.from.id);
  if (!assignedAccount) {
    authFlows.delete(ctx.from.id);
    if (ctx.callbackQuery) {
      await ctx.answerCbQuery('Telegram này chưa được Admin cấp quyền.').catch(() => {});
      await ctx.reply('🔒 Tài khoản Telegram của bạn chưa được cấp quyền sử dụng NHATLINH MEMBER. Vui lòng gửi /start để đăng ký yêu cầu truy cập.');
    } else if (ctx.message) {
      await ctx.reply('🔒 Bạn chưa được cấp quyền sử dụng NHATLINH MEMBER. Vui lòng gửi /start để đăng ký yêu cầu truy cập.');
    }
    return;
  }

  if (!Number(assignedAccount.is_active)) {
    authFlows.delete(ctx.from.id);
    if (ctx.callbackQuery) await ctx.answerCbQuery('Tài khoản đã bị Admin khóa.').catch(() => {});
    else if (ctx.message) await ctx.reply('🔒 Tài khoản của bạn hiện đang bị Admin khóa. Vui lòng liên hệ quản trị viên.');
    return;
  }

  const account = await getAuthorizedMember(ctx.from.id);
  if (account) {
    ctx.state.memberAccount = account;
    if(ctx.chat?.type!=='private'||authFlows.has(ctx.from.id))return next();
    const callback=ctx.callbackQuery?.data||'';
    const end=callback.match(/^client:endchat:(\d+)$/);
    const exit=!!end||/^\/endchat(?:@\w+)?$/i.test(commandText);
    if(callback==='client:logout'||/^\/logout(?:@\w+)?$/i.test(commandText))return next();
    const plain=commandText&&!commandText.startsWith('/');
    const photoId=choosePhoto(ctx.message?.photo);
    if(ctx.message?.photo&&!photoId)return ctx.reply('Ảnh quá lớn. Hãy gửi ảnh nhỏ hơn ở chế độ Ảnh.');
    const pending=(plain||photoId)&&supportPending.get(ctx.from.id);
    if(pending){
      supportPending.delete(ctx.from.id);
      if(pending.until<Date.now()||pending.accountId!==account.id)return ctx.reply('Đã hết thời gian nhập. Gửi /support để nhắn lại.');
    }
    const action=await routeCustomer(pool,account.id,ctx.from.id,{
      activity:plain?'SEARCH':callback==='client:home'?'HOME':'BROWSE',
      messageId:ctx.message?.message_id,photoId,
      text:plain||photoId?(pending?.topic||'')+(photoId?ctx.message.caption||'':commandText):null,
      request:!!pending,exit,liveId:end?Number(end[1]):undefined
    });
    if(action==='BOT'){
      if(photoId)return ctx.reply('Ảnh chưa gửi cho nhân viên. Gõ /support rồi gửi lại ảnh để yêu cầu hỗ trợ.');
      return next();
    }
    pendingCategorySearch.delete(ctx.from.id);
    if(action==='RECEIVED')return;
    if(action==='REQUESTED')return ctx.reply('✓ Đã chuyển tin cho nhân viên. Bạn sẽ nhận phản hồi tại đây.',Markup.inlineKeyboard([[Markup.button.callback('Nhắn thêm','client:support')],homeButton()]));
    if(action==='LIVE'){
      const hint='Đang chat với nhân viên. Hãy gửi văn bản, ảnh ở chế độ Ảnh hoặc dùng /endchat để tra cứu.';
      return ctx.callbackQuery?ctx.answerCbQuery(hint):ctx.reply(hint);
    }
    if(action==='STALE')return ctx.answerCbQuery('Nút này thuộc phiên cũ. Gửi /endchat để kết thúc phiên hiện tại.');
    if(ctx.callbackQuery)await ctx.answerCbQuery();
    const notice=action==='EXPIRED'?'Phiên hỗ trợ đã hết hạn. Tin vừa rồi chưa gửi cho nhân viên. Gửi /support nếu cần hỗ trợ tiếp.':'Đã trở lại chế độ tra cứu.';
    return ctx.reply(notice+'\n\n'+welcome(account.username),homeOptions());
  }

  // Assigned accounts without an active session may authenticate; no other feature is exposed.
  const isLogin = ctx.message?.text?.trim() === '/login' || ctx.callbackQuery?.data === 'client:login';
  if (isLogin || authFlows.has(ctx.from.id)) return next();

  if (ctx.callbackQuery) await ctx.answerCbQuery('Bạn cần đăng nhập để sử dụng bot.').catch(() => {});
  await ctx.reply('🔐 Tài khoản đã được Admin cấp quyền. Vui lòng đăng nhập để tiếp tục.', loginKeyboard());
});
const searchSessions = new Map();
const SESSION_TTL_MS = 15 * 60 * 1000;
const MAX_SESSIONS = 500;

function pruneSessions(map, now = Date.now()) {
  for (const [id, session] of map) {
    if (now - session.createdAt > SESSION_TTL_MS) map.delete(id);
  }
  while (map.size > MAX_SESSIONS) map.delete(map.keys().next().value);
}

function getSearchSession(id) {
  pruneSessions(searchSessions);
  const session = searchSessions.get(id);
  if (!session || Date.now() - session.createdAt > SESSION_TTL_MS) {
    searchSessions.delete(id);
    return null;
  }
  return session;
}

async function userId(ctx) {
  const user = ctx.from;
  await pool.execute(
    `INSERT INTO bot_users(telegram_id, username, first_name, last_name, language_code)
     VALUES(?,?,?,?,?)
     ON DUPLICATE KEY UPDATE username=VALUES(username), first_name=VALUES(first_name),
       last_name=VALUES(last_name), language_code=VALUES(language_code),
       last_seen_at=CURRENT_TIMESTAMP`,
    [user.id, user.username ?? null, user.first_name ?? null, user.last_name ?? null, user.language_code ?? null]
  );
  const [[row]] = await pool.execute('SELECT id FROM bot_users WHERE telegram_id = ?', [user.id]);
  return row.id;
}

function productButton(product) {
  // Keep the product name readable on narrow Telegram clients; SKU is shown in product details.
  const label = Array.from((!product.is_initialized?'⚪':Number(product.quantity_available)>0?'🟢':'🔴')+' '+product.name+(product.sku?' · '+product.sku:'')).slice(0, 64).join('');
  return Markup.button.callback(label, 'client:product:' + product.id);
}

function chunk(items, size) {
  const rows = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

function homeButton() {
  return [Markup.button.callback('⌂  Trang chủ', 'client:home')];
}

async function renderScreen(ctx, message, keyboard) {
  if (ctx.callbackQuery?.message) {
    try { return await ctx.editMessageText(message, keyboard); }
    catch (error) {
      if (String(error.description || error.message).includes('message is not modified')) return;
    }
  }
  return ctx.reply(message, keyboard);
}

async function showSearchResults(ctx, result, query, categoryId, page = 0, edit = false) {
  const pages = Math.max(1, Math.ceil(result.total / env.productsPerPage));
  if (!result.total) {
    const back = categoryId
      ? [[Markup.button.callback('‹ Danh mục', 'client:cat:' + categoryId + ':0')], homeButton()]
      : [[Markup.button.callback('📂 QUAY LẠI NHÓM HÀNG', 'client:categories')], homeButton()];
    return renderScreen(ctx,
      'Chưa có kết quả phù hợp\nTừ khóa: ' + query +
      '\nBạn có thể thử từ khóa khác hoặc quay lại danh mục.',
      Markup.inlineKeyboard(back)
    );
  }

  const buttons = result.rows.map(product => [productButton(product)]);
  const nav = [];
  if (page > 0) nav.push(Markup.button.callback('‹ Trước', 'client:searchpage:' + (page - 1)));
  nav.push(Markup.button.callback('Trang ' + (page + 1) + '/' + pages, 'client:noop'));
  if (page + 1 < pages) nav.push(Markup.button.callback('Sau ›', 'client:searchpage:' + (page + 1)));
  if (nav.length) buttons.push(nav);
  if (categoryId) buttons.push([Markup.button.callback('🔎 Tìm lại trong danh mục', 'client:catsearch:' + categoryId)]);
  buttons.push(homeButton());

  const message = '🔎  Kết quả tra cứu\nTừ khóa: ' + query +
    '\nTổng: ' + result.total + ' sản phẩm | Trang ' + (page + 1) + '/' + pages;
  const keyboard = Markup.inlineKeyboard(buttons);
  if (edit) {
    try { return await ctx.editMessageText(message, keyboard); }
    catch (e) {
      if (String(e.description || e.message).includes('message is not modified')) return;
      throw e;
    }
  }
  return ctx.reply(message, keyboard);
}

clientBot.command('consent', async ctx => {
  await grantMarketingConsent(ctx.from);
  return ctx.reply('✅ Bạn đã đồng ý nhận thông tin giới thiệu và thông báo chiến dịch từ NHATLINH qua tin nhắn riêng. Gửi /stop bất cứ lúc nào để ngừng nhận.');
});
clientBot.command('stop', async ctx => {
  const revoked = await revokeMarketingConsent(ctx.from);
  return ctx.reply(revoked
    ? '🔕 Đã hủy đăng ký nhận tin chiến dịch. Bạn sẽ không còn được chọn làm người nhận tin riêng.'
    : 'Bạn hiện không có đăng ký nhận tin chiến dịch đang hoạt động.');
});

clientBot.command('help', async ctx => ctx.reply(
  '📘 HƯỚNG DẪN NHATLINH MEMBER\n━━━━━━━━━━━━━━━━━━\n'+
  'MENU VÀ LỆNH NHANH\n'+
  '• /start — mở menu chính.\n'+
  '• /search — tìm sản phẩm.\n'+
  '• /categories — duyệt danh mục.\n'+
  '• /favorites — xem sản phẩm đang theo dõi.\n'+
  '• /profile — xem tài khoản.\n'+
  '• /history — xem lịch sử đăng nhập/đăng xuất.\n'+
  '• /help — mở hướng dẫn này.\n'+
  '• /logout — đăng xuất.\n\n'+
  '1. TÌM KIẾM\n'+
  'Chọn Tìm kiếm hoặc gửi /search. Nhập tên sản phẩm, mã SKU, model, thương hiệu hoặc thông số kỹ thuật. Có thể nhập nhiều từ khóa trong một lần, phân cách bằng dấu phẩy. Ví dụ: 1.92T, 3.84T. Các từ khóa được hiểu là lựa chọn thay thế; kết quả khớp một trong các từ khóa sẽ được hiển thị.\n\n'+
  '2. DANH MỤC\n'+
  'Chọn Danh mục hoặc /categories. Mở nhóm hàng, tiếp tục chọn danh mục con để xem sản phẩm. Dùng Trước/Sau để chuyển trang. Chọn tên sản phẩm để mở trang chi tiết.\n\n'+
  '3. CHI TIẾT VÀ TỒN KHO\n'+
  'Trang chi tiết có thể hiển thị mã hàng, model, thương hiệu, danh mục, bảo hành, thông số và mô tả. Tồn kho có ba trạng thái: Còn hàng (có số lượng), Hết hàng (đã cập nhật nhưng số lượng bằng 0), Chưa cập nhật tồn kho (chưa có số liệu xác nhận). Chưa cập nhật không đồng nghĩa với hết hàng.\n\n'+
  '4. ĐANG THEO DÕI\n'+
  'Tại trang chi tiết, bấm Theo dõi sản phẩm để lưu sản phẩm vào danh sách cá nhân. Chọn Đang theo dõi hoặc /favorites để xem danh sách. Bấm tên sản phẩm để mở chi tiết; tại đó bấm Bỏ theo dõi nếu không muốn lưu nữa. Danh sách theo dõi riêng cho từng tài khoản Member.\n\n'+
  '5. XIN THÔNG TIN LIÊN HỆ\n'+
  'Trong trang chi tiết sản phẩm, chọn Xin thông tin liên hệ. Bot hiển thị người phụ trách, số điện thoại và email nếu đã được Admin cập nhật. Dùng nút Sao chép để sao chép số điện thoại hoặc email. Việc hỏi giá và đặt hàng được trao đổi trực tiếp với người phụ trách.\n\n'+
  '6. TÀI KHOẢN VÀ LỊCH SỬ\n'+
  'Chọn Tài khoản hoặc /profile để xem tên đăng nhập, thông tin Telegram, trạng thái và ngày cấp tài khoản. Chọn Lịch sử thao tác hoặc /history để xem tối đa 20 lần đăng nhập/đăng xuất gần nhất của chính bạn. Đây không phải nhật ký mọi thao tác tìm kiếm.\n\n'+
  '7. ĐĂNG XUẤT VÀ HỖ TRỢ\n'+
  'Chọn Đăng xuất hoặc gửi /logout. Khi đăng xuất, bạn cần đăng nhập lại bằng thông tin Admin đã cấp. Nếu quên mật khẩu hoặc tài khoản bị khóa, liên hệ Admin để được hỗ trợ. Không gửi mật khẩu vào nhóm chat.\n\n'+
  'LƯU Ý\n'+
  'Bot hiện hỗ trợ tra cứu sản phẩm, danh mục và tồn kho; chưa hỗ trợ đặt hàng trực tuyến, giỏ hàng, thanh toán hoặc hiển thị giá bán trực tuyến. Tình trạng tồn kho phụ thuộc thời điểm dữ liệu được cập nhật.'
));

clientBot.start(async ctx => {
  await upsertTelegramContact(ctx.from);
  authFlows.delete(ctx.from.id);
  const account = await getAuthorizedMember(ctx.from.id);
  if (account) {
    await routeCustomer(pool,account.id,ctx.from.id,{exit:true});
    await userId(ctx);
    return ctx.reply(welcome(account.username),homeOptions());
  }
  const request = await registerMemberAccessRequest(ctx.from);
  if (request.status === 'approved') {
    if (!request.active) return ctx.reply('🔒 Tài khoản '+request.username+' hiện đang bị Admin khóa. Vui lòng liên hệ Admin.');
    if (!request.sessionActive) return ctx.reply('🔐 Tài khoản '+request.username+' đã được cấp quyền nhưng phiên đăng nhập chưa hoạt động. Bấm Đăng nhập để xác thực lại.', loginKeyboard());
    return ctx.reply('Tài khoản đã được cấp quyền. Vui lòng gửi /start lại để mở menu.');
  }
  const displayName = [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ') || 'Chưa cung cấp';
  return ctx.reply('👋 NHATLINH | ĐĂNG KÝ TRUY CẬP\n━━━━━━━━━━━━━━━━━━\nYêu cầu truy cập của bạn đã được gửi đến quản trị viên.\n\nThông tin Telegram đã gửi:\n• Tên hiển thị: ' + displayName + '\n• Username: ' + (ctx.from.username ? '@' + ctx.from.username : 'Chưa thiết lập') + '\n• Telegram ID: ' + ctx.from.id + '\n\nQuản trị viên sẽ kiểm tra thông tin và cấp tài khoản nếu được duyệt. Bạn vui lòng giữ cuộc trò chuyện này và chờ thông báo. Nếu chưa có username, bạn nên thiết lập trong Telegram để quản trị viên dễ tìm và liên hệ.');

});


clientBot.command('search', async ctx => {
  pendingCategorySearch.delete(ctx.from.id);
  return ctx.reply('🔎 TÌM KIẾM\nNhập tên sản phẩm, SKU, model, thương hiệu hoặc thông số. Có thể nhập nhiều từ khóa, phân cách bằng dấu phẩy.');
});
clientBot.command('categories', async ctx => {
  const categories = await getTopCategories();
  const rows = chunk(categories.map(item => Markup.button.callback('📁 ' + item.name, 'client:cat:' + item.id + ':0')), 2);
  rows.push(homeButton());
  return ctx.reply('🗂️ DANH MỤC', Markup.inlineKeyboard(rows));
});
clientBot.command('favorites', async ctx => showFavorites(ctx, 0));
clientBot.command('profile', async ctx => {
  const account = await getMemberProfile(ctx.from.id);
  if (!account) return ctx.reply('Không tìm thấy hồ sơ tài khoản đang hoạt động.');
  const name = [account.first_name, account.last_name].filter(Boolean).join(' ') || 'Chưa cập nhật';
  const date = value => value ? new Date(value).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}) : '—';
  return ctx.reply('👤 TÀI KHOẢN\nTên đăng nhập: '+account.username+'\nTên Telegram: '+name+'\nTelegram username: '+(account.telegram_username?'@'+account.telegram_username:'Chưa thiết lập')+'\nTelegram ID: '+account.telegram_user_id+'\nTrạng thái: '+(Number(account.is_active)?'Đang hoạt động':'Đã khóa')+'\nNgày cấp: '+date(account.created_at));
});
clientBot.command('history', async ctx => {
  const rows = await listMemberAccessHistory(ctx.from.id,20);
  const body = rows.map(row => (row.event_type==='LOGIN'?'🔐 Đăng nhập':'🚪 Đăng xuất')+' · '+new Date(row.created_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})).join('\n');
  return ctx.reply('🕘 LỊCH SỬ ĐĂNG NHẬP/ĐĂNG XUẤT\n'+(body||'Chưa có lịch sử được ghi nhận.')+'\nTối đa 20 sự kiện gần nhất.');
});
clientBot.command('logout', async ctx => {
  await endMemberSession(ctx.from.id);
  authFlows.delete(ctx.from.id);
  return ctx.reply('🚪 Bạn đã đăng xuất. Gửi /login để đăng nhập lại.', loginKeyboard());
});
clientBot.command('login', async ctx => ctx.reply('Nhấn nút bên dưới để đăng nhập.', loginKeyboard()));
clientBot.action('client:login', async ctx => {
  await ctx.answerCbQuery();
  authFlows.set(ctx.from.id, { step: 'username', updatedAt: Date.now() });
  await ctx.reply('Nhập tên đăng nhập được Admin cấp:');
});

clientBot.action('client:home', async ctx => {
  await ctx.answerCbQuery();
  pendingCategorySearch.delete(ctx.from.id);
  return renderScreen(ctx,welcome(ctx.state.memberAccount.username),homeOptions());
});


clientBot.action('client:profile', async ctx => {
  await ctx.answerCbQuery();
  const account = await getMemberProfile(ctx.from.id);
  if (!account) return ctx.reply('Không tìm thấy hồ sơ tài khoản đang hoạt động.');
  const name = [account.first_name,account.last_name].filter(Boolean).join(' ') || 'Chưa cập nhật';
  const date = value => value ? new Date(value).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}) : '—';
  return renderScreen(ctx,
    '👤 THÔNG TIN TÀI KHOẢN CÁ NHÂN\n━━━━━━━━━━━━━━━━━━\n'+
    'Tên đăng nhập: '+account.username+'\nTên Telegram: '+name+'\n'+
    'Telegram username: '+(account.telegram_username?'@'+account.telegram_username:'Chưa thiết lập')+'\n'+
    'Telegram ID: '+account.telegram_user_id+'\n'+
    'Trạng thái: '+(Number(account.is_active)?'Đang hoạt động':'Đã khóa')+'\n'+
    'Ngày cấp tài khoản: '+date(account.created_at)+'\n\n'+
    'Tên đăng nhập và Telegram ID được Admin quản lý. Nếu cần thay đổi liên kết, vui lòng liên hệ Admin.',
    Markup.inlineKeyboard([[Markup.button.callback('Lịch sử', 'client:access-log'),Markup.button.callback('Đăng xuất','client:logout')],homeButton()])
  );
});

clientBot.action('client:access-log', async ctx => {
  await ctx.answerCbQuery();
  const rows = await listMemberAccessHistory(ctx.from.id,20);
  const body = rows.map(row =>
    (row.event_type==='LOGIN'?'🔐 Đăng nhập':'🚪 Đăng xuất')+' · '+
    new Date(row.created_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})
  ).join('\n');
  return renderScreen(ctx,
    '🕘 LỊCH SỬ TRUY CẬP CÁ NHÂN\n━━━━━━━━━━━━━━━━━━\n'+
    (body||'Chưa có lịch sử đăng nhập/đăng xuất được ghi nhận.')+
    '\n\nChỉ bạn mới xem được lịch sử gắn với tài khoản Telegram đang đăng nhập. Tối đa 20 sự kiện gần nhất.',
    Markup.inlineKeyboard([homeButton()])
  );
});

clientBot.action('client:logout', async ctx => {
  await ctx.answerCbQuery();
  await endMemberSession(ctx.from.id);
  authFlows.delete(ctx.from.id);
  return renderScreen(ctx,'🚪 Bạn đã đăng xuất khỏi NHATLINH MEMBER. Để sử dụng lại, hãy đăng nhập bằng tài khoản được Admin cấp.',loginKeyboard());
});

clientBot.action('client:noop', async ctx => ctx.answerCbQuery());

clientBot.action('client:search', async ctx => {
  await ctx.answerCbQuery();
  pendingCategorySearch.delete(ctx.from.id);
  await renderScreen(ctx, 'Nhập tên sản phẩm, mã hàng, model hoặc thông số để tìm kiếm. Có thể nhập nhiều từ khóa, ngăn cách bằng dấu phẩy (ví dụ: 1.92T, 3.84T) để tìm sản phẩm khớp một trong các từ khóa.');
});

clientBot.action('client:categories', async ctx => {
  await ctx.answerCbQuery();
  const categories = await getTopCategories();
  const rows = chunk(categories.map(item =>
    Markup.button.callback('📁 ' + item.name, 'client:cat:' + item.id + ':0')
  ), 2);
  rows.push(homeButton());
  await renderScreen(ctx, '▦  Danh mục  ·  Chọn nhóm hàng', Markup.inlineKeyboard(rows));
});

clientBot.action(/^client:cat:(\d+):(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const id = Number(ctx.match[1]);
  const page = Number(ctx.match[2]);
  const children = await getChildCategories(id);

  if (children.length) {
    const rows = chunk(children.map(item =>
      Markup.button.callback('📁 ' + item.name, 'client:cat:' + item.id + ':0')
    ), 3);
    rows.push([Markup.button.callback('🔎 Tìm trong nhóm này', 'client:catsearch:' + id)]);
    rows.push(homeButton());
    const keyboard = Markup.inlineKeyboard(rows);
    try { return await ctx.editMessageText('▦  Danh mục  /  Chọn nhóm con', keyboard); }
    catch (e) {
      if (String(e.description || e.message).includes('message is not modified')) return;
      return ctx.reply('▦  Danh mục  /  Chọn nhóm con', keyboard);
    }
  }

  const total = await getCategoryProductCount(id);
  const pages = Math.max(1, Math.ceil(total / env.productsPerPage));
  const products = await getProductsByCategory(id, env.productsPerPage, page * env.productsPerPage);
  if (!total || !products.length) {
    return renderScreen(ctx, 'Danh mục này chưa có sản phẩm.', Markup.inlineKeyboard([
      [Markup.button.callback('‹ Danh mục', 'client:categories')],
      homeButton()
    ]));
  }

  const rows = products.map(product => [productButton(product)]);
  const nav = [];
  if (page > 0) nav.push(Markup.button.callback('‹ Trước', 'client:cat:' + id + ':' + (page - 1)));
  nav.push(Markup.button.callback('Trang ' + (page + 1) + '/' + pages, 'client:noop'));
  if (page + 1 < pages) nav.push(Markup.button.callback('Sau ›', 'client:cat:' + id + ':' + (page + 1)));
  rows.push(nav);
  rows.push([Markup.button.callback('🔎 Tìm trong danh mục', 'client:catsearch:' + id)]);
  rows.push(homeButton());

  const message = '▦  Danh mục  ·  ' + total + ' sản phẩm\n\n🟢 Còn hàng    🔴 Hết hàng    ⚪ Chưa cập nhật\nChọn một sản phẩm để xem chi tiết.';
  const keyboard = Markup.inlineKeyboard(rows);
  try { return await ctx.editMessageText(message, keyboard); }
  catch (e) {
    if (String(e.description || e.message).includes('message is not modified')) return;
    return ctx.reply(message, keyboard);
  }
});

clientBot.action(/^client:catsearch:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  pruneSessions(pendingCategorySearch);
  pendingCategorySearch.set(ctx.from.id, { categoryId: Number(ctx.match[1]), createdAt: Date.now() });
  await renderScreen(ctx, 'Nhập từ khóa cần tìm trong danh mục này. Có thể nhập nhiều từ khóa, ngăn cách bằng dấu phẩy (ví dụ: 1.92T, 3.84T) để tìm sản phẩm khớp một trong các từ khóa.');
});

clientBot.action(/^client:searchpage:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const session = getSearchSession(ctx.from.id);
  if (!session) return ctx.reply('Phiên tìm kiếm đã hết. Vui lòng tìm kiếm lại.');
  const page = Number(ctx.match[1]);
  const result = session.categoryId
    ? session.queries.length > 1
      ? await searchProductsAnyInCategory(session.categoryId, session.queries, env.productsPerPage, page * env.productsPerPage)
      : await searchProductsInCategory(session.categoryId, session.query, env.productsPerPage, page * env.productsPerPage)
    : session.queries.length > 1
      ? await searchProductsAny(session.queries, env.productsPerPage, page * env.productsPerPage)
      : await searchProducts(session.query, env.productsPerPage, page * env.productsPerPage);
  const pages = Math.max(1, Math.ceil(result.total / env.productsPerPage));
  if (page < 0 || page >= pages) return;
  session.total = result.total;
  session.createdAt = Date.now();
  await showSearchResults(ctx, result, session.query, session.categoryId, page, true);
});

async function showFavorites(ctx, page = 0) {
  const uid = await userId(ctx);
  const [[countRow]] = await pool.execute(
    'SELECT COUNT(*) AS total FROM user_favorites uf JOIN products p ON p.id = uf.product_id WHERE uf.bot_user_id = ? AND p.is_active = 1',
    [uid]
  );
  const total = Number(countRow.total || 0);
  const pages = Math.max(1, Math.ceil(total / env.productsPerPage));
  const safePage = Math.max(0, Math.min(Number(page) || 0, pages - 1));
  const [products] = await pool.execute(
    'SELECT p.id, p.name FROM user_favorites uf JOIN products p ON p.id = uf.product_id WHERE uf.bot_user_id = ? AND p.is_active = 1 ORDER BY uf.created_at DESC LIMIT ? OFFSET ?',
    [uid, env.productsPerPage, safePage * env.productsPerPage]
  );
  const rows = products.map(product => [
    Markup.button.callback(Array.from(product.name).slice(0, 64).join(''), 'client:product:' + product.id)
  ]);
  if (!rows.length) rows.push([Markup.button.callback('Chưa có sản phẩm theo dõi', 'client:noop')]);
  const nav = [];
  if (safePage > 0) nav.push(Markup.button.callback('◀️ Trước', 'client:favorites:page:' + (safePage - 1)));
  nav.push(Markup.button.callback(safePage + 1 + '/' + pages, 'client:noop'));
  if (safePage + 1 < pages) nav.push(Markup.button.callback('Sau ▶️', 'client:favorites:page:' + (safePage + 1)));
  if (nav.length) rows.push(nav);
  rows.push(homeButton());
  return renderScreen(ctx,
    '⭐ ĐANG THEO DÕI\n' + total + ' sản phẩm\n\nChọn tên sản phẩm để xem chi tiết hoặc bỏ theo dõi.',
    Markup.inlineKeyboard(rows)
  );
}

async function showProductDetails(ctx, product) {
  await productViewed(pool,ctx.state.memberAccount.id,ctx.from.id,product.id);
  const uid = await userId(ctx);
  const [[favorite]] = await pool.execute(
    'SELECT 1 FROM user_favorites WHERE bot_user_id = ? AND product_id = ? LIMIT 1',
    [uid, product.id]
  );
  const lines = [
    product.name,
    product.sku ? 'Mã: ' + product.sku : null,
    product.model ? 'Model: ' + product.model : null,
    product.brand_name ? 'Thương hiệu: ' + product.brand_name : null,
    'Danh mục: ' + product.category_name,
    product.warranty ? 'Bảo hành: ' + product.warranty : null,
    '',
    stockLabel(product)
  ];
  if (Number(product.show_specs) !== 0 && product.attributes.length) {
    lines.push('', 'THÔNG SỐ KỸ THUẬT',
      ...product.attributes.map(item => '• ' + item.name + ': ' + (item.value ?? '—') + (item.unit ? ' ' + item.unit : '')));
  }
  if (product.short_description) lines.push('', product.short_description);
  const favoriteButton = favorite
    ? Markup.button.callback('★ Bỏ lưu', 'client:favorite:remove:' + product.id)
    : Markup.button.callback('☆ Lưu sản phẩm', 'client:favorite:add:' + product.id);
  const title='<b>'+html(lines.shift())+'</b>';
  const full=lines.filter(line=>line!==null).join('\n');
  const details=full.length>3400?full.slice(0,3350)+'…\nNhắn nhân viên để xem thêm thông số.':full;
  return renderScreen(ctx,title+'\n\n'+html(details).replace('THÔNG SỐ KỸ THUẬT','<b>Thông số kỹ thuật</b>'), {parse_mode:'HTML',...Markup.inlineKeyboard([
    [favoriteButton, Markup.button.callback('💬 Hỏi nhân viên','client:support:'+product.id)],
    [Markup.button.callback('☎ Thông tin liên hệ', 'client:contact:' + product.id)],
    homeButton()
  ])});
}

clientBot.action(/^client:product:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const product = await getProductDetails(Number(ctx.match[1]));
  if (!product) return renderScreen(ctx, 'Không tìm thấy sản phẩm.', Markup.inlineKeyboard([homeButton()]));
  return showProductDetails(ctx, product);
});

clientBot.action(/^client:contact:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const product = await getProductDetails(Number(ctx.match[1]));
  const contact = await contactGet();
  if (!product) return ctx.reply('Sản phẩm không còn khả dụng.');
  if (!contact) return ctx.reply('Chưa có thông tin người liên hệ.');
  const phone = String(contact.phone || '').replace(/[^+\d]/g, '');
  const buttons = [];
  if (phone) buttons.push([{ text: 'Sao chép số điện thoại', copy_text: { text: phone } }]);
  if (contact.email) buttons.push([{ text: 'Sao chép email', copy_text: { text: contact.email } }]);
  buttons.push([Markup.button.callback('‹ Chi tiết sản phẩm', 'client:product:' + product.id)], homeButton());
  await renderScreen(ctx,
    '☎ Nhật Linh  ·  Liên hệ\nSản phẩm: ' + product.name +
    '\nNgười liên hệ: ' + contact.contact_name +
    '\nĐiện thoại: ' + contact.phone +
    (contact.email ? '\nEmail: ' + contact.email : '') +
    (contact.note ? '\nGhi chú: ' + contact.note : '') +
    '\n\nChọn nút tương ứng để sao chép số điện thoại hoặc email.',
    Markup.inlineKeyboard(buttons)
  );
});

clientBot.action('client:favorites', async ctx => {
  await ctx.answerCbQuery();
  return showFavorites(ctx, 0);
});

clientBot.action(/^client:favorites:page:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  return showFavorites(ctx, Number(ctx.match[1]));
});

clientBot.action(/^client:favorite:(add|remove):(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const uid = await userId(ctx);
  const productId = Number(ctx.match[2]);
  if (ctx.match[1] === 'add') {
    await pool.execute(
      'INSERT IGNORE INTO user_favorites(bot_user_id, product_id) SELECT ?, id FROM products WHERE id = ? AND is_active = 1',
      [uid, productId]
    );
  } else {
    await pool.execute('DELETE FROM user_favorites WHERE bot_user_id = ? AND product_id = ?', [uid, productId]);
  }
  const product = await getProductDetails(productId);
  if (!product) return renderScreen(ctx, 'Sản phẩm không còn khả dụng.', Markup.inlineKeyboard([homeButton()]));
  return showProductDetails(ctx, product);
});

clientBot.action('client:help', async ctx => {
  await ctx.answerCbQuery();
  await renderScreen(ctx, 'Duyệt danh mục hoặc tìm kiếm; mở chi tiết để xem thông số, tồn kho, thông tin liên hệ và theo dõi sản phẩm.', Markup.inlineKeyboard([homeButton()]));
});

async function askSupport(ctx){
  if(ctx.callbackQuery)await ctx.answerCbQuery();
  if(!ctx.state.memberAccount||ctx.chat?.type!=='private')return;
  const product=ctx.match?.[1]?await getProductDetails(Number(ctx.match[1])):null;
  const topic=product?'Sản phẩm #'+product.id+' · '+product.name+'\n':'';
  pendingCategorySearch.delete(ctx.from.id);
  for(const [id,entry] of supportPending)if(entry.until<Date.now())supportPending.delete(id);
  supportPending.set(ctx.from.id,{accountId:ctx.state.memberAccount.id,topic,until:Date.now()+300000});
  return ctx.reply('💬 Nhật Linh  ·  Hỗ trợ\n\n'+topic+'Tin văn bản hoặc ảnh tiếp theo trong 5 phút sẽ được gửi cho nhân viên. Sau đó bạn có thể tìm hàng như bình thường. Không gửi mật khẩu hoặc mã xác thực.',Markup.inlineKeyboard([[Markup.button.callback('Hủy và về trang chủ','client:home')]]));
}
clientBot.command('support',askSupport);
clientBot.action(/^client:support(?::(\d+))?$/,askSupport);
clientBot.on('text', async ctx => {
  const authFlow = authFlows.get(ctx.from.id);
  if (authFlow) {
    const value = ctx.message.text.trim();
    if (authFlow.step === 'username') {
      if (!value || value.startsWith('/')) return ctx.reply('Vui lòng nhập tên đăng nhập hợp lệ.');
      authFlows.set(ctx.from.id, { step: 'password', username: value, updatedAt: Date.now() });
      return ctx.reply('Nhập mật khẩu tài khoản:');
    }
    if (authFlow.step === 'password') {
      authFlows.delete(ctx.from.id);
      try { await ctx.deleteMessage(); } catch {}
      const ok = await verifyMemberLogin(authFlow.username, value, ctx.from.id);
      if (!ok) return ctx.reply('❌ Thông tin đăng nhập không đúng hoặc Telegram này chưa được Admin cấp quyền. Vui lòng kiểm tra username, mật khẩu và liên hệ Admin nếu cần đặt lại mật khẩu.');
      await establishMemberSession(authFlow.username, ctx.from.id);
      const member=await getAuthorizedMember(ctx.from.id);
      if(member)await routeCustomer(pool,member.id,ctx.from.id,{exit:true});
      await userId(ctx);
      return ctx.reply(welcome(authFlow.username),homeOptions());
    }
  }
  const query = ctx.message.text.trim();
  if (!query || query.startsWith('/')) return;
  // Comma-separated terms are alternatives (OR); spaces within a term retain existing AND matching.
  const queries = [...new Set(query.split(',').map(term => term.trim()).filter(Boolean))];
  if (!queries.length) return ctx.reply('Vui lòng nhập ít nhất một từ khóa hợp lệ.');
  if (queries.length > 10) return ctx.reply('Bạn chỉ có thể tìm tối đa 10 từ khóa trong một lần.');
  const pending = pendingCategorySearch.get(ctx.from.id);
  const categoryId = pending && Date.now() - pending.createdAt <= SESSION_TTL_MS ? pending.categoryId : null;
  pendingCategorySearch.delete(ctx.from.id);

  const result = categoryId
    ? queries.length > 1
      ? await searchProductsAnyInCategory(categoryId, queries, env.productsPerPage, 0)
      : await searchProductsInCategory(categoryId, queries[0], env.productsPerPage, 0)
    : queries.length > 1
      ? await searchProductsAny(queries, env.productsPerPage, 0)
      : await searchProducts(queries[0], env.productsPerPage, 0);

  // Keep product context without retaining free-form customer text.
  if(Number(result.total)===1&&result.rows[0])await productViewed(pool,ctx.state.memberAccount.id,ctx.from.id,result.rows[0].id);

  pruneSessions(searchSessions);
  searchSessions.set(ctx.from.id, {
    query,
    queries,
    categoryId,
    total: result.total,
    createdAt: Date.now()
  });
  await showSearchResults(ctx, result, query, categoryId, 0);
});
