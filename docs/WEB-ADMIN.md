# Web Admin · tài khoản, truy cập và chuyển nguồn

## Cài đặt hoặc nâng cấp

1. Dừng bot và Web Admin phiên bản cũ trên tất cả máy. Sao lưu MySQL. Với DB đã qua 008, chọn đúng database rồi chạy [009_web_access_and_sources.sql](../database/migrations/009_web_access_and_sources.sql) một lần. Sau 009, chạy [010_support.sql](../database/migrations/010_support.sql) để tạo hộp thư. Sau 010, chạy [011_campaign_photos.sql](../database/migrations/011_campaign_photos.sql) rồi [012_live_support.sql](../database/migrations/012_live_support.sql) và [013_support_photos.sql](../database/migrations/013_support_photos.sql), sau đó [014_client_context.sql](../database/migrations/014_client_context.sql) trước khi bật lại bot. Từ bản 013 chỉ cần chạy 014 với tài khoản có quyền tạo bảng. Đọc mục dọn dữ liệu MySQL bên dưới trước khi khởi động. DB mới dùng [schema.sql](../database/schema.sql). Migration giữ trạng thái bật của bảng bot_control. Nếu cần, tạm dừng bot trước khi nâng cấp.
2. Dùng Node.js 22, chạy `npm ci --ignore-scripts` và `npm run check`. Kiểm tra các biến trong [.env.example](../.env.example). Giữ thông tin riêng trong .env. Chọn WEB_ADMIN_ID là ID Telegram của người quản trị đầu tiên, thuộc ADMIN_TELEGRAM_IDS. Các tài khoản web khác không cần có quyền Admin Bot.
3. Từ thư mục dự án, chạy một lần `npm run web:admin -- bootstrap`. Lưu riêng mật khẩu và mã ghép. Chạy `npm run web` hoặc dùng systemd. Mở http://127.0.0.1:4178, nhập ID và mật khẩu, bấm Đăng nhập. Nếu trình duyệt chưa được ghép, nhập tên máy và mã ở bước tiếp theo. Bản thử `npm run demo` chỉ mô phỏng điều phối, không dùng tài khoản thật.
4. Vào **Hệ thống → Tài khoản Web Admin** để tạo tài khoản riêng cho từng người. Chuyển mật khẩu và mã cho đúng người qua các kênh riêng. Mã dùng một lần, hết hạn sau 15 phút. Trình duyệt đã ghép dùng cookie HttpOnly trong 90 ngày. Mỗi lần đăng nhập tạo phiên 8 giờ. Đăng xuất kết thúc phiên, không xóa ghép.
5. Đổi vai trò hoặc khóa sẽ thu hồi phiên hiện có. Khóa và đặt lại mật khẩu cũng xóa các ghép cũ. Có thể thu hồi từng trình duyệt. Super Admin có thể cấp mã cho chính mình nhưng không tự khóa hoặc tự đổi vai trò. Nếu mất trình duyệt cuối cùng, người vận hành chạy `npm run web:admin -- pair` hoặc `npm run web:admin -- reset` để tạo lại mật khẩu và mã của WEB_ADMIN_ID. Có thể thêm ID khác sau lệnh nếu nằm trong ADMIN_TELEGRAM_IDS.

## Kết nối MySQL

Với MySQL 8 dùng caching_sha2_password trên localhost, đặt DB_PUBLIC_KEY_FILE đến bản sao public_key.pem lấy trực tiếp từ thư mục dữ liệu của đúng máy chủ MySQL. Chỉ sao chép khóa công khai, không dùng private_key.pem. Trên Ubuntu với đường dẫn mặc định có thể chạy `sudo install -m 0644 /var/lib/mysql/public_key.pem /etc/nhatlinh-mysql-public.pem` và đặt `DB_PUBLIC_KEY_FILE=/etc/nhatlinh-mysql-public.pem`. Cập nhật bản sao nếu máy chủ đổi khóa. Khóa này không mã hóa toàn bộ kết nối. Khi dùng DB từ xa, đặt DB_CA_FILE đến chứng chỉ CA tin cậy cho TLS và dùng DB_HOST khớp chứng chỉ máy chủ.

## Ảnh trong thông báo Telegram

1. Trong Thông báo, chọn tối đa 10 ảnh JPG, PNG hoặc WebP từ máy, kéo thả hoặc dán bằng Ctrl+V nhiều lần. Ảnh nguồn tối đa 10 MB mỗi tệp. Kiểm tra số ảnh đã nhận. Dùng ‹ và › để đổi thứ tự, × để gỡ từng ảnh. Hãy kiểm tra ảnh không chứa giá bán hoặc thông tin nội bộ.
2. Web nén mỗi ảnh thông báo thành JPEG tối đa 512 KB, cạnh dài tối đa 1.600 px, nền trong suốt chuyển sang trắng. Ảnh động được chuyển thành ảnh tĩnh. Một ảnh được gửi riêng, từ 2 đến 10 ảnh được gửi trong một album theo thứ tự đã chọn. Chú thích chung nằm ở ảnh đầu tiên.
3. Chú thích ảnh từ 1 đến 1.024 ký tự. Nếu vượt giới hạn, rút gọn hoặc gỡ ảnh để dùng tin văn bản tối đa 4.096 ký tự. Không tự tách tin.
4. Lưu nháp, mở Xem chi tiết, kiểm tra nội dung và ảnh rồi chọn người nhận và xác nhận lịch. Lưu nháp không gửi tin. Quyền kích hoạt và quy tắc đồng ý nhận tin giữ nguyên.
5. Bảng campaign_photos giữ mỗi ảnh nén một lần cho cả chiến dịch để có thể gửi từ máy khác. Mười ảnh mới chiếm tối đa khoảng 5 MB dữ liệu ảnh. Sau lần gửi thành công, bot dùng lại file_id Telegram cho từng vị trí. Nhật ký ghi một lượt gửi cho mỗi người nhận, lưu ID tin đầu tiên của album. Ảnh vẫn còn khi hủy chiến dịch và được xóa khi xóa bản ghi chiến dịch.

## Tìm kiếm sản phẩm

Bản 015 dùng chung [bộ tìm kiếm](../src/shared/search.js) cho bot khách, Web Admin và bot quản trị. Từ 014, dừng ứng dụng cũ, chạy `git pull --ff-only origin main`, khởi động lại bằng `npm run web` rồi tải lại trình duyệt. Không cần đổi .env, chạy SQL hoặc nhập lại sản phẩm.

- `winsvr`, `win srv`, `Win Svr` và `Windows Server` tìm cùng một dòng phần mềm. Thêm `2025`, `std` (Standard) hoặc `dat` (Datacenter) để lọc. Cụm Windows Server phải đi cùng nhau trong dữ liệu để tránh lẫn máy Windows thuộc nhóm Máy tính & Máy chủ.
- `bo nho ddr4`, `RAM DDR4`, `SSD 1.92T` và `SSD 1.92 TB` minh họa cách tìm không dấu, dùng từ viết tắt và thêm khoảng trắng trước đơn vị. Dùng khoảng trắng để kết hợp điều kiện. Dùng dấu phẩy cho tối đa 10 lựa chọn, chẳng hạn `1.92T, 3.84T`.
- Kết quả chính xác được ưu tiên. Một số lỗi gõ như `microsfot` được đánh dấu **Gần đúng** hoặc **≈**. Cần kiểm tra lại SKU trước khi tư vấn hoặc thao tác tồn kho. Bộ tìm kiếm giữ nguyên chữ số và chỉ đoán lỗi chính tả ở từ có ít nhất bốn chữ cái.
- Web Admin tìm thêm theo `#ID`, mã AMIS và tên VAT. Từ khóa được giữ khi chuyển bộ lọc tồn kho. Bấm **Chọn tất cả** để chọn các sản phẩm đang hiển thị trong bảng và được phép gửi thông báo.
- Telegram của khách chỉ trả sản phẩm đang bật. Hộp thư lưu từ khóa khách đã nhập theo giới hạn của bản 014. Tìm kiếm chạy cục bộ, không cần dịch vụ hay bảng dữ liệu mới. Danh sách viết tắt dùng chung nằm trong `aliases` và `canonical`. Khi thêm quy tắc, bổ sung ví dụ vào [bộ kiểm thử](../test/search.test.js).

## Giao diện khách hàng Việt và Anh

- Gửi `/start`, chọn **English** hoặc **Tiếng Việt**. Có thể đổi bằng `/language`, `/en` và `/vi`. Tiếng Việt là mặc định. Bảng `client_languages` lưu lựa chọn theo Telegram ID để dùng lại sau khi đăng xuất hoặc đổi máy chạy bot.
- Trong tra cứu, danh mục và mục đã lưu, tên hàng hiển thị ở nội dung tin nhắn, tự xuống dòng theo chiều rộng màn hình. Bấm số tương ứng để mở sản phẩm. Mỗi trang tối đa 5 sản phẩm kể cả khi PRODUCTS_PER_PAGE lớn hơn 5. Danh mục, tên, mô tả và thông số giữ nguyên dữ liệu nhập. Tin nhắn do nhân viên soạn và thông báo không tự dịch.
- Nếu không có kết quả, khách có thể bấm **Nhờ nhân viên tìm giúp**. Khách không cần bấm nút này để quản lý thấy từ khóa.

## Hộp thư → Khách mới

Từ bản 014, sao lưu MySQL và khởi động lại bằng `npm run web`. Web Admin tự tạo hai bảng của [015_guest_inbox.sql](../database/migrations/015_guest_inbox.sql). Nếu tài khoản chạy web thiếu quyền tạo bảng, hãy dùng tài khoản quản trị cơ sở dữ liệu chạy tệp này trên đúng database trước khi khởi động. Khi khởi động, hệ thống đồng bộ các yêu cầu đã lưu. Khách đang chờ duyệt không cần gửi lại `/start`.

1. Đăng nhập Web Admin bằng quyền Quản lý hoặc Super Admin. Chọn **Hộp thư → Khách mới** để xem yêu cầu chờ duyệt và các trường hợp cần kiểm tra việc gửi tài khoản. Đối chiếu tên và Telegram ID trước khi thao tác.
2. Chọn khách và gửi tin nhắn hoặc ảnh để bắt đầu trò chuyện bằng bot. Khách có thể trả lời ngay trong Telegram. Chỉ một quản trị viên phụ trách một phiên. Khách gửi `/start` để kết thúc chat và quay về bot.
3. Chọn **Duyệt và cấp tài khoản** rồi xác nhận. Bot gửi tài khoản và mật khẩu riêng cho Telegram ID đã chọn. Hộp thư không hiển thị mật khẩu. Nếu chưa xác nhận được việc gửi, hãy kiểm tra với khách trước khi chọn **Cấp mật khẩu mới và gửi lại**. Thao tác này làm mất hiệu lực mật khẩu cũ.
4. Khách bấm **Đăng nhập** trên Telegram và nhập lần lượt tài khoản, mật khẩu. Bot tạm dừng chat khi khách đăng nhập. Chỉ sau khi đăng nhập thành công khách mới tra cứu được sản phẩm. Dùng bộ lọc **Chưa đăng nhập** để tìm người đã được cấp tài khoản nhưng chưa đăng nhập.

Không yêu cầu khách gửi thông tin đăng nhập qua chat. Lịch sử chat trước đăng nhập được lưu riêng và áp dụng cùng giới hạn lưu tin hỗ trợ.

## Hộp thư và hỗ trợ trực tiếp

- Trên Web Admin, nhãn **cần giúp** đếm khách đã đăng nhập có lượt tìm mới nhất trong 15 phút qua không ra kết quả, chưa mở sản phẩm khác, chưa được trả lời và chưa có người tiếp quản. Lọc **Không có kết quả**, bấm tên khách rồi đọc các lượt tìm và phản hồi tóm tắt của bot. Ví dụ khách nhập `winsvr 2016` và không tìm thấy hàng, bạn có thể hỏi “Anh/chị cần Windows Server phiên bản nào?” và bấm **Gửi và tiếp quản**. Nhãn VI hoặc EN cho biết ngôn ngữ khách chọn.
- Hộp thư hiển thị nội dung tra cứu, số kết quả, danh sách sản phẩm ở trang kết quả đầu tiên và sản phẩm khách mở. Dữ liệu bắt đầu từ lúc cài 014. Phiên bản cũ không lưu đoạn này để khôi phục.

- Đăng nhập Web Admin với quyền Quản lý hoặc Super Admin, mở Hộp thư. Lọc theo tên, khách vừa tương tác trong 15 phút, tin chờ phản hồi hoặc phiên mình phụ trách. Mốc thời gian là lần tương tác gần nhất với bot, không phải trạng thái online của Telegram. Hộp thư đang mở cập nhật khoảng 5 giây một lần.
- Khách đăng nhập và mở sản phẩm hoặc tìm ra duy nhất một kết quả sẽ có tên, SKU gần nhất ở đầu hội thoại. Quản lý xem được những phiên trong 24 giờ qua và hội thoại còn lịch sử. Chỉ mở chat khi khách đã đăng nhập và vừa tương tác hoặc đã có hội thoại trong hạn lưu. Bot phải đang chạy để gửi.
- Chọn khách, soạn lời hỗ trợ và bấm **Gửi và tiếp quản**. Khách nhận thông báo vào chế độ chat cùng tin đầu tiên. Mỗi phiên chỉ có một người phụ trách. Khi khách gửi văn bản hoặc ảnh tiếp theo, tin đi thẳng vào hộp thư. Các khách khác vẫn tra cứu bình thường. Không yêu cầu mật khẩu hoặc mã xác thực. Không tự gửi lại tin có trạng thái chưa rõ kết quả.
- Bấm **Trả lại cho bot** để kết thúc. Nếu bot đang tắt, có thể giải phóng phiên dù không báo được cho khách. Khách có thể bấm **Kết thúc và tra cứu**, gõ `/endchat`, `/start` hoặc đăng xuất. Lệnh `/stop` vẫn dùng để ngừng nhận thông báo tiếp thị. Hỗ trợ trực tiếp chỉ hoạt động trong chat riêng.
- Sau 15 phút không có tin từ hai bên, phiên hết hạn. Nếu khách gửi tin văn bản đầu tiên sau khi hết hạn, bot báo tin đó chưa chuyển để khách chủ động gửi lại. Đóng tab quản trị không tự kết thúc phiên. Hãy trả lại cho bot trước khi rời máy.
- Ngoài phiên trực tiếp, khách vẫn có thể chọn **Nhắn cho Nhật Linh**, **Hỏi nhân viên** hoặc `/support`. Tin văn bản hoặc ảnh kế tiếp trong 5 phút vào hộp thư. Khách vẫn có thể tra cứu trước khi nhân viên tiếp quản.

### Ảnh trong hội thoại

- Admin chọn một ảnh, kéo thả vào ô ảnh hoặc dán bằng Ctrl+V trong Hộp thư. Ảnh nguồn JPG, PNG hoặc WebP tối đa 10 MB, nén thành JPEG tối đa 1 MB. Có thể gửi ảnh không kèm chữ. Chú thích ảnh đầu tiên khi tiếp quản tối đa 900 ký tự để chừa chỗ cho lời hướng dẫn, những ảnh sau tối đa 1.024 ký tự.
- Khách gửi ảnh bằng chế độ **Ảnh** của Telegram khi đang chat hoặc sau `/support`. Tệp gửi dạng tài liệu không được lưu. Chọn **Xem ảnh** trong hội thoại để tải ảnh khi cần.
- Bảng `support_photos` chỉ lưu mã ảnh Telegram liên kết với tin nhắn. Máy chủ chọn một kích thước ảnh tối đa 5 MB, tải khi quản trị viên có quyền yêu cầu và không gửi liên kết chứa token đến trình duyệt. Việc xem lại ảnh phụ thuộc vào Telegram và bot đã nhận hoặc gửi ảnh. Khi tin nhắn bị dọn, mã ảnh cũng bị xóa khỏi MySQL.

### Dữ liệu MySQL

**Sao lưu trước khi chạy bản 012 lần đầu.** Khi khởi động và mỗi giờ sau đó, tiến trình Web Admin hoặc máy chỉ chạy bot dọn các tin hỗ trợ quá 30 ngày và chỉ giữ tối đa 100 tin mới nhất cho mỗi cặp tài khoản và chat, kể cả lịch sử bản cũ. Chỉ dọn bản sao trong MySQL. Không xóa tin trên Telegram. Dữ liệu có thể tạm vượt giới hạn giữa hai lần dọn. Hộp thư chỉ tải tối đa 100 tin trong hạn lưu và bỏ qua nội dung tin khi đồng bộ nếu không thay đổi.

Bảng `support_sessions` giữ một dòng cho mỗi tài khoản, dùng chung khi đổi nguồn chạy. Dòng không còn phiên trực tiếp được dọn sau 24 giờ không hoạt động. Bản 014 lưu thêm tối đa 10 lượt trong 24 giờ ở `support_lookups`. Mỗi lượt gồm tối đa 500 ký tự, số kết quả và mã sản phẩm. Tên được tra theo danh mục hiện tại. Bước nhập tài khoản và mật khẩu không đi qua luồng ghi tra cứu. Một số mẫu nhạy cảm như OTP được che, nhưng không nên nhập bí mật vào ô tìm kiếm. Khách được thông báo trên trang chủ. Lịch sử tra cứu bị gỡ khi khách đăng xuất hoặc tài khoản bị khóa, xóa hay gỡ liên kết. Bản 012 ngừng ghi từ khóa mới vào `search_logs`. Dữ liệu tìm kiếm cũ không bị xóa. Lịch gửi, ảnh thông báo và nhật ký đăng nhập vẫn độc lập.

## Tài khoản

- Hệ thống hiển thị 10 tài khoản/trang, lọc trạng thái, tìm ID hoặc tên thành viên. Phần tài khoản web còn lọc theo vai trò. Chỉ Super Admin xóa vĩnh viễn tài khoản thành viên Telegram bằng cách nhập đúng tên. Khóa nếu muốn có thể mở lại. Xóa cũng gỡ phiên, lịch sử truy cập, theo dõi, yêu cầu cấp quyền, hội thoại và rút đồng ý nhận tin. Không xóa tài khoản Telegram, dữ liệu kiểm toán hay tin đã gửi trong ứng dụng Telegram.
- Chọn tất cả chỉ áp dụng cho sản phẩm đang hiển thị và còn hoạt động. Bỏ chọn xóa toàn bộ lựa chọn.

## Quyền trên Web Admin

| Nghiệp vụ | Nhân viên | Quản lý | Super Admin |
|---|---|---|---|
| Tra cứu, sửa tên, ẩn/hiện sản phẩm, chọn danh sách, soạn nháp | Có | Có | Có |
| Xuất Excel, nhập tồn kho, sửa liên hệ, kích hoạt/hủy thông báo | — | Có | Có |
| Xem phiên khách, tiếp quản trò chuyện và trả lại cho bot | — | Có | Có |
| Khóa/mở thành viên Telegram, bật/tạm dừng bot | — | Có | Có |
| Chuyển máy, quản lý tài khoản web, ghép/thu hồi trình duyệt, xem nhật ký hệ thống | — | — | Có |

API kiểm tra lại quyền ở mỗi yêu cầu. Quản lý thành viên Telegram khác với quản lý quản trị viên web. Tài khoản **Admin Bot Telegram** vẫn dùng danh sách ADMIN_TELEGRAM_IDS và PIN riêng. Chỉ cấp quyền kênh đó cho người thực sự cần quyền quản trị đầy đủ. Khi thu hồi quyền của một nhân sự, kiểm tra cả danh sách này trên mọi máy.

## Giới hạn mạng và trình duyệt

Mặc định dùng cấu hình dưới đây. Không mở công khai cổng quản trị.

```env
WEB_BIND=127.0.0.1
WEB_PORT=4178
WEB_ACCESS=BOTH
WEB_NETWORKS=127.0.0.1/32
BOT_SOURCE=personal
BOT_ONLY=0
```

- BOTH yêu cầu cả IPv4 trong danh sách và trình duyệt đã ghép. DEVICE yêu cầu ghép trình duyệt và bỏ lọc IP. NETWORK yêu cầu IP thuộc danh sách, không ghép trình duyệt. Cả ba đều yêu cầu đăng nhập. Chế độ NETWORK bị chặn trên localhost vì người qua SSH cùng xuất hiện từ loopback.
- Dùng chung qua SSH như [hướng dẫn VPS](VPS.md) với BOTH và tài khoản riêng. Tùy chọn khác là chạy trực tiếp trên mạng riêng với WEB_BIND là IPv4 cụ thể của máy, WEB_NETWORKS là danh sách IPv4 hoặc CIDR cách nhau bằng dấu phẩy, WEB_CERT và WEB_KEY là đường dẫn chứng chỉ và khóa TLS. Chứng chỉ cần hợp lệ cho IP và được trình duyệt tin cậy. Mở https://IP:4178 từ mạng được phép. Thay đổi .env cần khởi động lại dịch vụ.
- Hệ thống dùng IP kết nối trực tiếp, không tin X-Forwarded-For. Không đặt proxy chung trước chế độ NETWORK. Thiết bị ở đây là hồ sơ trình duyệt có cookie được cấp, không phải định danh phần cứng. Đổi trình duyệt hoặc xóa cookie cần ghép lại. Trang đăng nhập và tệp tĩnh có thể tải trước khi ghép, dữ liệu và thao tác quản trị yêu cầu phiên hợp lệ.

## Chuyển máy thủ công hai chiều

- Chạy một bản Web Admin trên mỗi máy, cùng phiên bản, cùng hai token và **cùng một MySQL** qua mạng riêng hoặc đường hầm bảo mật. Mỗi máy phải có BOT_SOURCE khác nhau, ví dụ personal và cloud. Tên chỉ gồm chữ thường ASCII, số, gạch dưới và gạch ngang, bắt đầu bằng chữ cái. Tránh chạy hai bản với cùng tên. Máy chỉ làm nguồn dự phòng có thể đặt BOT_ONLY=1 để không mở thêm Web Admin.
- Nguồn mặc định là personal. Trên trang **Hệ thống**, kiểm tra máy đích sẵn sàng rồi bấm **Chuyển sang máy này** và xác nhận. Khi chỉ có cloud, chọn máy này trước khi bật. Kiểm tra lại cả nguồn đã chọn, nguồn giữ quyền và trạng thái. Khi chuyển ngược, làm tương tự. Nút chuyển giữ nguyên trạng thái bật/tạm dừng. Hệ thống không tự chọn máy khác khi mất mạng.
- Mỗi tiến trình báo trạng thái khoảng 3 giây/lần và kiểm tra hai bot qua getMe khoảng 30 giây/lần. Từ chối máy có báo trạng thái cũ quá 12 giây hoặc sai cặp bot đã ghi nhận. Nếu đổi cặp bot, dừng tất cả dịch vụ và xác minh lại cấu hình điều phối với người quản trị DB trước khi vận hành.
- Quyền chạy được ghi dưới khóa giao dịch MySQL, hết hạn sau 45 giây. Máy cũ dừng tiến trình con trước khi nhả quyền. Khi mất liên lạc, máy mới có thể phải đợi hết hạn. Thử gửi đang diễn ra có thể đã tới Telegram. Các yêu cầu có kết quả không xác định không được tự gửi lại, cần kiểm tra nhật ký. Không có bảo đảm tuyệt đối mỗi tin đến đúng một lần.
- Muốn tắt máy cá nhân mà hệ thống tiếp tục hoạt động, cần chuyển cả nơi lưu DB và Web Admin sang hạ tầng hoạt động liên tục trước. Nếu máy chứa DB dừng, không nguồn nào xác minh được quyền. Không mở MySQL ra Internet hoặc chạy hai bản dữ liệu độc lập.

## Kiểm thử

`npm run check` chạy kiểm tra cú pháp và unit test. Chỉ chạy `npm run test:web:mysql` với MySQL thử nghiệm trên 127.0.0.1, đặt TEST_MYSQL_PORT và TEST_MYSQL_PASSWORD của root. Test tạo và dọn một database riêng, mô phỏng Telegram. Kiểm tra thực địa bằng nhóm thử trước khi bật chiến dịch thật.
