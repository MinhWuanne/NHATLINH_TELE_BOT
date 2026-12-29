import {catalogText,partNumber,productName,specLabel} from './product-label.js';
import {markStart,pauseGuest,receiveGuest} from '../services/guest-inbox.js';
import {publicCategory} from '../shared/catalog-profile.js';
import {browse} from './browse.js';
import {choosePhoto} from '../services/support-photo.js';
import { LIVE_MINUTES, routeCustomer, productViewed, recordLookup } from '../services/support.js';
import { Telegraf, Markup } from 'telegraf';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import {tr,languageOf,setLanguage} from '../services/client-language.js';
import {button,homeButton,supportButton,switchButton,loginKeyboard,homeOptions,html,welcome,help,productList} from './screens.js';
import { stockLabel } from '../shared/format.js';
import {
  browseProducts, getTopCategories, getChildCategories, getCategoryProductCount,
  getProductsByCategory, searchProducts, searchProductsInCategory, searchProductsAny, searchProductsAnyInCategory, getProductDetails
} from '../services/catalog.service.js';
import { contactGet } from '../services/admin.service.js';
import { registerMemberAccessRequest, establishMemberSession, getAuthorizedMember, getMemberAccountForTelegram, verifyMemberLogin, getMemberProfile, listMemberAccessHistory, endMemberSession } from '../services/member-auth.service.js';
import { handleGroupUpdate } from '../services/telegram-group.service.js';
import { upsertTelegramContact, hasMarketingConsent, grantMarketingConsent, revokeMarketingConsent } from '../services/telegram-contact.service.js';

const pageSize=Math.min(5,env.productsPerPage);
export const clientBot = new Telegraf(env.clientBotToken);
clientBot.catch((error, ctx) => {
  console.error('Client bot update failed:', error);
  return ctx.reply(tr(ctx,'Đã xảy ra lỗi khi xử lý yêu cầu. Vui lòng thử lại sau.',"Something went wrong. Please try again later.")).catch(replyError => {
    console.error('Client bot error reply failed:', replyError);
  });
});
const supportPending=new Map();
const authFlows = new Map();
const AUTH_FLOW_TTL_MS = 10 * 60 * 1000;
function pruneAuthFlows() {
  const now = Date.now();
  for (const [id, flow] of authFlows) if (now - flow.updatedAt > AUTH_FLOW_TTL_MS) authFlows.delete(id);
  while (authFlows.size > 500) authFlows.delete(authFlows.keys().next().value);
}
const pendingCategorySearch = new Map();

clientBot.use(async (ctx, next) => {
  if (ctx.chat && (ctx.chat.type === 'group' || ctx.chat.type === 'supergroup')) {
    await handleGroupUpdate(ctx);
    return;
  }
  pruneAuthFlows();
  if(ctx.callbackQuery||ctx.message?.text?.startsWith('/'))supportPending.delete(ctx.from?.id);
  if (!ctx.from) return next();

  if(ctx.chat?.type!=='private')return;
  const lang=await languageOf(pool,ctx.from.id);
  ctx.state.lang=lang;
  const choice=ctx.callbackQuery?.data?.match(/^client:lang:(en|vi)$/)?.[1]||
    ctx.message?.text?.trim().match(/^\/(vi|en)(?:@\w+)?$/i)?.[1].toLowerCase();
  if(choice||/^\/language(?:@\w+)?$/i.test(ctx.message?.text?.trim()||'')){
    if(ctx.callbackQuery)await ctx.answerCbQuery();
    if(!choice)return ctx.reply('Chọn ngôn ngữ / Choose language',Markup.inlineKeyboard([[
      button('Tiếng Việt','client:lang:vi'),button('English','client:lang:en')
    ]]));
    await setLanguage(pool,ctx.from.id,choice);
    ctx.state.lang=choice;
    const flow=authFlows.get(ctx.from.id);
    if(flow)return ctx.reply(flow.step==='password'?tr(ctx,'Nhập mật khẩu tài khoản:','Enter your password:'):tr(ctx,'Nhập tên đăng nhập:','Enter your username:'));
    const member=await getAuthorizedMember(ctx.from.id);
    if(!member)return ctx.reply(tr(ctx,'Đã chọn Tiếng Việt. Gửi /start để yêu cầu truy cập hoặc đăng nhập.','English selected. Send /start to request access or sign in.'),loginKeyboard(ctx));
    const [[live]]=await pool.execute('SELECT 1 FROM support_sessions WHERE account_id=? AND chat_id=? AND live_until>CURRENT_TIMESTAMP',[member.id,ctx.from.id]);
    if(live)return ctx.reply(tr(ctx,'Đã chọn Tiếng Việt. Gửi /endchat để kết thúc hỗ trợ.','English selected. Use /endchat to end live chat.'));
    pendingCategorySearch.delete(ctx.from.id);
    return renderScreen(ctx,welcome(ctx,member.username),homeOptions(ctx));
  }
  // Public entry points: /start and explicit marketing consent controls.
  const commandText = ctx.message?.text?.trim() || '';
  if (/^\/(start|consent|stop)(?:@\w+)?(?:\s|$)/i.test(commandText)) return next();

  const assignedAccount = await getMemberAccountForTelegram(ctx.from.id);
  const account=assignedAccount&&Number(assignedAccount.is_active)?await getAuthorizedMember(ctx.from.id):null;
  // Only a private chat already opened by an operator can receive guest messages.
  // Never pass login steps, commands or catalogue callbacks to the guest inbox.
  if(!account&&!authFlows.has(ctx.from.id)&&(!assignedAccount||Number(assignedAccount.is_active))){
    if(/^\/endchat(?:@\w+)?$/i.test(commandText)){
      await pauseGuest(pool,ctx.from.id);
      return ctx.reply(tr(ctx,'Đã kết thúc trò chuyện. Gửi /start để tiếp tục.','Chat ended. Send /start to continue.'));
    }
    const plain=commandText&&!commandText.startsWith('/');
    const photoId=choosePhoto(ctx.message?.photo);
    if(plain||photoId){
      const text=photoId?ctx.message.caption||'':commandText;
      if(await receiveGuest(pool,ctx.from.id,{messageId:ctx.message.message_id,text,photoId},LIVE_MINUTES))return;
    }
  }
  if (!assignedAccount) {
    authFlows.delete(ctx.from.id);
    if (ctx.callbackQuery) {
      await ctx.answerCbQuery(tr(ctx,'Telegram này chưa được Admin cấp quyền.',"Access has not been granted yet.")).catch(() => {});
      await ctx.reply(tr(ctx,'🔒 Tài khoản Telegram của bạn chưa được cấp quyền sử dụng NHATLINH MEMBER. Vui lòng gửi /start để đăng ký yêu cầu truy cập.',"🔒 Send /start to request access to Nhật Linh."));
    } else if (ctx.message) {
      await ctx.reply(tr(ctx,'🔒 Bạn chưa được cấp quyền sử dụng NHATLINH MEMBER. Vui lòng gửi /start để đăng ký yêu cầu truy cập.',"🔒 Send /start to request access to Nhật Linh."));
    }
    return;
  }

  if (!Number(assignedAccount.is_active)) {
    authFlows.delete(ctx.from.id);
    if (ctx.callbackQuery) await ctx.answerCbQuery(tr(ctx,'Tài khoản đã bị Admin khóa.',"Account disabled.")).catch(() => {});
    else if (ctx.message) await ctx.reply(tr(ctx,'🔒 Tài khoản của bạn hiện đang bị Admin khóa. Vui lòng liên hệ quản trị viên.',"🔒 Your account is disabled. Please contact an administrator."));
    return;
  }

  if (account) {
    ctx.state.memberAccount = account;
    if(ctx.chat?.type!=='private'||authFlows.has(ctx.from.id))return next();
    const callback=ctx.callbackQuery?.data||'';
    const end=callback.match(/^client:endchat:(\d+)$/);
    const resume=/^\/(?:search|categories)(?:@\w+)?$/i.test(commandText)||['client:home','client:search','client:categories'].includes(callback);
    const exit=resume||!!end||/^\/endchat(?:@\w+)?$/i.test(commandText);
    if(callback==='client:logout'||/^\/logout(?:@\w+)?$/i.test(commandText))return next();
    const plain=commandText&&!commandText.startsWith('/');
    const photoId=choosePhoto(ctx.message?.photo);
    if(ctx.message?.photo&&!photoId)return ctx.reply(tr(ctx,'Ảnh quá lớn. Hãy gửi ảnh nhỏ hơn ở chế độ Ảnh.',"Image too large. Send a smaller image as a photo."));
    const pending=(plain||photoId)&&supportPending.get(ctx.from.id);
    if(pending){
      supportPending.delete(ctx.from.id);
      if(pending.until<Date.now()||pending.accountId!==account.id)return ctx.reply(tr(ctx,'Đã hết thời gian nhập. Gửi /support để nhắn lại.',"Request expired. Use /support to try again."));
    }
    const action=await routeCustomer(pool,account.id,ctx.from.id,{
      activity:plain?'SEARCH':callback==='client:home'?'HOME':'BROWSE',
      messageId:ctx.message?.message_id,photoId,
      text:plain||photoId?(pending?.topic||'')+(photoId?ctx.message.caption||'':commandText):null,
      request:!!pending,exit,liveId:end?Number(end[1]):undefined
    });
    if(resume&&action==='CLOSED')return next();
    if(action==='BOT'){
      if(photoId)return ctx.reply(tr(ctx,'Ảnh chưa gửi cho nhân viên. Gõ /support rồi gửi lại ảnh để yêu cầu hỗ trợ.',"Photo not sent. Use /support and send the photo again."));
      return next();
    }
    pendingCategorySearch.delete(ctx.from.id);
    if(action==='RECEIVED')return;
    if(action==='REQUESTED')return ctx.reply(tr(ctx,'✓ Đã chuyển tin cho nhân viên. Bạn sẽ nhận phản hồi tại đây.',"✓ Sent to our team. We will reply here."),Markup.inlineKeyboard([[Markup.button.callback(tr(ctx,'Nhắn thêm',"Send more"),'client:support')],homeButton(ctx)]));
    if(action==='LIVE'){
      const hint=tr(ctx,'Đang chat với nhân viên. Hãy gửi văn bản, ảnh ở chế độ Ảnh hoặc dùng /endchat để tra cứu.',"Live chat is active. Send text or photos, or use /endchat to search.");
      return ctx.callbackQuery?ctx.answerCbQuery(hint):ctx.reply(hint);
    }
    if(action==='STALE')return ctx.answerCbQuery(tr(ctx,'Nút này thuộc phiên cũ. Gửi /endchat để kết thúc phiên hiện tại.',"This button is from an earlier session. Use /endchat to end the current chat."));
    if(ctx.callbackQuery)await ctx.answerCbQuery();
    const notice=action==='EXPIRED'?tr(ctx,'Phiên hỗ trợ đã hết hạn. Tin vừa rồi chưa gửi cho nhân viên. Gửi /support nếu cần hỗ trợ tiếp.',"Chat expired. Your message was not sent to staff. Use /support to start again."):tr(ctx,'Đã trở lại chế độ tra cứu.',"You can search again.");
    return ctx.reply(notice+'\n\n'+welcome(ctx,account.username),homeOptions(ctx));
  }

  // Assigned accounts without an active session may authenticate; no other feature is exposed.
  const isLogin = ctx.message?.text?.trim() === '/login' || ctx.callbackQuery?.data === 'client:login';
  if (isLogin || (authFlows.has(ctx.from.id)&&commandText&&!commandText.startsWith('/')))return next();

  if (ctx.callbackQuery) await ctx.answerCbQuery(tr(ctx,'Bạn cần đăng nhập để sử dụng bot.',"Please sign in first.")).catch(() => {});
  await ctx.reply(tr(ctx,'🔐 Tài khoản đã được Admin cấp quyền. Vui lòng đăng nhập để tiếp tục.',"🔐 Access granted. Please sign in to continue."), loginKeyboard(ctx));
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


async function renderScreen(ctx,message,keyboard){
  if(ctx.callbackQuery?.message){
    try{return await ctx.editMessageText(message,keyboard)}
    catch(error){if(String(error.description||error.message).includes('message is not modified'))return}
  }
  return ctx.reply(message,keyboard);
}

function screen(command,callback,handler){
  clientBot.command(command,handler);
  clientBot.action('client:'+callback,async ctx=>{
    await ctx.answerCbQuery();
    return handler(ctx);
  });
}
function drawList(ctx,params){
  const list=productList(ctx,params);
  return renderScreen(ctx,list.text,list.keyboard);
}
async function showSearchResults(ctx,result,query,categoryId,page=0){
  const term=Array.from(query).slice(0,180).join('');
  if(!result.total){
    const back=categoryId?'client:cat:'+categoryId+':0':'client:categories';
    return renderScreen(ctx,tr(ctx,'Không tìm thấy sản phẩm cho “','No matches for “')+term+'”.\n'+
      tr(ctx,'Thử tách các từ hoặc nhờ nhân viên tìm giúp.','Try separating the words or ask our team for help.'),
      Markup.inlineKeyboard([supportButton(ctx),[button(tr(ctx,'‹ Danh mục','‹ Categories'),back)],homeButton(ctx)]));
  }
  return drawList(ctx,{title:'🔎 '+term+' · '+result.total+tr(ctx,' sản phẩm',' results'),
    products:result.rows,page,pages:Math.ceil(result.total/pageSize),prefix:'client:searchpage:',categoryId});
}

clientBot.command('consent',async ctx=>{
  await grantMarketingConsent(ctx.from);
  return ctx.reply(tr(ctx,'✅ Đã đăng ký thông báo. Gửi /stop để ngừng nhận.','✅ Announcements enabled. Use /stop to unsubscribe.'));
});
clientBot.command('stop',async ctx=>{
  await revokeMarketingConsent(ctx.from);
  return ctx.reply(tr(ctx,'🔕 Bạn đã tắt thông báo. Gửi /consent để bật lại.','🔕 Announcements are off. Send /consent to resume.'));
});
screen('help','help',ctx=>renderScreen(ctx,help(ctx),Markup.inlineKeyboard([homeButton(ctx),switchButton(ctx)])));

clientBot.start(async ctx=>{
  await upsertTelegramContact(ctx.from);
  await markStart(pool,ctx.from.id);
  const preference=await hasMarketingConsent(ctx.from.id)
    ?tr(ctx,'\n\n🔔 Thông báo đang bật. Gửi /stop để tắt.','\n\n🔔 Announcements are on. Use /stop to unsubscribe.')
    :tr(ctx,'\n\n🔕 Thông báo đang tắt. Gửi /consent để bật lại.','\n\n🔕 Announcements are off. Use /consent to resume.');
  authFlows.delete(ctx.from.id);
  pendingCategorySearch.delete(ctx.from.id);
  const account=await getAuthorizedMember(ctx.from.id);
  if(account){
    await routeCustomer(pool,account.id,ctx.from.id,{exit:true});
    await userId(ctx);
    return ctx.reply(welcome(ctx,account.username)+preference,homeOptions(ctx));
  }
  const request=await registerMemberAccessRequest(ctx.from);
  if(request.status==='approved'){
    if(!request.active)return ctx.reply(tr(ctx,'🔒 Tài khoản bị khóa. Hãy liên hệ quản trị viên.','🔒 Account disabled. Please contact an administrator.'),Markup.inlineKeyboard([switchButton(ctx)]));
    return ctx.reply(tr(ctx,'🔐 Đã cấp quyền. Đăng nhập để tiếp tục.','🔐 Access granted. Sign in to continue.')+preference,loginKeyboard(ctx));
  }
  const name=[ctx.from.first_name,ctx.from.last_name].filter(Boolean).join(' ');
  return ctx.reply(tr(ctx,'👋 Nhật Linh · Đăng ký truy cập\n\nĐã gửi yêu cầu cho quản trị viên. Nhân viên có thể nhắn cho bạn tại đây. Đăng nhập sau khi được cấp tài khoản để tra cứu sản phẩm.',
    '👋 Nhật Linh · Request access\n\nYour request has been sent. Staff can message you here. Sign in after approval to browse products.')+
    '\n\n'+name+(ctx.from.username?' · @'+ctx.from.username:'')+'\nTelegram ID · '+ctx.from.id+preference,Markup.inlineKeyboard([switchButton(ctx)]));
});

screen('search','search',ctx=>{
  pendingCategorySearch.delete(ctx.from.id);
  return renderScreen(ctx,tr(ctx,'🔎 TÌM KIẾM\nNhập tên sản phẩm, P/N, model, thương hiệu hoặc thông số. Tách nhiều lựa chọn bằng dấu phẩy.',
    '🔎 SEARCH\nEnter a product name, P/N, model, brand or specification. Separate alternatives with commas.')+
    '\n\n'+tr(ctx,'Ví dụ','Examples')+' · 1.92T, 3.84T',Markup.inlineKeyboard([homeButton(ctx)]));
});
function categoryRows(ctx,items){
  const rows=[];
  for(let i=0;i<items.length;i+=2)rows.push(items.slice(i,i+2).map(item=>button('📁 '+catalogText(ctx,item.name),'client:cat:'+item.id+':0')));
  return rows;
}
async function showBrowser(ctx,data){
  pendingCategorySearch.delete(ctx.from.id);
  const view=browse(ctx,await browseProducts(),data,pageSize);
  return renderScreen(ctx,view.text,view.keyboard);
}
screen('categories','categories',ctx=>showBrowser(ctx));
clientBot.action(/^nl:[\w.-]*:(?:m|l|type|size|brand):\d+$/,async ctx=>{
  await ctx.answerCbQuery();
  return showBrowser(ctx,ctx.match[0]);
});
clientBot.action('client:tree',async ctx=>{
  await ctx.answerCbQuery();
  const rows=categoryRows(ctx,await getTopCategories());
  rows.push([button(tr(ctx,'« Danh mục','« Categories'),'client:categories')],homeButton(ctx));
  return renderScreen(ctx,tr(ctx,'▦ Danh mục · Chọn nhóm hàng','▦ Categories · Choose a category'),Markup.inlineKeyboard(rows));
});
const localDate=(ctx,value)=>value?new Date(value).toLocaleString(tr(ctx,'vi-VN','en-GB'),{timeZone:'Asia/Ho_Chi_Minh'}):'—';
screen('profile','profile',async ctx=>{
  const a=await getMemberProfile(ctx.from.id);
  if(!a)return ctx.reply(tr(ctx,'Không tìm thấy hồ sơ.','Profile not found.'));
  const name=[a.first_name,a.last_name].filter(Boolean).join(' ')||'—';
  const lines=[tr(ctx,'👤 Tài khoản','👤 Account'),tr(ctx,'Tên đăng nhập','Username')+' · '+a.username,
    'Telegram · '+name+(a.telegram_username?' (@'+a.telegram_username+')':''),'ID · '+a.telegram_user_id,
    Number(a.is_active)?tr(ctx,'Đang hoạt động','Active'):tr(ctx,'Đã khóa','Disabled'),
    tr(ctx,'Ngày cấp','Created')+' · '+localDate(ctx,a.created_at)];
  return renderScreen(ctx,lines.join('\n'),Markup.inlineKeyboard([
    [button(tr(ctx,'Lịch sử','History'),'client:access-log'),button(tr(ctx,'Đăng xuất','Sign out'),'client:logout')],switchButton(ctx),homeButton(ctx)]));
});
screen('history','access-log',async ctx=>{
  const rows=await listMemberAccessHistory(ctx.from.id,20);
  return renderScreen(ctx,tr(ctx,'🕘 Lịch sử truy cập','🕘 Sign-in history')+'\n'+
    (rows.map(r=>(r.event_type==='LOGIN'?tr(ctx,'🔐 Đăng nhập','🔐 Sign in'):tr(ctx,'🚪 Đăng xuất','🚪 Sign out'))+
      ' · '+localDate(ctx,r.created_at)).join('\n')||tr(ctx,'Chưa có lịch sử.','No history yet.')),Markup.inlineKeyboard([homeButton(ctx)]));
});
screen('logout','logout',async ctx=>{
  await endMemberSession(ctx.from.id);
  for(const map of [searchSessions,authFlows,pendingCategorySearch,supportPending])map.delete(ctx.from.id);
  return renderScreen(ctx,tr(ctx,'🚪 Đã đăng xuất. Gửi /login để đăng nhập lại.','🚪 Signed out. Use /login to sign in again.'),loginKeyboard(ctx));
});
clientBot.command('login',ctx=>ctx.reply(tr(ctx,'Nhấn nút để đăng nhập.','Tap below to sign in.'),loginKeyboard(ctx)));
clientBot.action('client:login',async ctx=>{
  await ctx.answerCbQuery();
  await pauseGuest(pool,ctx.from.id,true);
  authFlows.set(ctx.from.id,{step:'username',updatedAt:Date.now()});
  return ctx.reply(tr(ctx,'Nhập tên đăng nhập được cấp:','Enter your assigned username:'));
});
clientBot.action('client:home',async ctx=>{
  await ctx.answerCbQuery();
  pendingCategorySearch.delete(ctx.from.id);
  return renderScreen(ctx,welcome(ctx,ctx.state.memberAccount.username),homeOptions(ctx));
});
clientBot.action('client:noop',ctx=>ctx.answerCbQuery());
clientBot.action(/^client:cat:(\d+):(\d+)$/,async ctx=>{
  await ctx.answerCbQuery();
  const id=Number(ctx.match[1]),page=Number(ctx.match[2]);
  const children=await getChildCategories(id);
  if(children.length){
    const rows=categoryRows(ctx,children);
    rows.push([button(tr(ctx,'🔎 Tìm trong nhóm này','🔎 Search this category'),'client:catsearch:'+id)],[button(tr(ctx,'« Danh mục gốc','« Original categories'),'client:tree')],homeButton(ctx));
    return renderScreen(ctx,tr(ctx,'▦ Chọn nhóm con','▦ Choose a subcategory'),Markup.inlineKeyboard(rows));
  }
  const total=await getCategoryProductCount(id);
  const products=await getProductsByCategory(id,pageSize,page*pageSize);
  return drawList(ctx,{title:tr(ctx,'▦ Danh mục','▦ Categories')+' · '+total,products,page,
    pages:Math.ceil(total/pageSize),prefix:'client:cat:'+id+':',categoryId:id});
});
clientBot.action(/^client:catsearch:(\d+)$/,async ctx=>{
  await ctx.answerCbQuery();
  pruneSessions(pendingCategorySearch);
  pendingCategorySearch.set(ctx.from.id,{categoryId:Number(ctx.match[1]),createdAt:Date.now()});
  return renderScreen(ctx,tr(ctx,'Nhập từ khóa trong nhóm này, ví dụ 1.92T, 3.84T.','Enter search terms in this category, e.g. 1.92T, 3.84T.'),Markup.inlineKeyboard([homeButton(ctx)]));
});

clientBot.action(/^client:searchpage:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const session = getSearchSession(ctx.from.id);
  if (!session) return ctx.reply(tr(ctx,'Phiên tìm kiếm đã hết. Vui lòng tìm kiếm lại.',"Search expired. Please search again."));
  const page = Number(ctx.match[1]);
  const result = session.categoryId
    ? session.queries.length > 1
      ? await searchProductsAnyInCategory(session.categoryId, session.queries, pageSize, page * pageSize)
      : await searchProductsInCategory(session.categoryId, session.query, pageSize, page * pageSize)
    : session.queries.length > 1
      ? await searchProductsAny(session.queries, pageSize, page * pageSize)
      : await searchProducts(session.query, pageSize, page * pageSize);
  const pages = Math.max(1, Math.ceil(result.total / pageSize));
  if (page < 0 || page >= pages) return;
  session.total = result.total;
  session.createdAt = Date.now();
  await showSearchResults(ctx, result, session.query, session.categoryId, page);
});

async function showFavorites(ctx, page = 0) {
  const uid = await userId(ctx);
  const [[countRow]] = await pool.execute(
    'SELECT COUNT(*) AS total FROM user_favorites uf JOIN products p ON p.id = uf.product_id WHERE uf.bot_user_id = ? AND p.is_active = 1',
    [uid]
  );
  const total = Number(countRow.total || 0);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.max(0, Math.min(Number(page) || 0, pages - 1));
  const [products] = await pool.execute(
    'SELECT p.id,p.name,p.sku FROM user_favorites uf JOIN products p ON p.id = uf.product_id WHERE uf.bot_user_id = ? AND p.is_active = 1 ORDER BY uf.created_at DESC LIMIT ? OFFSET ?',
    [uid, pageSize, safePage * pageSize]
  );
  return drawList(ctx,{title:tr(ctx,'⭐ Đã lưu','⭐ Saved')+' · '+total,products,page:safePage,pages,
    prefix:'client:favorites:page:',stock:false});
}

// Carry the current page on the message itself, including after a favorite toggle.
function listOrigin(ctx){
  const buttons=ctx.callbackQuery?.message?.reply_markup?.inline_keyboard?.flat()||[];
  return buttons.map(b=>b.callback_data).find(s=>/^(nl:[\w.-]+:l:\d+|client:(?:searchpage|favorites:page|cat:\d+):\d+)$/.test(s));
}
async function showProductDetails(ctx, product, origin=listOrigin(ctx)) {
  await productViewed(pool,ctx.state.memberAccount.id,ctx.from.id,product.id);
  await recordLookup(pool,ctx,null,1,[product]);
  const uid = await userId(ctx);
  const [[favorite]] = await pool.execute(
    'SELECT 1 FROM user_favorites WHERE bot_user_id = ? AND product_id = ? LIMIT 1',
    [uid, product.id]
  );
  const summary=Number(product.show_specs)!==0&&product.short_description;
  const lines = [
    productName(ctx,product),
    stockLabel(product,ctx.state.lang),
    catalogText(ctx,summary)||null,
    '',
    product.sku ? 'P/N: ' + partNumber(product) : null,
    product.model ? 'Model: ' + product.model : null,
    product.brand_name ? tr(ctx,'Thương hiệu: ',"Brand: ") + product.brand_name : null,
    tr(ctx,'Danh mục: ',"Category: ") + catalogText(ctx,publicCategory(product,ctx.state.lang)),
    product.warranty ? tr(ctx,'Bảo hành: ',"Warranty: ") + catalogText(ctx,product.warranty) : null,
  ];
  const specs=product.attributes.filter(a=>!summary||a.value!==summary);
  if (Number(product.show_specs) !== 0 && specs.length) {
    lines.push('', tr(ctx,'THÔNG SỐ KỸ THUẬT',"SPECIFICATIONS"),
      ...specs.map(item => '• ' + specLabel(ctx,item.name) + ': ' + (catalogText(ctx,item.value) ?? '—') + (item.unit ? ' ' + item.unit : '')));
  }
  const favoriteButton = favorite
    ? Markup.button.callback(tr(ctx,'★ Bỏ lưu',"★ Remove"), 'client:favorite:remove:' + product.id)
    : Markup.button.callback(tr(ctx,'☆ Lưu sản phẩm',"☆ Save"), 'client:favorite:add:' + product.id);
  const title='<b>'+html(lines.shift())+'</b>';
  const full=lines.filter(line=>line!==null).join('\n');
  const details=Array.from(full).length>3350?Array.from(full).slice(0,3300).join('')+tr(ctx,'…\nNhắn nhân viên để xem thêm thông số.','…\nAsk our team for more specifications.'):full;
  const [[sample]]=await pool.execute('SELECT COUNT(*) AS n FROM product_samples WHERE product_id=?',[product.id])
    .catch(error=>{if(error.code==='ER_NO_SUCH_TABLE')return [[]];throw error});
  return renderScreen(ctx,title+'\n\n'+html(details), {parse_mode:'HTML',...Markup.inlineKeyboard([
    ...(sample?.n?[[button(tr(ctx,'📷 Xem ảnh mẫu','📷 View samples')+' ('+sample.n+')','client:samples:'+product.id)]]:[]),
    [favoriteButton, Markup.button.callback(tr(ctx,'💬 Hỏi nhân viên',"💬 Ask staff"),'client:support:'+product.id)],
    [Markup.button.callback(tr(ctx,'☎ Thông tin liên hệ',"☎ Contact details"), 'client:contact:' + product.id)],
    [...(origin?[button(tr(ctx,'« Quay lại','« Back'),origin)]:[]),...homeButton(ctx)]
  ])});
}

clientBot.action(/^client:samples:(\d+)$/,async ctx=>{
  await ctx.answerCbQuery();
  const [rows]=await pool.execute(`SELECT s.jpeg,p.sku FROM product_samples s
    JOIN products p ON p.id=s.product_id AND p.is_active=1
    WHERE s.product_id=? ORDER BY s.slot LIMIT 10`,[Number(ctx.match[1])]);
  if(!rows.length)return ctx.reply(tr(ctx,'Không còn ảnh mẫu.','Samples unavailable.'));
  const caption=tr(ctx,'Ảnh mẫu','Samples')+' · '+rows[0].sku;
  if(rows.length===1)return ctx.replyWithPhoto({source:rows[0].jpeg},{caption});
  return ctx.replyWithMediaGroup(rows.map(({jpeg},i)=>({type:'photo',media:{source:jpeg},...(i?{}:{caption})})));
});

clientBot.action(/^ni:(\d+):([\w.-]+):(\d+)$/,async ctx=>{
  await ctx.answerCbQuery();
  const product=await getProductDetails(Number(ctx.match[1]));
  const origin='nl:'+ctx.match[2]+':l:'+ctx.match[3];
  if(!product)return showBrowser(ctx,origin);
  return showProductDetails(ctx,product,origin);
});
clientBot.action(/^client:product:(\d+)(?::((?:searchpage|favorites:page|cat:\d+):\d+))?$/, async ctx => {
  await ctx.answerCbQuery();
  const product = await getProductDetails(Number(ctx.match[1]));
  if (!product) return renderScreen(ctx, tr(ctx,'Không tìm thấy sản phẩm.',"Product not found."), Markup.inlineKeyboard([homeButton(ctx)]));
  return showProductDetails(ctx, product,ctx.match[2]?'client:'+ctx.match[2]:listOrigin(ctx));
});

clientBot.action(/^client:contact:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const product = await getProductDetails(Number(ctx.match[1]));
  const contact = await contactGet();
  if (!product) return ctx.reply(tr(ctx,'Sản phẩm không còn khả dụng.',"This product is no longer available."));
  if (!contact) return ctx.reply(tr(ctx,'Chưa có thông tin người liên hệ.',"Contact details are unavailable."));
  const phone = String(contact.phone || '').replace(/[^+\d]/g, '');
  const buttons = [];
  if (phone) buttons.push([{ text: tr(ctx,'Sao chép số điện thoại',"Copy phone number"), copy_text: { text: phone } }]);
  if (contact.email) buttons.push([{ text: tr(ctx,'Sao chép email',"Copy email"), copy_text: { text: contact.email } }]);
  const origin=listOrigin(ctx);
  if(origin)buttons.push([button(tr(ctx,'« Danh sách','« Results'),origin)]);
  buttons.push([Markup.button.callback(tr(ctx,'‹ Chi tiết sản phẩm',"‹ Product details"), 'client:product:' + product.id)], homeButton(ctx));
  await renderScreen(ctx,
    tr(ctx,'☎ Nhật Linh  ·  Liên hệ\nSản phẩm: ',"☎ Nhật Linh · Contact\nProduct: ") + productName(ctx,product) +
    tr(ctx,'\nNgười liên hệ: ',"\nContact: ") + contact.contact_name +
    tr(ctx,'\nĐiện thoại: ',"\nPhone: ") + contact.phone +
    (contact.email ? '\nEmail: ' + contact.email : '') +
    (contact.note ? tr(ctx,'\nGhi chú: ',"\nNote: ") + contact.note : '') +
    tr(ctx,'\n\nChọn nút tương ứng để sao chép số điện thoại hoặc email.',"\n\nUse the buttons below to copy the phone number or email address."),
    Markup.inlineKeyboard(buttons)
  );
});

screen('favorites','favorites',ctx=>showFavorites(ctx,0));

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
  if (!product) return renderScreen(ctx, tr(ctx,'Sản phẩm không còn khả dụng.',"This product is no longer available."), Markup.inlineKeyboard([homeButton(ctx)]));
  return showProductDetails(ctx, product);
});


async function askSupport(ctx){
  if(ctx.callbackQuery)await ctx.answerCbQuery();
  if(!ctx.state.memberAccount||ctx.chat?.type!=='private')return;
  const product=ctx.match?.[1]?await getProductDetails(Number(ctx.match[1])):null;
  const topic=product?tr(ctx,'Sản phẩm #',"Product #")+product.id+' · '+productName(ctx,product)+'\n':'';
  pendingCategorySearch.delete(ctx.from.id);
  for(const [id,entry] of supportPending)if(entry.until<Date.now())supportPending.delete(id);
  supportPending.set(ctx.from.id,{accountId:ctx.state.memberAccount.id,topic,until:Date.now()+300000});
  return renderScreen(ctx,tr(ctx,'💬 Nhật Linh · Hỗ trợ','💬 Nhật Linh · Support')+'\n\n'+topic+
    tr(ctx,'Gửi một tin nhắn hoặc ảnh trong 5 phút tới để chuyển cho nhân viên. Không gửi mật khẩu hoặc mã xác thực.',
      'Your next message or photo within 5 minutes goes to our team. Never share passwords or verification codes.'),
    Markup.inlineKeyboard([[button(tr(ctx,'Hủy và về trang chủ','Cancel and go home'),'client:home')]]));
}
clientBot.command('support',askSupport);
clientBot.action(/^client:support(?::(\d+))?$/,askSupport);
clientBot.on('text', async ctx => {
  const authFlow = authFlows.get(ctx.from.id);
  if (authFlow) {
    const value = ctx.message.text.trim();
    if (authFlow.step === 'username') {
      if (!value || value.startsWith('/')) return ctx.reply(tr(ctx,'Vui lòng nhập tên đăng nhập hợp lệ.',"Please enter a valid username."));
      await pauseGuest(pool,ctx.from.id,true);
      authFlows.set(ctx.from.id, { step: 'password', username: value, updatedAt: Date.now() });
      return ctx.reply(tr(ctx,'Nhập mật khẩu tài khoản:',"Enter your password:"));
    }
    if (authFlow.step === 'password') {
      authFlows.delete(ctx.from.id);
      try { await ctx.deleteMessage(); } catch {}
      const ok = await verifyMemberLogin(authFlow.username, value, ctx.from.id);
      if(!ok)await pauseGuest(pool,ctx.from.id);
      if (!ok) return ctx.reply(tr(ctx,'❌ Thông tin đăng nhập không đúng hoặc Telegram này chưa được Admin cấp quyền. Vui lòng kiểm tra username, mật khẩu và liên hệ Admin nếu cần đặt lại mật khẩu.',"❌ Sign-in failed. Check your username and password or contact an administrator for access."));
      await establishMemberSession(authFlow.username, ctx.from.id);
      await pauseGuest(pool,ctx.from.id);
      const member=await getAuthorizedMember(ctx.from.id);
      if(member)await routeCustomer(pool,member.id,ctx.from.id,{exit:true});
      await userId(ctx);
      return ctx.reply(welcome(ctx,authFlow.username),homeOptions(ctx));
    }
  }
  const query = ctx.message.text.trim();
  if (!query || query.startsWith('/')) return;
  // Comma-separated terms are alternatives (OR); spaces within a term retain existing AND matching.
  const queries = [...new Set(query.split(',').map(term => term.trim()).filter(Boolean))];
  if (!queries.length) return ctx.reply(tr(ctx,'Vui lòng nhập ít nhất một từ khóa hợp lệ.',"Enter at least one valid search term."));
  if (queries.length > 10) return ctx.reply(tr(ctx,'Bạn chỉ có thể tìm tối đa 10 từ khóa trong một lần.',"Use up to 10 search terms at a time."));
  const pending = pendingCategorySearch.get(ctx.from.id);
  const categoryId = pending && Date.now() - pending.createdAt <= SESSION_TTL_MS ? pending.categoryId : null;
  pendingCategorySearch.delete(ctx.from.id);

  const greeting=/^(hi|hello|hey|xin chào|chào|alo)[!?. ]*$/iu.test(query);
  const result = greeting?{rows:[],total:0}:categoryId
    ? queries.length > 1
      ? await searchProductsAnyInCategory(categoryId, queries, pageSize, 0)
      : await searchProductsInCategory(categoryId, queries[0], pageSize, 0)
    : queries.length > 1
      ? await searchProductsAny(queries, pageSize, 0)
      : await searchProducts(queries[0], pageSize, 0);

  await recordLookup(pool,ctx,query,greeting?null:result.total,result.rows);
  if(greeting)return ctx.reply(tr(ctx,'Xin chào! Bạn cần tìm sản phẩm nào?','Hello! Which product can we help you find?'),homeOptions(ctx));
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
