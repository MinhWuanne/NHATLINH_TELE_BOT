**Bản Web Admin nội bộ NL-01 đến NL-06** · [Xem trước, giới hạn Wi-Fi, mời nhân viên, tự khởi động và phục hồi dữ liệu](docs/VAN-HANH-LAN.md). Chỉ hỗ trợ WEB_ACCESS=BOTH. Các hướng dẫn cũ về DEVICE, NETWORK và truy cập từ xa không áp dụng cho bản này.

**[Cài máy chủ Windows tại công ty](docs/CONG-TY.md)** · Web Admin nội bộ, DuckDNS, Telegram, sao lưu và khởi động cùng Windows.

# Nhật Linh Web Admin

**Người tiếp quản bắt đầu tại [Bàn giao dự án](docs/BAN-GIAO.md)** để nắm phạm vi Telegram, luồng Excel và AMIS, giới hạn hạ tầng miễn phí và tiêu chí nghiệm thu. Ngân sách 0 đồng, không dùng tên miền riêng. Web Admin là kênh chính, Admin Bot là kênh phụ. MySQL hiện ở localhost. Chưa có máy chạy 24/7.

[Hướng dẫn tạo Super Admin, giới hạn mạng, ghép trình duyệt và chuyển nguồn chạy](docs/WEB-ADMIN.md). Dự án dự kiến khoảng 400 sản phẩm, 100 người dùng Telegram và 3–7 quản trị viên. Khi có máy chủ 24/7, máy cá nhân có thể làm nguồn dự phòng. Nút kết nối trực tiếp MISA trên web đang ở mức yêu cầu.

[Tham khảo khi có máy chủ Ubuntu 24.04](docs/VPS.md)

Xem [hướng dẫn chạy thử và triển khai](HUONG-DAN.md). Chạy `npm run demo` để thử và `npm run web` để quản lý hai bot trên MySQL sau khi hoàn tất migration đến 014 và tạo tài khoản bằng `npm run web:admin -- bootstrap`. Không chạy đồng thời npm start với Web Admin. Lệnh npm start cũng chạy Web Admin.

**Bản 015** dùng chung [tìm kiếm sản phẩm](docs/WEB-ADMIN.md#tìm-kiếm-sản-phẩm) cho Telegram và Web Admin. Thử `winsvr`, `win svr` hoặc `Windows Server`. Nếu đã chạy bản 014, chỉ cần cập nhật mã và khởi động lại. Không có migration mới.

**Bản 014** thêm cảnh báo tra cứu không có kết quả trong Hộp thư, hiển thị đoạn trao đổi trước khi tiếp quản, nút Việt / English và danh sách tên sản phẩm đầy đủ. Từ 013, sao lưu MySQL rồi chạy [014_client_context.sql](database/migrations/014_client_context.sql). [Hướng dẫn](docs/WEB-ADMIN.md#hộp-thư-và-hỗ-trợ-trực-tiếp).

**Bản 013** thêm ảnh hai chiều trong Hộp thư và album thông báo tối đa 10 ảnh. Từ 012, sao lưu MySQL rồi chạy [013_support_photos.sql](database/migrations/013_support_photos.sql) trước khi khởi động. [Hướng dẫn thao tác](docs/WEB-ADMIN.md#ảnh-trong-thông-báo-telegram).

**Bản 012** thêm [hỗ trợ trực tiếp trong Hộp thư](docs/WEB-ADMIN.md#hộp-thư-và-hỗ-trợ-trực-tiếp). Sao lưu MySQL trước khi cập nhật. Khi khởi động, hệ thống tự dọn lịch sử hỗ trợ quá 30 ngày hoặc vượt 100 tin mỗi cuộc trò chuyện.

# NhatLinh Telegram Product Catalogue

Hai Telegram bot dùng chung một MySQL database:

- **Client Bot**: duyệt danh mục, tìm sản phẩm, xem thông số và trạng thái tồn kho.
- **Admin Bot**: giới hạn theo Telegram ID; quản lý sản phẩm, danh mục, thành viên, tồn kho và thông báo.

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
npm ci --ignore-scripts
npm run check
npm run web:admin -- bootstrap
npm run web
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
- [x] Admin Bot: xác thực Telegram ID và quản trị
- [x] Script import dữ liệu danh mục đã chuẩn hóa
- [x] Admin thêm, sửa, ẩn và hiện sản phẩm/danh mục
- [x] Admin điều chỉnh tồn kho và lịch sử giao dịch
- [x] Danh sách theo dõi sản phẩm
- [ ] Lịch sử tìm kiếm gần đây trên giao diện khách


## Các nghiệp vụ Admin/Member mới
- Admin: quản lý danh mục; thêm/sửa/ẩn/hiện sản phẩm; sửa thông số; ẩn/hiện toàn bộ thông số chi tiết; quản lý người liên hệ; quản lý tồn kho; xem nhật ký.
- Member: duyệt danh mục, tìm độc lập hoặc trong danh mục (bao gồm danh mục con), xem chi tiết, xin thông tin liên hệ và quản lý danh sách theo dõi.
- Excel: gửi file .xlsx trong Admin Bot với caption /import. Hiện tại quy trình nhập tạo sản phẩm mới, không cập nhật đè sản phẩm cũ. Cột tối thiểu: category_id, name; cột tùy chọn: sku, model, brand, short_description, stock. Ô stock trống = chưa cập nhật; số 0 = tồn kho đã xác nhận bằng 0.
- Migration cho database cũ cần kiểm tra phiên bản hiện tại và áp dụng các migration còn thiếu theo thứ tự. Xem [hướng dẫn nâng cấp](docs/VPS.md).
- Hướng dẫn thao tác: `docs/USER_GUIDE.md`.

## Ảnh mẫu và thông báo

Khởi động lại Web Admin bằng `npm run web` trước khi bật bot. Lần đầu cần quyền CREATE TABLE cho bảng product_samples. Sao lưu bảng này cùng dữ liệu sản phẩm. Trong danh sách sản phẩm, chọn **Ảnh mẫu**, dán hoặc chọn tối đa 10 ảnh, sắp xếp rồi lưu. Khách mở chi tiết và bấm **Xem ảnh mẫu**. Gỡ ảnh không thu hồi ảnh đã gửi.

Quản trị viên mở **Chiến dịch** trên Admin Bot hoặc /campaigns để xem lịch, xác nhận người nhận và đọc báo cáo. Lệnh /campaign_activate chỉ hướng dẫn mở giao diện. Tạm dừng giữ các lần gửi lại và lịch chưa chạy. Đợt đã bắt đầu vẫn gửi tiếp. Khi tiếp tục, lịch trễ hơn 60 giây được bỏ qua.

Một tiến trình gửi tối đa 10 yêu cầu đồng thời, dự trù 25 tin/giây kể cả từng ảnh trong album. Telegram có thể yêu cầu chờ thêm. Không cam kết giờ hiển thị trên thiết bị. Thử trước với nhóm thử riêng, không chọn toàn bộ khách khi kiểm tra.

## Thông báo riêng mặc định bật

Khách đã mở bot bằng /start có thể nhận thông báo khi quản trị viên chọn gửi riêng. Khách dùng /stop để tắt và /consent để bật lại. /start không thay đổi lựa chọn đã lưu. Hệ thống loại khách đã tắt hoặc bị chặn khi xem trước, chốt danh sách và gửi. Lịch đã kích hoạt giữ danh sách cũ.

Khởi động lại Web Admin để tự tạo bảng telegram_announcement_opt_outs. Giữ bảng này khi sao lưu. Bản cũ có thể không lưu /stop nếu khách chưa từng đăng ký. Rà soát các yêu cầu từ chối còn lưu ngoài hệ thống trước khi gửi diện rộng.

## Soạn tin giới thiệu song ngữ

Chọn sản phẩm → Soạn thông báo. Kiểm tra tên sản phẩm và sửa nội dung tiếng Việt và tiếng Anh nếu cần. Các dòng Telegram, WhatsApp, WeChat, Team để trống sẽ được ẩn. Dùng **Ghi nhớ liên hệ** hoặc lưu nháp để lưu cho riêng tài khoản Web Admin. Xóa giá trị rồi ghi nhớ để bỏ liên hệ. Bản nháp đã lưu giữ nguyên nội dung.

Tin riêng theo ngôn ngữ khách chọn trên bot khi xử lý đợt gửi. Nhóm và khách chưa chọn ngôn ngữ nhận bản tiếng Việt. Lịch cũ chỉ có một bản vẫn dùng nội dung gốc. Khởi động Web Admin với quyền tạo bảng campaign_english và web_quote_contacts.

## Dịch tự động trong Web Admin

Mở Web Admin bằng Chrome trên máy tính qua địa chỉ 127.0.0.1, localhost hoặc HTTPS. Trong **Soạn tin giới thiệu**, nếu có nút **Tải gói dịch**, bấm một lần và chờ tải xong. Nhập tiếng Việt rồi dừng khoảng 0,65 giây. Bản English sẽ cập nhật. Mẫu chuẩn và tên hàng đã chọn dùng bản dịch danh mục. Các câu mới dùng Translator API trên máy, không yêu cầu khóa API. Kiểm tra lại mã hàng, thương hiệu và thông số trước khi lưu.

Sửa English sẽ tắt tự dịch. **Dịch lại** yêu cầu xác nhận trước khi thay bản đã chỉnh tay. Nếu trình duyệt không có gói dịch, dùng mẫu và sửa English thủ công. Liên hệ được ghép sau khi dịch.
