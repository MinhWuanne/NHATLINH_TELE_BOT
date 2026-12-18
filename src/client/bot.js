import { Telegraf, Markup } from 'telegraf';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { clientHomeKeyboard } from '../shared/keyboards.js';
import { stockLabel, productListLine } from '../shared/format.js';
import {
  getTopCategories, getChildCategories, getProductsByCategory,
  searchProducts, getProductDetails
} from '../services/catalog.service.js';

export const clientBot = new Telegraf(env.clientBotToken);

async function registerUser(ctx) {
  const u = ctx.from;
  await pool.execute(
    `INSERT INTO bot_users (telegram_id, username, first_name, last_name, language_code)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE username=VALUES(username), first_name=VALUES(first_name),
       last_name=VALUES(last_name), language_code=VALUES(language_code), last_seen_at=CURRENT_TIMESTAMP`,
    [u.id, u.username ?? null, u.first_name ?? null, u.last_name ?? null, u.language_code ?? null]
  );
}

clientBot.start(async ctx => {
  await registerUser(ctx);
  await ctx.reply(
    '👋 Chào mừng bạn đến với hệ thống tra cứu hàng hóa.\n\nTìm theo tên sản phẩm, mã hàng, model hoặc duyệt theo danh mục.',
    clientHomeKeyboard()
  );
});

clientBot.action('client:home', async ctx => {
  await ctx.answerCbQuery();
  await ctx.editMessageText('🏠 **Tra cứu hàng hóa**\nBạn muốn thực hiện thao tác nào?', {
    parse_mode: 'Markdown', ...clientHomeKeyboard()
  });
});

clientBot.action('client:search', async ctx => {
  await ctx.answerCbQuery();
  await ctx.reply('🔎 Nhập tên sản phẩm, mã hàng, model hoặc thông số cần tìm.\nVí dụ: SSD 1TB, Xeon, RAM DDR4.');
});

clientBot.action('client:categories', async ctx => {
  await ctx.answerCbQuery();
  const categories = await getTopCategories();
  if (!categories.length) return ctx.reply('Danh mục chưa được khởi tạo.');
  const buttons = categories.map(c => [Markup.button.callback(`📁 ${c.name}`, `client:cat:${c.id}:0`)]);
  buttons.push([Markup.button.callback('⬅️ Trang chủ', 'client:home')]);
  await ctx.reply('📂 **Chọn nhóm hàng**', { parse_mode: 'Markdown', ...Markup.inlineKeyboard(buttons) });
});

clientBot.action(/^client:cat:(\d+):(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const categoryId = Number(ctx.match[1]);
  const page = Number(ctx.match[2]);
  const children = await getChildCategories(categoryId);
  if (children.length) {
    const buttons = children.map(c => [Markup.button.callback(`📁 ${c.name}`, `client:cat:${c.id}:0`)]);
    buttons.push([Markup.button.callback('⬅️ Nhóm hàng', 'client:categories')]);
    return ctx.reply('Chọn danh mục con:', Markup.inlineKeyboard(buttons));
  }
  const products = await getProductsByCategory(categoryId, env.productsPerPage, page * env.productsPerPage);
  if (!products.length) return ctx.reply(
    'Chưa có sản phẩm trong danh mục này.',
    Markup.inlineKeyboard([[Markup.button.callback('⬅️ Danh mục', 'client:categories')]])
  );
  const body = products.map((p, i) => productListLine(p, page * env.productsPerPage + i + 1)).join('\n\n');
  const buttons = products.map(p => [Markup.button.callback(`Xem: ${p.name.slice(0, 48)}`, `client:product:${p.id}`)]);
  const nav = [];
  if (page > 0) nav.push(Markup.button.callback('◀️ Trước', `client:cat:${categoryId}:${page - 1}`));
  if (products.length === env.productsPerPage) nav.push(Markup.button.callback('Tiếp ▶️', `client:cat:${categoryId}:${page + 1}`));
  if (nav.length) buttons.push(nav);
  buttons.push([Markup.button.callback('⬅️ Danh mục', 'client:categories')]);
  await ctx.reply(`📦 **Sản phẩm**\n\n${body}`, { parse_mode: 'Markdown', ...Markup.inlineKeyboard(buttons) });
});

clientBot.action(/^client:product:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();
  const p = await getProductDetails(Number(ctx.match[1]));
  if (!p) return ctx.reply('Không tìm thấy sản phẩm hoặc sản phẩm đã ngừng kinh doanh.');
  const lines = [
    `📦 **${p.name}**`,
    p.sku ? `Mã sản phẩm: ${p.sku}` : null,
    p.model ? `Model: ${p.model}` : null,
    p.brand_name ? `Thương hiệu: ${p.brand_name}` : null,
    `Danh mục: ${p.category_name}`,
    p.warranty ? `Bảo hành: ${p.warranty}` : null,
    p.condition_status ? `Tình trạng: ${p.condition_status}` : null,
    p.origin ? `Xuất xứ: ${p.origin}` : null,
    '', stockLabel(p),
    ...(p.attributes.length ? ['', '**Thông số kỹ thuật**', ...p.attributes.map(a =>
      `• ${a.name}: ${a.value ?? '—'}${a.unit ? ` ${a.unit}` : ''}`
    )] : []),
    p.short_description ? `\n${p.short_description}` : null
  ].filter(x => x !== null);
  await ctx.reply(lines.join('\n'), {
    parse_mode: 'Markdown',
    ...Markup.inlineKeyboard([[Markup.button.callback('⬅️ Trang chủ', 'client:home')]])
  });
});

clientBot.action('client:favorites', async ctx => {
  await ctx.answerCbQuery();
  await ctx.reply('Chức năng sản phẩm đã lưu sẽ được bổ sung ở giai đoạn tiếp theo.');
});
clientBot.action('client:help', async ctx => {
  await ctx.answerCbQuery();
  await ctx.reply('Bạn có thể nhập trực tiếp tên, mã sản phẩm, model hoặc thông số để tra cứu.');
});

clientBot.on('text', async ctx => {
  const query = ctx.message.text.trim();
  if (!query || query.startsWith('/')) return;
  const products = await searchProducts(query, env.productsPerPage);
  await pool.execute(
    'INSERT INTO search_logs (query_text, result_count) VALUES (?, ?)',
    [query.slice(0, 500), products.length]
  );
  if (!products.length) return ctx.reply('Không tìm thấy sản phẩm phù hợp. Hãy thử mã hàng, model hoặc từ khóa ngắn hơn.');
  const body = products.map((p, i) => productListLine(p, i + 1)).join('\n\n');
  const buttons = products.map(p => [Markup.button.callback(
    `Xem chi tiết: ${p.name.slice(0, 40)}`, `client:product:${p.id}`
  )]);
  buttons.push([
    Markup.button.callback('🔎 Tìm từ khóa khác', 'client:search'),
    Markup.button.callback('🏠 Trang chủ', 'client:home')
  ]);
  await ctx.reply(`🔍 **Kết quả tra cứu** (${products.length})\n\n${body}`, {
    parse_mode: 'Markdown', ...Markup.inlineKeyboard(buttons)
  });
});
