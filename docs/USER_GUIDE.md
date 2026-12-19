# Hướng dẫn NhatLinh Telegram

## Member Bot
- /start mở menu.
- Chọn Danh mục sản phẩm để duyệt nhóm hàng và danh mục con.
- Menu Member hiển thị 2 nút mỗi hàng; nhóm hàng hiển thị 2 nút mỗi hàng, danh mục con 3 nút mỗi hàng. Nút Trang chủ luôn nằm riêng ở cuối.
- Danh sách sản phẩm hiển thị một sản phẩm mỗi hàng, kèm tổng số sản phẩm và số trang; có nút chuyển trang.
- Tìm kiếm chuẩn hóa dấu tiếng Việt và chữ hoa/thường, ưu tiên khớp chính xác rồi xếp hạng gần đúng theo từng từ khóa, mã hàng, model, mã định danh và thông số. Tìm trong danh mục chỉ trả kết quả thuộc nhánh danh mục đã chọn.
- Mở chi tiết sản phẩm để xem thông số kỹ thuật (nếu Admin bật); bấm Xin giá sản phẩm này để xem thông tin người liên hệ.
- Có thể theo dõi và bỏ theo dõi sản phẩm yêu thích.

## Admin Bot
- /start mở bảng điều khiển quản trị. Toàn bộ chức năng thường dùng có thể thao tác bằng nút bấm và nhập liệu theo từng bước; các lệnh cũ vẫn được giữ.
- **Sản phẩm:** tìm theo tên/SKU/model/ID; chọn sản phẩm để xem chi tiết; thêm sản phẩm bằng cách chọn danh mục rồi nhập tên, SKU, model, thương hiệu; sửa từng trường; đổi danh mục; ẩn/khôi phục có xác nhận; thêm thông số kỹ thuật.
- **Danh mục:** xem cây danh mục; thêm danh mục gốc/con; đổi tên; ẩn/khôi phục có xác nhận. Quy tắc service hiện tại ngăn ẩn danh mục còn sản phẩm hoặc danh mục con.
- **Tồn kho:** xem danh sách; tìm sản phẩm; mở chi tiết tồn; khởi tạo, nhập thêm, xuất, điều chỉnh; xem lịch sử. Bot giữ nguyên quy tắc chưa khởi tạo/đã khởi tạo, kiểm tra tồn khả dụng và số lượng giữ chỗ.
- **Nhập Excel:** bấm Nhận file Excel rồi gửi tệp .xlsx; vẫn hỗ trợ gửi file kèm caption /import. Sheet đầu tiên cần category_id và name. Ô stock trống nghĩa là chưa cập nhật tồn; số 0 nghĩa là đã xác nhận hết hàng.
- **Thông tin liên hệ:** xem và cập nhật theo từng trường nhập.
- **Lịch sử thao tác:** xem 15 thao tác gần nhất.
- Các lệnh dự phòng vẫn hoạt động: /cats, /catadd, /catedit, /catdelete, /catrestore, /products, /productadd, /productedit, /productdelete, /productrestore, /specset, /spechide, /specshow, /contactset, /contact, /inventory, /stockfind, /stock, /stockinit, /stockin, /stockout, /stockadjust, /stockhistory, /audit.

## Quy tắc
- SKU có thể trùng; dùng product_id để sửa sản phẩm.
- Danh mục được ẩn thay vì xóa vật lý; danh mục có sản phẩm hoặc danh mục con (kể cả đã ẩn) không thể ẩn.
- Xóa sản phẩm là ẩn để giữ lịch sử.
- Không có giá bán, giỏ hàng, đơn hàng hoặc thanh toán.
- Chưa tích hợp MISA; chỉ sử dụng dữ liệu nội bộ hiện tại.
\n## Cấp quyền tài khoản Member
- Người dùng mở Member Bot và gửi /start. Bot ghi nhận Telegram ID, username và tên hiển thị vào hàng đợi yêu cầu truy cập.
- Admin mở **Tài khoản Member → Yêu cầu truy cập**, đối chiếu Telegram username và Telegram ID rồi chọn đúng người.
- Admin nhấn **Duyệt & tạo tài khoản**. Hệ thống tự sinh username và mật khẩu ngẫu nhiên, lưu mật khẩu dưới dạng hash, liên kết tài khoản với Telegram ID và đánh dấu yêu cầu đã duyệt trong cùng transaction.
- Member Bot gửi riêng thông tin đăng nhập cho đúng Telegram ID. Người dùng đăng nhập bằng username và mật khẩu tạm thời; tài khoản chưa có phiên đăng nhập trước đó.
- Nếu gửi tin nhắn thất bại, tài khoản vẫn được tạo và liên kết; Admin cần xác minh người dùng và hỗ trợ cấp lại thông tin đăng nhập. Không nhấn duyệt lại vì yêu cầu đã được xử lý.
- Danh sách tài khoản đã cấp cho phép khóa/mở khóa. Khi khóa hoặc gỡ liên kết Telegram, phiên Member hiện tại bị thu hồi; sau khi Admin mở khóa, người dùng cần đăng nhập lại. Không thể cấp một Telegram ID cho hai tài khoản.
- Không cấp quyền chỉ dựa trên tên hiển thị; hãy đối chiếu Telegram ID. Không gửi mật khẩu qua nhóm chat.

## Migration tài khoản Member
Với database đang chạy đã áp dụng migration 003, chạy thêm một lần `database/migrations/004_member_access_requests.sql`. Database tạo mới sử dụng `database/schema.sql`.


## Bảo mật Admin Bot
- Admin Bot yêu cầu đồng thời Telegram ID nằm trong `ADMIN_TELEGRAM_IDS` và PIN bí mật.
- Tạo hash PIN trên máy chạy bot bằng `node scripts/generate-admin-pin.js`, sau đó thêm `ADMIN_PIN_SALT` và `ADMIN_PIN_HASH` vào `.env`. Không chia sẻ PIN hoặc commit `.env`.
- PIN gồm 6–12 chữ số. Sau 5 lần nhập sai, xác thực bị khóa 15 phút.
- Phiên Admin tự hết hạn sau 30 phút không hoạt động; mỗi thao tác hợp lệ sẽ làm mới thời hạn. Dùng `/logout` để khóa ngay.
- Bộ đếm 5 lần PIN sai hiện lưu trong bộ nhớ tiến trình; khởi động lại bot sẽ xóa trạng thái khóa tạm thời. Vì vậy không khởi động lại bot để né khóa và cần triển khai bộ đếm bền vững ở bước bảo mật tiếp theo.
- Sau khi đổi `.env`, khởi động lại bot.
