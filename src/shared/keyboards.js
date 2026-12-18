import { Markup } from 'telegraf';

export const clientHomeKeyboard = () => Markup.inlineKeyboard([
  [Markup.button.callback('🔎 Tra cứu sản phẩm', 'client:search')],
  [Markup.button.callback('📂 Danh mục sản phẩm', 'client:categories')],
  [Markup.button.callback('⭐ Sản phẩm đã lưu', 'client:favorites')],
  [Markup.button.callback('❓ Trợ giúp', 'client:help')]
]);

export const adminHomeKeyboard = () => Markup.inlineKeyboard([
  [Markup.button.callback('📦 Quản lý sản phẩm', 'admin:products')],
  [Markup.button.callback('📂 Quản lý danh mục', 'admin:categories')],
  [Markup.button.callback('🏬 Quản lý tồn kho', 'admin:inventory')],
  [Markup.button.callback('📥 Nhập dữ liệu Excel', 'admin:import')],
  [Markup.button.callback('📜 Lịch sử thao tác', 'admin:audit')]
]);
