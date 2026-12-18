# NhatLinh Telegram Product Catalogue

Hai Telegram bot dùng chung một MySQL database:

- **Client Bot**: duyệt danh mục, tìm sản phẩm, xem thông số và trạng thái tồn kho.
- **Admin Bot**: giới hạn theo Telegram ID; hiện có menu quản trị nền để tiếp tục triển khai.

Phạm vi hiện tại không bao gồm giá bán, giỏ hàng, đơn hàng hoặc thanh toán.

## Công nghệ
- Node.js 20+
- Telegraf 4
- MySQL 8+
- mysql2 / dotenv

## Cài đặt
1. Cài Node.js 20 trở lên và MySQL 8.
2. Chạy `database/schema.sql`.
3. Sao chép `.env.example` thành `.env`, điền token mới và thông tin DB.
4. Chạy:

```powershell
npm install
npm run check
npm start
```

## Import danh mục Excel
Dữ liệu nguồn đã được chuẩn hóa thành `database/catalog-import.json` trong gói dự án chuẩn bị trước đó. Đặt file này vào thư mục `database` trước khi chạy:

```powershell
npm run import:catalog:check
npm run import:catalog
```

Không import sheet Tổng hợp cùng các sheet danh mục thành các bộ sản phẩm riêng: các sheet chi tiết chỉ dùng để bổ sung thuộc tính. Ô tồn kho trống có nghĩa là chưa xác nhận, không phải tồn kho bằng 0.

## Quy tắc tồn kho
- `is_initialized = 0`: chưa cập nhật.
- `is_initialized = 1` và khả dụng bằng 0: hết hàng.
- `is_initialized = 1` và khả dụng lớn hơn 0: còn hàng.

Không dùng tài khoản MySQL root không mật khẩu trong môi trường thực tế. Không commit `.env`, bot token hoặc API key.

## Trạng thái
- [x] Database schema và kết nối MySQL
- [x] Client Bot: menu, duyệt danh mục, phân trang, tìm kiếm, chi tiết sản phẩm
- [x] Hiển thị ba trạng thái tồn kho
- [x] Admin Bot: xác thực Telegram ID và menu khung
- [x] Script import dữ liệu danh mục đã chuẩn hóa
- [ ] Admin CRUD sản phẩm/danh mục
- [ ] Admin điều chỉnh tồn kho và lịch sử giao dịch
- [ ] Bộ lọc nâng cao, favorites và recent searches
