import { scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { env } from '../config/env.js';
import { adminHomeKeyboard } from './keyboards.js';

const scrypt = promisify(scryptCallback);
const adminSessions = new Map();
const failedAttempts = new Map();
const SESSION_TTL_MS = 30 * 60 * 1000;
const LOCK_WINDOW_MS = 15 * 60 * 1000;
const MAX_PIN_ATTEMPTS = 5;

export function isAdmin(ctx) {
  return Boolean(ctx.from?.id && env.adminTelegramIds.has(ctx.from.id));
}

async function verifyPin(pin) {
  const derived = Buffer.from(await scrypt(String(pin), env.adminPinSalt, 64)).toString('hex');
  const expected = Buffer.from(env.adminPinHash, 'hex');
  const actual = Buffer.from(derived, 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function requireAdmin(ctx, next) {
  // Admin authentication and operations must never run in groups or channels.
  if (ctx.chat?.type !== 'private') {
    if (ctx.callbackQuery) await ctx.answerCbQuery('Admin Bot chỉ hoạt động trong cuộc trò chuyện riêng.').catch(()=>{});
    else if (ctx.message) await ctx.reply('🔒 Vì lý do bảo mật, Admin Bot chỉ hoạt động trong chat riêng với bot.');
    return;
  }

  if (!isAdmin(ctx)) {
    if (ctx.callbackQuery) await ctx.answerCbQuery('Bạn không có quyền quản trị.').catch(()=>{});
    else if (ctx.message) await ctx.reply('⛔ Telegram này không có quyền sử dụng Admin Bot.');
    return;
  }

  const id = ctx.from.id;
  const now = Date.now();
  const attempt = failedAttempts.get(id);
  if (attempt && now - attempt.startedAt < LOCK_WINDOW_MS && attempt.count >= MAX_PIN_ATTEMPTS) {
    if (ctx.message) await ctx.reply('🔒 Đã nhập sai PIN quá số lần cho phép. Thử lại sau 15 phút.');
    else if (ctx.callbackQuery) await ctx.answerCbQuery('Tạm khóa xác thực PIN.').catch(()=>{});
    return;
  }
  if (attempt && now - attempt.startedAt >= LOCK_WINDOW_MS) failedAttempts.delete(id);

  if (ctx.message?.text?.trim() === '/logout') {
    adminSessions.delete(id);
    await ctx.reply('🔒 Đã khóa phiên Admin. Gửi PIN để mở khóa lại.');
    return;
  }

  const session = adminSessions.get(id);
  if (session && now - session.lastActivityAt < SESSION_TTL_MS) {
    session.lastActivityAt = now;
    return next();
  }
  adminSessions.delete(id);

  if (ctx.message?.text && !ctx.message.text.startsWith('/')) {
    const pin = ctx.message.text.trim();
    try { await ctx.deleteMessage(); } catch {}
    if (!/^\d{6,12}$/.test(pin)) {
      await ctx.reply('🔐 Admin Bot đang khóa. Nhập mã PIN từ 6–12 chữ số để mở khóa:');
      return;
    }
    if (await verifyPin(pin)) {
      failedAttempts.delete(id);
      adminSessions.set(id, { lastActivityAt: now });
      await ctx.reply('✅ Xác thực Admin thành công. Phiên sẽ tự khóa sau 30 phút không hoạt động.\n\n🛠 NHATLINH ADMIN\nBảng điều khiển quản trị\n\nChọn nhóm chức năng bên dưới để bắt đầu.', adminHomeKeyboard());
      return;
    }
    const current = failedAttempts.get(id);
    failedAttempts.set(id, current && now-current.startedAt<LOCK_WINDOW_MS
      ? { startedAt: current.startedAt, count: current.count+1 }
      : { startedAt: now, count: 1 });
    await ctx.reply('❌ PIN không chính xác. Còn '+Math.max(0,MAX_PIN_ATTEMPTS-(failedAttempts.get(id)?.count||0))+' lần thử.');
    return;
  }

  if (ctx.callbackQuery) await ctx.answerCbQuery('Admin Bot đang khóa. Gửi /start và nhập PIN.').catch(()=>{});
  if (ctx.message) await ctx.reply('🔐 Xác thực Admin\nGửi mã PIN từ 6–12 chữ số để mở khóa. Phiên tự khóa sau 30 phút.');
}
