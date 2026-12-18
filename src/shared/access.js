import { env } from '../config/env.js';

export function isAdmin(ctx) {
  return Boolean(ctx.from?.id && env.adminTelegramIds.has(ctx.from.id));
}

export async function requireAdmin(ctx, next) {
  if (!isAdmin(ctx)) {
    await ctx.reply('Bạn không có quyền sử dụng chức năng quản trị.');
    return;
  }
  return next();
}
