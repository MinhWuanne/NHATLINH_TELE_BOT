# Hướng dẫn NhatLinh Telegram

## Member Bot
- /start mở menu.
- Chọn Danh mục sản phẩm để duyệt nhóm hàng và danh mục con.
- Menu Member hiển thị 2 nút mỗi hàng; nhóm hàng hiển thị 2 nút mỗi hàng, danh mục con 3 nút mỗi hàng. Nút Trang chủ luôn nằm riêng ở cuối.
- Danh sách sản phẩm hiển thị một sản phẩm mỗi hàng, kèm tổng số sản phẩm và số trang; có nút chuyển trang.
- Tìm kiếm chuẩn hóa dấu tiếng Việt và chữ hoa/thường, ưu tiên khớp chính xác rồi xếp hạng gần đúng theo từng từ khóa, mã hàng, model, mã định danh và thông số. Tìm trong danh mục chỉ trả kết quả thuộc nhánh danh mục đã chọn.
- Mở chi tiết sản phẩm để xem thông số kỹ thuật (nếu Admin bật); bấm Xin giá sản phẩm này để xem thông tin người liên hệ.
- Có thể theo dõi và bỏ theo dõi sản phẩm yêu thích.
- **Tài khoản của tôi:** xem username Member, tên Telegram, Telegram ID, trạng thái và ngày cấp tài khoản.
- **Lịch sử truy cập:** xem tối đa 20 lần đăng nhập/đăng xuất gần nhất của chính tài khoản hiện tại; không xem được lịch sử của Member khác. Nút Đăng xuất thu hồi phiên hiện tại.
- **Hướng dẫn:** giải thích cách tìm kiếm, duyệt danh mục, xem chi tiết/tồn kho, liên hệ và theo dõi sản phẩm.

## Admin Bot
- /start mở bảng điều khiển quản trị. Menu có nút **Hướng dẫn & lệnh /** để xem cú pháp lệnh ngay trong Telegram; gửi /help cũng mở cùng nội dung.
- **Sản phẩm:** tìm theo tên/SKU/model/ID; chọn sản phẩm để xem chi tiết; thêm sản phẩm bằng cách chọn danh mục rồi nhập tên, SKU, model, thương hiệu; sửa từng trường; đổi danh mục; ẩn/khôi phục có xác nhận; thêm thông số kỹ thuật.
- **Danh mục:** xem cây danh mục; thêm danh mục gốc/con; đổi tên; ẩn/khôi phục có xác nhận. Service ngăn ẩn danh mục còn sản phẩm hoặc danh mục con.
- **Tồn kho:** xem danh sách; tìm sản phẩm; mở chi tiết tồn; khởi tạo, nhập thêm, xuất, điều chỉnh; xem lịch sử. Bot phân biệt chưa khởi tạo với tồn bằng 0.
- **Nhập Excel:** bấm Nhận file Excel rồi gửi tệp .xlsx; vẫn hỗ trợ gửi file kèm caption /import. Sheet đầu tiên cần category_id và name. Ô stock trống nghĩa là chưa cập nhật tồn; số 0 nghĩa là đã xác nhận hết hàng.
- **Thông tin liên hệ:** xem và cập nhật theo từng trường nhập. Member có thể sao chép số điện thoại/email từ thông tin liên hệ.
- **Lịch sử thao tác:** xem theo trang, hiển thị mô tả tiếng Việt, loại đối tượng, mã đối tượng, Admin thực hiện và thời điểm.
- **Tài khoản Member:** duyệt yêu cầu truy cập sau khi xác minh Telegram ID; tìm tài khoản, khóa/mở khóa, gỡ liên kết và đặt lại mật khẩu.
- **Đặt lại mật khẩu Member:** hệ thống tạo mật khẩu ngẫu nhiên mới, thu hồi phiên cũ và gửi mật khẩu mới riêng qua Member Bot. Member phải đăng nhập lại. Chỉ dùng khi đã xác minh đúng người; không gửi mật khẩu vào nhóm.

### Lệnh nhanh Admin

Gửi lệnh trong cuộc trò chuyện riêng với Admin Bot. Thay phần trong dấu `< >` bằng dữ liệu thật; không gõ dấu `< >`.

| Lệnh | Cú pháp / tác dụng |
|---|---|
| `/start` | Mở bảng điều khiển |
| `/help` | Hướng dẫn và danh sách lệnh |
| `/cats` | Xem cây danh mục |
| `/catadd` | `/catadd Tên` hoặc `/catadd Tên|parent_id` |
| `/catedit` | `/catedit id Tên_mới` |
| `/catdelete`, `/catrestore` | Ẩn / khôi phục danh mục theo ID |
| `/products` | `/products từ_khóa` |
| `/productadd` | `/productadd category_id|Tên|SKU|Model|Thương_hiệu` |
| `/productedit` | `/productedit id name|sku|model|description|category|brand Giá_trị` |
| `/productdelete`, `/productrestore` | Ẩn / khôi phục sản phẩm theo ID |
| `/specset` | `/specset product_id|Tên|Giá_trị|Đơn_vị` |
| `/spechide`, `/specshow` | Ẩn / hiện thông số theo ID thông số |
| `/inventory` | `/inventory [trang]` |
| `/stockfind` | `/stockfind từ_khóa` |
| `/stock` | `/stock product_id` |
| `/stockinit`, `/stockin`, `/stockout`, `/stockadjust` | `/stockin product_id số_lượng [ghi_chú]` (các lệnh còn lại dùng cùng cấu trúc) |
| `/stockhistory` | `/stockhistory product_id` |
| `/contact` | Xem người liên hệ hiện tại |
| `/contactset` | `/contactset Tên|Điện_thoại|Email|Ghi_chú` |
| `/audit` | `/audit [số_lượng]` |

**Lưu ý:** Các lệnh thêm/sửa có thể dùng menu thay thế để giảm sai cú pháp. Với `/stockinit`, `/stockin`, `/stockout`, `/stockadjust`, tham số là khoảng trắng, ví dụ `/stockin 123 5 Nhap hang`. Các trường dùng dấu `|` như `/productadd` phải giữ đúng thứ tự.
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
Với database đang chạy đã áp dụng migration 004, chạy thêm một lần `database/migrations/005_member_access_logs.sql`. Database tạo mới sử dụng `database/schema.sql`.


## Bảo mật Admin Bot
- Admin Bot yêu cầu đồng thời Telegram ID nằm trong `ADMIN_TELEGRAM_IDS` và PIN bí mật.
- Tạo hash PIN trên máy chạy bot bằng `node scripts/generate-admin-pin.js`, sau đó thêm `ADMIN_PIN_SALT` và `ADMIN_PIN_HASH` vào `.env`. Không chia sẻ PIN hoặc commit `.env`.
- PIN gồm 6–12 chữ số. Sau 5 lần nhập sai, xác thực bị khóa 15 phút.
- Phiên Admin tự hết hạn sau 30 phút không hoạt động; mỗi thao tác hợp lệ sẽ làm mới thời hạn. Dùng `/logout` để khóa ngay.
- Bộ đếm 5 lần PIN sai hiện lưu trong bộ nhớ tiến trình; khởi động lại bot sẽ xóa trạng thái khóa tạm thời. Vì vậy không khởi động lại bot để né khóa và cần triển khai bộ đếm bền vững ở bước bảo mật tiếp theo.
- Sau khi đổi `.env`, khởi động lại bot.
