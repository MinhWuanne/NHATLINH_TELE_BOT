import { Telegraf } from 'telegraf';
import { env } from '../config/env.js';
import { requireAdmin } from '../shared/access.js';
import { adminHomeKeyboard } from '../shared/keyboards.js';
import {
  changeInventory, findInventoryProducts, getInventoryHistory,
  getInventoryProduct, listInventory
} from '../services/inventory.service.js';

export const adminBot = new Telegraf(env.adminBotToken);
adminBot.use(requireAdmin);

const inventoryHelp = [
  '📦 QUẢN LÝ TỒN KHO',
  '',
  '/inventory [trang] - Danh sách tồn kho',
  '/stockfind <SKU/tên/ID> - Tìm sản phẩm, lấy product_id',
  '/stock <product_id> - Xem tồn một sản phẩm',
  '/stockinit <product_id> <SL> [ghi chú] - Khởi tạo tồn lần đầu',
  '/stockin <product_id> <SL> [ghi chú] - Nhập kho',
  '/stockout <product_id> <SL> [ghi chú] - Xuất kho',
  '/stockadjust <product_id> <tồn thực tế> [ghi chú] - Điều chỉnh tồn',
  '/stockhistory <product_id> - Lịch sử biến động',
  '',
  'Lưu ý: SL là số nguyên không âm. Xuất kho không được vượt tồn khả dụng.'
].join('\n');

function stockStatus(row) {
  if (!row || !Number(row.is_initialized)) return '⚪ Chưa cập nhật tồn kho';
  const available = Number(row.quantity_available ?? 0);
  return available > 0 ? `🟢 Khả dụng: ${available.toLocaleString('vi-VN')}` : '🔴 Hết hàng';
}

function productLine(row) {
  const sku = row.sku ? ` · SKU: ${row.sku}` : '';
  return `#${row.id} · ${row.name}${sku}`;
}

function parseStockArgs(ctx) {
  const raw = ctx.message.text.replace(/^\/\w+(?:@\w+)?\s*/, '');
  const match = raw.match(/^(\d+)\s+(\d+)(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  return { productId: Number(match[1]), quantity: Number(match[2]), note: match[3]?.trim() || null };
}

function reportError(ctx, error) {
  return ctx.reply(`❌ ${error.message || 'Có lỗi xảy ra.'}`);
}

adminBot.start(async ctx => ctx.reply(
  '🛠 NhatLinh Admin\nChọn chức năng quản trị:',
  adminHomeKeyboard()
));

adminBot.action(/^admin:(products|categories|inventory|import|audit)$/, async ctx => {
  await ctx.answerCbQuery();
  const labels = {
    products: 'Quản lý sản phẩm',
    categories: 'Quản lý danh mục',
    inventory: 'Quản lý tồn kho',
    import: 'Nhập dữ liệu Excel',
    audit: 'Lịch sử thao tác'
  };
  if (ctx.match[1] === 'inventory') {
    return ctx.reply(inventoryHelp);
  }
  return ctx.reply(`📌 ${labels[ctx.match[1]]}\n\nPhân hệ này chưa được triển khai.`, adminHomeKeyboard());
});

adminBot.command('inventory', async ctx => {
  try {
    const page = Math.max(1, Number(ctx.message.text.split(/\s+/)[1]) || 1);
    const result = await listInventory(page, 10);
    const lines = result.rows.map(row =>
      `${productLine(row)}\n${stockStatus(row)}${Number(row.is_initialized) ? ` · Tồn: ${row.quantity_on_hand} · Giữ: ${row.quantity_reserved}` : ''}`
    );
    await ctx.reply(
      `📦 TỒN KHO · Trang ${result.page}\nTổng sản phẩm: ${result.total}\n\n${lines.join('\n\n') || 'Không có sản phẩm.'}\n\nDùng /inventory ${result.page + 1} để xem trang tiếp.\nDùng /stockfind để tìm sản phẩm.`
    );
  } catch (error) { await reportError(ctx, error); }
});

adminBot.command('stockfind', async ctx => {
  const query = ctx.message.text.replace(/^\/stockfind(?:@\w+)?\s*/, '').trim();
  if (!query) return ctx.reply('Cú pháp: /stockfind <SKU, tên hoặc product_id>');
  try {
    const rows = await findInventoryProducts(query, 10);
    if (!rows.length) return ctx.reply('Không tìm thấy sản phẩm phù hợp.');
    await ctx.reply(
      `🔎 KẾT QUẢ TÌM KIẾM (${rows.length})\n\n${rows.map(productLine).join('\n')}\n\nHãy dùng /stock <product_id>. Nếu SKU trùng, chọn đúng sản phẩm theo tên và ID.`
    );
  } catch (error) { await reportError(ctx, error); }
});

adminBot.command('stock', async ctx => {
  const id = Number(ctx.message.text.split(/\s+/)[1]);
  if (!Number.isSafeInteger(id) || id <= 0) return ctx.reply('Cú pháp: /stock <product_id>');
  try {
    const row = await getInventoryProduct(id);
    if (!row) return ctx.reply('Không tìm thấy sản phẩm.');
    await ctx.reply(
      `📦 ${productLine(row)}\nKho: ${row.warehouse_name || env.defaultWarehouseCode}\nTrạng thái: ${stockStatus(row)}\nTồn thực tế: ${row.is_initialized ? Number(row.quantity_on_hand).toLocaleString('vi-VN') : 'Chưa cập nhật'}\nĐang giữ: ${Number(row.quantity_reserved || 0).toLocaleString('vi-VN')}\nKhả dụng: ${row.is_initialized ? Number(row.quantity_available).toLocaleString('vi-VN') : 'Chưa xác định'}`
    );
  } catch (error) { await reportError(ctx, error); }
});

async function executeStockCommand(ctx, type) {
  const args = parseStockArgs(ctx);
  if (!args) {
    const command = { INITIALIZE: 'stockinit', IN: 'stockin', OUT: 'stockout', ADJUST: 'stockadjust' }[type];
    return ctx.reply(`Cú pháp: /${command} <product_id> <số lượng>${type === 'ADJUST' ? ' (tồn thực tế)' : ''} [ghi chú]`);
  }
  try {
    const result = await changeInventory({
      ...args, type, adminTelegramId: ctx.from.id
    });
    const action = { INITIALIZE: 'Khởi tạo tồn', IN: 'Nhập kho', OUT: 'Xuất kho', ADJUST: 'Điều chỉnh tồn' }[type];
    await ctx.reply(
      `✅ ${action} thành công\n${productLine(result.product)}\nKho: ${result.warehouse.name}\nTrước: ${result.before === null ? 'Chưa khởi tạo' : result.before}\nThay đổi: ${result.delta > 0 ? '+' : ''}${result.delta}\nSau: ${result.after}\nĐang giữ: ${result.reserved}\nKhả dụng: ${result.available}\nAdmin: ${ctx.from.id}`
    );
  } catch (error) { await reportError(ctx, error); }
}

adminBot.command('stockinit', ctx => executeStockCommand(ctx, 'INITIALIZE'));
adminBot.command('stockin', ctx => executeStockCommand(ctx, 'IN'));
adminBot.command('stockout', ctx => executeStockCommand(ctx, 'OUT'));
adminBot.command('stockadjust', ctx => executeStockCommand(ctx, 'ADJUST'));

adminBot.command('stockhistory', async ctx => {
  const id = Number(ctx.message.text.split(/\s+/)[1]);
  if (!Number.isSafeInteger(id) || id <= 0) return ctx.reply('Cú pháp: /stockhistory <product_id>');
  try {
    const rows = await getInventoryHistory(id, 15);
    if (!rows.length) return ctx.reply('Sản phẩm chưa có lịch sử biến động tồn kho.');
    const labels = { INITIALIZE: 'Khởi tạo', IN: 'Nhập', OUT: 'Xuất', ADJUST: 'Điều chỉnh', IMPORT: 'Import' };
    await ctx.reply(
      `📜 LỊCH SỬ TỒN KHO · #${id}\n\n${rows.map(row => {
        const date = new Date(row.created_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
        const delta = Number(row.quantity_delta);
        return `#${row.id} · ${labels[row.movement_type] || row.movement_type}\n${row.quantity_before ?? '—'} → ${row.quantity_after} (${delta > 0 ? '+' : ''}${delta})\nAdmin: ${row.admin_telegram_id ?? 'Không rõ'} · ${date}${row.note ? `\nGhi chú: ${row.note}` : ''}`;
      }).join('\n\n')}`
    );
  } catch (error) { await reportError(ctx, error); }
});
