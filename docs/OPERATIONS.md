# Vận hành và kiểm tra NHATLINH Telegram Bot

## 1. Kiểm tra sau khi cập nhật mã nguồn

Trên máy chạy bot:

```powershell
git pull --ff-only origin main
npm install
npm run check
npm start
```

`npm run check` kiểm tra cú pháp các module chính và chạy bộ unit test. Khi khởi động, ứng dụng kiểm tra kết nối MariaDB trước khi khởi chạy hai bot.

Không đưa file `.env`, token Telegram hoặc mật khẩu database lên GitHub.

## 2. Sao lưu MariaDB trước khi cập nhật dữ liệu

Mở PowerShell tại thư mục dự án. Dùng đúng host, user và tên database trong file `.env`:

```powershell
mysqldump -h 127.0.0.1 -P 3306 -u root -p --single-transaction --routines --triggers TEN_DATABASE > backup-nhatlinh.sql
```

Nếu XAMPP không thêm thư mục MySQL vào PATH, gọi `mysqldump.exe` bằng đường dẫn đầy đủ trong thư mục `xampp\\mysql\\bin`.

Giữ bản sao lưu ở nơi riêng tư, không commit vào repository.

## 3. Khôi phục bản sao lưu

Chỉ thực hiện khi đã xác nhận đúng database đích. Khôi phục có thể ghi đè dữ liệu hiện tại:

```powershell
mysql -h 127.0.0.1 -P 3306 -u root -p TEN_DATABASE < backup-nhatlinh.sql
```

Sau khi khôi phục, khởi động bot và kiểm tra một số sản phẩm, danh mục, tồn kho và lịch sử thao tác.

## 4. Cài đặt tính năng chiến dịch Telegram (migration 006)

Sao lưu database trước, sau đó cập nhật mã nguồn trên máy chạy bot. Chạy migration một lần:

```powershell
npm run migrate:telegram
```

Lệnh chỉ áp dụng migration `006_telegram_campaign_foundation.sql`; nếu đã áp dụng thì sẽ báo đã tồn tại và không chạy lại. Migration có DDL nên MySQL/MariaDB có thể commit từng câu lệnh; nếu bị gián đoạn, chạy lại lệnh sau khi xử lý nguyên nhân. Không xóa các bảng mới để thử lại.

Sau migration, chạy `npm run check` rồi `npm start`. Scheduler được khởi chạy cùng Member Bot và sử dụng thời gian UTC trong database; múi giờ hiển thị mặc định là `Asia/Ho_Chi_Minh`.

**Lưu ý:** migration phải được chạy thủ công sau khi backup; `npm start` không tự ý thay đổi schema.

## 5. Kiểm tra nghiệp vụ sau triển khai

- Client Bot: tìm sản phẩm, mở chi tiết, theo dõi/bỏ theo dõi, chuyển trang và xem thông tin liên hệ.
- Admin Bot: tìm sản phẩm theo từ khóa, category_id, brand_id và trạng thái; thử chuyển trang.
- Danh mục: xem danh sách nhiều trang, thêm/đổi tên/ẩn/khôi phục; xác nhận không thể ẩn danh mục còn sản phẩm hoặc danh mục con.
- Tồn kho: khởi tạo, nhập, xuất, điều chỉnh; xác nhận không xuất vượt tồn khả dụng và không điều chỉnh thấp hơn lượng giữ chỗ.
- Excel: thử file hợp lệ, thiếu cột bắt buộc, stock âm/không nguyên, category không tồn tại, file quá 10 MB và file quá 5.000 dòng. Ô stock để trống phải tiếp tục mang nghĩa chưa khởi tạo tồn kho.
- Audit: thực hiện một thay đổi, kiểm tra log mới xuất hiện và chuyển trang.

## 6. Theo dõi lỗi

Giữ cửa sổ terminal hoặc log của tiến trình chạy bot. Khi có lỗi, lưu lại thời điểm, thao tác, thông báo lỗi và bước tái hiện; không gửi token, mật khẩu hoặc dữ liệu nhạy cảm trong báo cáo lỗi.
