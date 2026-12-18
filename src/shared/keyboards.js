import { Markup } from 'telegraf';

export const clientHomeKeyboard = () => Markup.inlineKeyboard([
  [
    Markup.button.callback('🔎  TÌM KIẾM SẢN PHẨM', 'client:search'),
    Markup.button.callback('▣  DANH MỤC SẢN PHẨM', 'client:categories')
  ],
  [
    Markup.button.callback('⭐  SẢN PHẨM ĐANG THEO DÕI', 'client:favorites'),
    Markup.button.callback('ℹ️  HƯỚNG DẪN', 'client:help')
  ]
]);

export const adminHomeKeyboard = () => Markup.inlineKeyboard([
  [Markup.button.callback('📦 Quản lý sản phẩm', 'admin:products')],
  [Markup.button.callback('📂 Quản lý danh mục', 'admin:categories')],
  [Markup.button.callback('🏬 Quản lý tồn kho', 'admin:inventory')],
  [Markup.button.callback('📥 Nhập dữ liệu Excel', 'admin:import')],
  [Markup.button.callback('📜 Lịch sử thao tác', 'admin:audit')]
]);
