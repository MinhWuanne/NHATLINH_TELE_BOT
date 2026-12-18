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
  [
    Markup.button.callback('📦 Sản phẩm', 'admin:products'),
    Markup.button.callback('📂 Danh mục', 'admin:categories')
  ],
  [
    Markup.button.callback('🏬 Tồn kho', 'admin:inventory'),
    Markup.button.callback('📥 Nhập Excel', 'admin:import')
  ],
  [
    Markup.button.callback('☎️ Thông tin liên hệ', 'admin:contact'),
    Markup.button.callback('📜 Lịch sử thao tác', 'admin:audit')
  ],
  [Markup.button.callback('🔄 Làm mới', 'admin:home')]
]);

export const adminSectionKeyboard = (section) => {
  const items = {
    products: [
      ['🔎 Tìm sản phẩm', 'admin:hint:product-search'],
      ['➕ Thêm sản phẩm', 'admin:hint:product-add'],
      ['✏️ Sửa / ẩn / khôi phục', 'admin:hint:product-edit'],
      ['🧩 Thông số kỹ thuật', 'admin:hint:product-specs']
    ],
    categories: [
      ['📋 Danh sách danh mục', 'admin:categories:list'],
      ['➕ Thêm danh mục', 'admin:hint:category-add'],
      ['✏️ Đổi tên danh mục', 'admin:hint:category-edit'],
      ['🙈 Ẩn / khôi phục danh mục', 'admin:hint:category-hide']
    ],
    inventory: [
      ['📋 Danh sách tồn kho', 'admin:hint:inventory-list'],
      ['🔎 Tìm sản phẩm', 'admin:hint:inventory-search'],
      ['📥 Nhập / khởi tạo tồn', 'admin:hint:stock-in'],
      ['📤 Xuất / điều chỉnh tồn', 'admin:hint:stock-out'],
      ['🕘 Lịch sử tồn kho', 'admin:hint:stock-history']
    ],
    import: [['📄 Hướng dẫn nhập Excel', 'admin:hint:import']],
    contact: [
      ['👁 Xem thông tin liên hệ', 'admin:contact:view'],
      ['✏️ Cập nhật thông tin liên hệ', 'admin:hint:contact-edit']
    ],
    audit: [['📜 Xem lịch sử thao tác', 'admin:audit:view']]
  };
  const rows = (items[section] || []).map(([label, data]) => [Markup.button.callback(label, data)]);
  rows.push([Markup.button.callback('⬅️ Về bảng điều khiển', 'admin:home')]);
  return Markup.inlineKeyboard(rows);
};
