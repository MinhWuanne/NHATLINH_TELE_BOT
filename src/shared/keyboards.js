import {switchData,switchLabel,tr} from '../services/client-language.js';
import { Markup } from 'telegraf';

export const clientHomeKeyboard = ctx => Markup.inlineKeyboard([
  [Markup.button.callback(tr(ctx,'🔎 Tìm sản phẩm','🔎 Search'),'client:search'),Markup.button.callback(tr(ctx,'▦ Danh mục','▦ Categories'),'client:categories')],
  [Markup.button.callback(tr(ctx,'⭐ Đã lưu','⭐ Saved'),'client:favorites'),Markup.button.callback(tr(ctx,'👤 Tài khoản','👤 Account'),'client:profile')],
  [Markup.button.callback(tr(ctx,'💬 Nhắn cho Nhật Linh','💬 Chat with Nhật Linh'),'client:support')],
  [Markup.button.callback(tr(ctx,'Hướng dẫn','Help'),'client:help'),Markup.button.callback(switchLabel(ctx),switchData(ctx))]
]);

export const adminHomeKeyboard = () => Markup.inlineKeyboard([
  [Markup.button.callback('📦 Sản phẩm', 'admin:products'), Markup.button.callback('📂 Danh mục', 'admin:categories')],
  [Markup.button.callback('🏬 Tồn kho', 'admin:inventory'), Markup.button.callback('📥 Nhập Excel', 'admin:import')],
  [Markup.button.callback('☎️ Thông tin liên hệ', 'admin:contact'), Markup.button.callback('📜 Lịch sử thao tác', 'admin:audit')],
  [Markup.button.callback('👤 Tài khoản Member', 'admin:accounts')],
  [Markup.button.callback('📘 Hướng dẫn & lệnh /', 'admin:help')],
  [Markup.button.callback('🔄 Làm mới', 'admin:home')]
]);

export const adminSectionKeyboard = (section) => {
  const items = {
    products: [
      ['🔎 Tìm / danh sách sản phẩm', 'admin:product:search'],
      ['➕ Thêm sản phẩm', 'admin:product:add'],
      ['🧩 Quản lý thông số', 'admin:product:specs']
    ],
    categories: [
      ['📋 Danh sách danh mục', 'admin:categories:list'],
      ['➕ Thêm danh mục', 'admin:category:add'],
      ['✏️ Đổi tên danh mục', 'admin:category:edit'],
      ['🙈 Ẩn / khôi phục danh mục', 'admin:category:visibility']
    ],
    inventory: [
      ['📋 Danh sách tồn kho', 'admin:inventory:list'],
      ['🔎 Tìm sản phẩm trong kho', 'admin:inventory:search'],
      ['📥 Khởi tạo / nhập tồn', 'admin:inventory:in'],
      ['📤 Xuất / điều chỉnh tồn', 'admin:inventory:out'],
      ['🕘 Lịch sử tồn kho', 'admin:inventory:history']
    ],
    import: [['📄 Nhận file Excel', 'admin:import:start']],
    contact: [
      ['👁 Xem thông tin liên hệ', 'admin:contact:view'],
      ['✏️ Cập nhật thông tin liên hệ', 'admin:contact:edit']
    ],
    audit: [['📜 Xem lịch sử thao tác', 'admin:audit:view']]
  };
  const rows = (items[section] || []).map(([label, data]) => [Markup.button.callback(label, data)]);
  rows.push([Markup.button.callback('⬅️ Về bảng điều khiển', 'admin:home')]);
  return Markup.inlineKeyboard(rows);
};
