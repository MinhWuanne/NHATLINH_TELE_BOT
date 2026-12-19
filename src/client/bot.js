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
import { registerMemberAccessRequest, establishMemberSession, getAuthorizedMember, getMemberAccountForTelegram, verifyMemberLogin } from '../services/member-auth.service.js';

export const clientBot = new Telegraf(env.clientBotToken);
clientBot.catch((error, ctx) => {
  console.error('Client bot update failed:', error);
  return ctx.reply('Đã xảy ra lỗi khi xử lý yêu cầu. Vui lòng thử lại sau.').catch(replyError => {
    console.error('Client bot error reply failed:', replyError);
  });
});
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
  pruneAuthFlows();
  if (!ctx.from) return next();

  // /start is the only entry point available to an unassigned Telegram account.
  const isStart = ctx.message?.text?.trim().startsWith('/start');
  if (isStart) return next();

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
    return next();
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
  const label = Array.from('#' + product.id + ' · ' + product.name).slice(0, 64).join('');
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
  return [Markup.button.callback('⬅️ TRANG CHỦ', 'client:home')];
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
      ? [[Markup.button.callback('⬅️ QUAY LẠI DANH MỤC', 'client:cat:' + categoryId + ':0')], homeButton()]
      : [[Markup.button.callback('📂 QUAY LẠI NHÓM HÀNG', 'client:categories')], homeButton()];
    return renderScreen(ctx,
      '🔎 KHÔNG TÌM THẤY SẢN PHẨM PHÙ HỢP\nTừ khóa: ' + query +
      '\nBạn có thể thử từ khóa khác hoặc quay lại danh mục.',
      Markup.inlineKeyboard(back)
    );
  }

  const buttons = result.rows.map(product => [productButton(product)]);
  const nav = [];
  if (page > 0) nav.push(Markup.button.callback('◀️ TRƯỚC', 'client:searchpage:' + (page - 1)));
  nav.push(Markup.button.callback('Trang ' + (page + 1) + '/' + pages, 'client:noop'));
  if (page + 1 < pages) nav.push(Markup.button.callback('SAU ▶️', 'client:searchpage:' + (page + 1)));
  if (nav.length) buttons.push(nav);
  if (categoryId) buttons.push([Markup.button.callback('🔎 TÌM LẠI TRONG DANH MỤC', 'client:catsearch:' + categoryId)]);
  buttons.push(homeButton());

  const message = '🔍 KẾT QUẢ TÌM KIẾM\nTừ khóa: ' + query +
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

clientBot.command('help', async ctx => ctx.reply('🔎 NHATLINH PRODUCT CATALOG\n\n/start — Mở giao diện chính\n/help — Xem hướng dẫn\n\nBạn có thể tìm kiếm sản phẩm, duyệt danh mục, xem chi tiết và theo dõi sản phẩm.'));

clientBot.start(async ctx => {
  authFlows.delete(ctx.from.id);
  const account = await getAuthorizedMember(ctx.from.id);
  if (account) {
    await userId(ctx);
    return ctx.reply('⚡ **NHATLINH | PRODUCT CATALOG**\\n━━━━━━━━━━━━━━━━━━\\nChào mừng '+account.username+' quay lại. Chọn chức năng bên dưới.', { parse_mode: 'Markdown', ...clientHomeKeyboard() });
  }
  const request = await registerMemberAccessRequest(ctx.from);
  if (request.status === 'approved') {
    if (!request.active) return ctx.reply('🔒 Tài khoản '+request.username+' hiện đang bị Admin khóa. Vui lòng liên hệ Admin.');
    if (!request.sessionActive) return ctx.reply('🔐 Tài khoản '+request.username+' đã được cấp quyền nhưng phiên đăng nhập chưa hoạt động. Bấm Đăng nhập để xác thực lại.', loginKeyboard());
    return ctx.reply('Tài khoản đã được cấp quyền. Vui lòng gửi /start lại để mở menu.');
  }
  const displayName = [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ') || 'Chưa cung cấp';
  return ctx.reply('👋 **NHATLINH | ĐĂNG KÝ TRUY CẬP**\n━━━━━━━━━━━━━━━━━━\nYêu cầu truy cập của bạn đã được gửi đến quản trị viên.\n\n**Thông tin Telegram đã gửi:**\n• Tên hiển thị: ' + displayName + '\n• Username: ' + (ctx.from.username ? '@' + ctx.from.username : 'Chưa thiết lập') + '\n• Telegram ID: ' + ctx.from.id + '\n\nQuản trị viên sẽ kiểm tra thông tin và cấp tài khoản nếu được duyệt. Bạn vui lòng giữ cuộc trò chuyện này và chờ thông báo. Nếu chưa có username, bạn nên thiết lập trong Telegram để quản trị viên dễ tìm và liên hệ.', { parse_mode: 'Markdown' });

});

clientBot.command('login', async ctx => ctx.reply('Nhấn nút bên dưới để đăng nhập.', loginKeyboard()));
clientBot.action('client:login', async ctx => {
  await ctx.answerCbQuery();
  authFlows.set(ctx.from.id, { step: 'username', updatedAt: Date.now() });
  await ctx.reply('Nhập tên đăng nhập được Admin cấp:');
});

clientBot.action('client:home', async ctx => {
  await ctx.answerCbQuery();
  const message = '⚡ **NHATLINH | MENU**\n━━━━━━━━━━━━━━━━━━\nChọn chức năng bạn muốn sử dụng.';
  try {
    await ctx.editMessageText(message, { parse_mode: 'Markdown', ...clientHomeKeyboard() });
  } catch (error) {
    if (String(error.description || error.message).includes('message is not modified')) return;
    await ctx.reply(message, { parse_mode: 'Markdown', ...clientHomeKeyboard() });
  }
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
  await renderScreen(ctx, '📂 NHÓM HÀNG SẢN PHẨM', Markup.inlineKeyboard(rows));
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
    rows.push([Markup.button.callback('🔎 TÌM TRONG NHÓM NÀY', 'client:catsearch:' + id)]);
    rows.push(homeButton());
    const keyboard = Markup.inlineKeyboard(rows);
    try { return await ctx.editMessageText('📂 DANH MỤC CON', keyboard); }
    catch (e) {
      if (String(e.description || e.message).includes('message is not modified')) return;
      return ctx.reply('📂 DANH MỤC CON', keyboard);
    }
  }

  const total = await getCategoryProductCount(id);
  const pages = Math.max(1, Math.ceil(total / env.productsPerPage));
  const products = await getProductsByCategory(id, env.productsPerPage, page * env.productsPerPage);
  if (!total || !products.length) {
    return renderScreen(ctx, 'Danh mục này chưa có sản phẩm.', Markup.inlineKeyboard([
      [Markup.button.callback('⬅️ QUAY LẠI DANH MỤC', 'client:categories')],
      homeButton()
    ]));
  }

  const rows = products.map(product => [productButton(product)]);
  const nav = [];
  if (page > 0) nav.push(Markup.button.callback('◀️ TRƯỚC', 'client:cat:' + id + ':' + (page - 1)));
  nav.push(Markup.button.callback('Trang ' + (page + 1) + '/' + pages, 'client:noop'));
  if (page + 1 < pages) nav.push(Markup.button.callback('SAU ▶️', 'client:cat:' + id + ':' + (page + 1)));
  rows.push(nav);
  rows.push([Markup.button.callback('🔎 TÌM TRONG DANH MỤC', 'client:catsearch:' + id)]);
  rows.push(homeButton());

  const message = '📦 SẢN PHẨM TRONG DANH MỤC\nTổng: ' + total + ' sản phẩm | Trang ' + (page + 1) + '/' + pages;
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

clientBot.action(/^client:product:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const product = await getProductDetails(Number(ctx.match[1]));
  if (!product) return renderScreen(ctx, 'Không tìm thấy sản phẩm.', Markup.inlineKeyboard([homeButton()]));
  const lines = [
    '📦 ' + product.name,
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
  const message = lines.filter(line => line !== null).join('\n');
  const keyboard = {
    ...Markup.inlineKeyboard([
      [Markup.button.callback('⭐ THEO DÕI SẢN PHẨM', 'client:favorite:add:' + product.id)],
      [Markup.button.callback('💬 XIN THÔNG TIN LIÊN HỆ', 'client:contact:' + product.id)],
      homeButton()
    ])
  };
  try { await ctx.editMessageText(message, keyboard); }
  catch (error) {
    if (String(error.description || error.message).includes('message is not modified')) return;
    await ctx.reply(message, keyboard);
  }
});

clientBot.action(/^client:contact:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const product = await getProductDetails(Number(ctx.match[1]));
  const contact = await contactGet();
  if (!product) return ctx.reply('Sản phẩm không còn khả dụng.');
  if (!contact) return ctx.reply('Chưa có thông tin người liên hệ.');
  await renderScreen(ctx,
    '💬 THÔNG TIN LIÊN HỆ XIN GIÁ\nSản phẩm: ' + product.name +
    '\nNgười liên hệ: ' + contact.contact_name +
    '\nĐiện thoại: ' + contact.phone +
    (contact.email ? '\nEmail: ' + contact.email : '') +
    (contact.note ? '\n' + contact.note : ''),
    Markup.inlineKeyboard([[Markup.button.callback('⬅️ QUAY LẠI SẢN PHẨM', 'client:product:' + product.id)], homeButton()])
  );
});

clientBot.action(/^client:favorite:add:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const uid = await userId(ctx);
  await pool.execute(
    'INSERT IGNORE INTO user_favorites(bot_user_id, product_id) SELECT ?, id FROM products WHERE id = ? AND is_active = 1',
    [uid, Number(ctx.match[1])]
  );
  await renderScreen(ctx, '⭐ **ĐÃ THÊM VÀO DANH SÁCH THEO DÕI**\nBạn có thể mở mục Sản phẩm đang theo dõi ở menu chính để xem hoặc bỏ theo dõi.', { parse_mode: 'Markdown', ...Markup.inlineKeyboard([[Markup.button.callback('⬅️ QUAY LẠI SẢN PHẨM', 'client:product:' + Number(ctx.match[1]))], homeButton()]) });
});

clientBot.action(/^client:favorite:remove:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const uid = await userId(ctx);
  await pool.execute('DELETE FROM user_favorites WHERE bot_user_id = ? AND product_id = ?', [uid, Number(ctx.match[1])]);
  await renderScreen(ctx, 'Đã bỏ theo dõi.', Markup.inlineKeyboard([[Markup.button.callback('⭐ DANH SÁCH ĐANG THEO DÕI', 'client:favorites')], homeButton()]));
});

async function showFavorites(ctx, page = 0, edit = false) {
  const uid = await userId(ctx);
  const [[count]] = await pool.execute(
    'SELECT COUNT(*) AS total FROM user_favorites f JOIN products p ON p.id=f.product_id WHERE f.bot_user_id=? AND p.is_active=1',
    [uid]
  );
  const total = Number(count.total || 0);
  const pages = Math.max(1, Math.ceil(total / env.productsPerPage));
  page = Math.max(0, Math.min(page, pages - 1));
  const [rows] = await pool.execute(
    `SELECT p.id, p.name, p.sku, b.name AS brand_name, ib.quantity_on_hand,
       ib.is_initialized, ib.quantity_reserved
     FROM user_favorites f
     JOIN products p ON p.id = f.product_id
     LEFT JOIN brands b ON b.id = p.brand_id
     LEFT JOIN inventory_balances ib ON ib.product_id = p.id
       AND ib.warehouse_id = (SELECT id FROM warehouses WHERE code = ? LIMIT 1)
     WHERE f.bot_user_id = ? AND p.is_active = 1
     ORDER BY f.created_at DESC, f.product_id DESC
     LIMIT ? OFFSET ?`,
    [env.defaultWarehouseCode, uid, env.productsPerPage, page * env.productsPerPage]
  );
  if (!total) {
    const message = '⭐ **DANH SÁCH ĐANG THEO DÕI**\n━━━━━━━━━━━━━━━━━━\nBạn chưa theo dõi sản phẩm nào.\n\nMở một sản phẩm rồi bấm “Theo dõi sản phẩm” để lưu tại đây.';
    const keyboard = { parse_mode: 'Markdown', ...Markup.inlineKeyboard([
      [Markup.button.callback('▣ DANH MỤC SẢN PHẨM', 'client:categories')],
      homeButton()
    ]) };
    if (edit) {
      try { return await ctx.editMessageText(message, keyboard); }
      catch (error) {
        if (String(error.description || error.message).includes('message is not modified')) return;
      }
    }
    return ctx.reply(message, keyboard);
  }

  const buttons = [];
  for (const product of rows) {
    buttons.push([productButton(product)]);
    buttons.push([Markup.button.callback('❌ BỎ THEO DÕI · ' + product.name.slice(0, 35), 'client:favorite:remove:' + product.id + ':' + page)]);
  }
  const nav = [];
  if (page > 0) nav.push(Markup.button.callback('◀️ TRƯỚC', 'client:favorites:page:' + (page - 1)));
  nav.push(Markup.button.callback('Trang ' + (page + 1) + '/' + pages, 'client:noop'));
  if (page + 1 < pages) nav.push(Markup.button.callback('SAU ▶️', 'client:favorites:page:' + (page + 1)));
  buttons.push(nav);
  buttons.push(homeButton());
  const message = '⭐ **DANH SÁCH SẢN PHẨM ĐANG THEO DÕI**\n━━━━━━━━━━━━━━━━━━\nTổng: ' + total + ' sản phẩm | Trang ' + (page + 1) + '/' + pages + '\nChọn sản phẩm để xem chi tiết hoặc bỏ theo dõi.';
  const keyboard = { parse_mode: 'Markdown', ...Markup.inlineKeyboard(buttons) };
  if (edit) {
    try { return await ctx.editMessageText(message, keyboard); }
    catch (error) {
      if (String(error.description || error.message).includes('message is not modified')) return;
    }
  }
  return ctx.reply(message, keyboard);
}

clientBot.action('client:favorites', async ctx => {
  await ctx.answerCbQuery();
  await showFavorites(ctx, 0, true);
});

clientBot.action(/^client:favorites:page:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  await showFavorites(ctx, Number(ctx.match[1]), true);
});

clientBot.action(/^client:favorite:remove:(\d+):(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const uid = await userId(ctx);
  await pool.execute('DELETE FROM user_favorites WHERE bot_user_id = ? AND product_id = ?', [uid, Number(ctx.match[1])]);
  await showFavorites(ctx, Number(ctx.match[2]), true);
});

clientBot.action(/^client:favorite:remove:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const uid = await userId(ctx);
  await pool.execute('DELETE FROM user_favorites WHERE bot_user_id = ? AND product_id = ?', [uid, Number(ctx.match[1])]);
  await ctx.reply('Đã bỏ theo dõi.');
});
clientBot.action('client:help', async ctx => {
  await ctx.answerCbQuery();
  await renderScreen(ctx, 'Duyệt danh mục hoặc tìm kiếm; mở chi tiết để xem thông số, tồn kho, thông tin liên hệ và theo dõi sản phẩm.', Markup.inlineKeyboard([homeButton()]));
});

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
      if (!ok) return ctx.reply('❌ Thông tin đăng nhập không đúng hoặc Telegram này chưa được Admin cấp quyền.');
      await establishMemberSession(authFlow.username, ctx.from.id);
      await userId(ctx);
      return ctx.reply('✅ Đăng nhập thành công. Bạn sẽ không cần đăng nhập lại trừ khi Admin khóa hoặc thay đổi quyền.', { parse_mode: 'Markdown', ...clientHomeKeyboard() });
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

  const uid = await userId(ctx);
  await pool.execute(
    'INSERT INTO search_logs(bot_user_id, query_text, result_count) VALUES(?,?,?)',
    [uid, query.slice(0, 500), result.total]
  );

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
