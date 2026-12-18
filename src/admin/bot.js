import { Telegraf } from 'telegraf';
import { env } from '../config/env.js';
import { requireAdmin } from '../shared/access.js';
import { adminHomeKeyboard } from '../shared/keyboards.js';

export const adminBot = new Telegraf(env.adminBotToken);
adminBot.use(requireAdmin);

adminBot.start(async ctx => ctx.reply(
  '🛠 **NhatLinh Admin**\nChọn chức năng quản trị:',
  { parse_mode: 'Markdown', ...adminHomeKeyboard() }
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
  await ctx.reply(`📌 ${labels[ctx.match[1]]}\n\nPhân hệ này sẽ được triển khai ở bước tiếp theo.`, adminHomeKeyboard());
});
