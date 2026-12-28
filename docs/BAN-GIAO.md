# Bàn giao dự án Nhật Linh

**Ngân sách hạ tầng 0 đồng, không dùng tên miền riêng. Web Admin là kênh quản trị chính.** Mã ứng dụng tại [1c570b4](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/commit/1c570b4c6df051ee3119d85636b93613368323b6) đang dùng MySQL tại localhost. Hiện không có máy tính có thể bật 24/7. Đã có hai bot Telegram, chưa xác nhận nơi đang chạy.

## 1. Phạm vi đã thống nhất

| Quy mô | Thông tin chủ dự án xác nhận |
|---|---|
| Danh mục | Khoảng 400 sản phẩm hiện có |
| Khách dùng Telegram | Dự kiến khoảng 100 người, chưa xác định số truy cập đồng thời |
| Quản trị | 3–7 thành viên, chỉ truy cập Web Admin từ mạng hoặc thiết bị được duyệt |

- Khách dùng Telegram để tìm sản phẩm, xem thông số, kiểm tra tồn, theo dõi sản phẩm, nhận thông báo giới thiệu hàng và lấy thông tin liên hệ.
- Không công khai giá. Không thêm yêu cầu báo giá, giỏ hàng, đơn hàng, thanh toán hoặc quy trình bán hàng vào bot. Giao dịch diễn ra qua người liên hệ.
- Web Admin là nơi thao tác chính. Telegram Admin Bot chỉ là kênh phụ. Ưu tiên chuyển các thao tác còn phụ thuộc Admin Bot như tạo sản phẩm, quản lý danh mục và thành viên lên web. Giữ cả hai bot hiện có.
- Admin dùng website để quản lý danh sách, nhập tồn, cập nhật liên hệ, chọn mặt hàng muốn chào, xem trước và lên lịch thông báo. Admin cần bật hoặc tạm dừng bot mà vẫn truy cập được website.
- Mục tiêu dài hạn khi có hạ tầng phù hợp là chạy 24/7 khi admin bật bot, kể cả khi máy cá nhân đã tắt. Chỉ xem xét gói miễn phí. Không tự kích hoạt gói trả phí hoặc dựa vào ưu đãi dùng thử có thời hạn để vận hành lâu dài.

## 2. Bắt đầu với bản hiện có

Dùng Node.js 22. Chạy lần lượt `npm ci --ignore-scripts`, `npm run check` và `npm run demo`. Mở nguyên liên kết in ra trong terminal. Demo dùng dữ liệu mẫu trong bộ nhớ, không gửi Telegram thật. Thử chọn sản phẩm, soạn nháp, nhập bảng và bật/tắt bot.

| Thành phần | Cách hoạt động và điểm cần giữ |
|---|---|
| [Web Admin](../web/server.js) | Một tiến trình Node.js phục vụ cả giao diện và API tại 127.0.0.1:4178. Dùng liên kết riêng và đường hầm SSH cho một admin. Chưa có đăng nhập web nhiều người dùng. |
| [Điều khiển bot](../web/supervisor.js) | Web khởi chạy [tiến trình con](../src/index.js) gồm Client Bot, Admin Bot và bộ lập lịch. Lưu ý định bật/tắt trong bảng `bot_control`. Khi bot thoát bất thường, thử lại sau 15 giây nếu vẫn được bật. |
| MySQL | Cài mới dùng [schema.sql](../database/schema.sql). DB cũ cần sao lưu, xác định migration đã chạy và áp dụng các bản còn thiếu theo thứ tự. Bản đã có 006 cần 007 và 008. |
| [Gửi thông báo](../src/jobs/message-scheduler.js) | Tin cá nhân cần sự đồng ý, hỗ trợ /consent và /stop. Chỉ gửi tới nhóm đã bật thông báo. Lịch PENDING trễ quá 60 giây bị bỏ qua. Lượt PROCESSING có thể tiếp tục khi bật lại. |

Chạy thật bằng `npm run web` hoặc dịch vụ systemd trong [hướng dẫn VPS](VPS.md). Không chạy thêm `npm start` với cùng cặp token. Lần cài mới mặc định tắt bot. Kiểm tra lịch cũ trước khi bật. Chưa có xác nhận triển khai production hoặc kiểm thử với khách thật.

## 3. Hai luồng dữ liệu cần phân biệt

**Chào hàng mà không sửa tồn.** Tại Nhập tồn kho, tải .xlsx hoặc dán vùng ô Google Sheets gồm tiêu đề và cột `product_id` hoặc `sku` duy nhất. Chọn **Chỉ soạn tin từ danh sách**. Kiểm tra nội dung không có giá, thông tin liên hệ, giờ Việt Nam và người nhận trước khi xác nhận. Việc nhập bảng không tự gửi tin.

**Cập nhật tồn.** Xuất bảng hiện tại, sửa `stock`, xem chênh lệch rồi xác nhận. Ô trống giữ nguyên, 0 là hết hàng, chưa có dữ liệu vẫn là chưa cập nhật. Tồn khả dụng bằng tồn thực tế trừ lượng đã giữ. Web chỉ cập nhật sản phẩm đã có. Lệnh /import của Admin Bot tạo sản phẩm mới nên không dùng để cập nhật tồn. Google Sheets hiện hỗ trợ sao chép và dán, chưa đồng bộ nền.

**Khi có MISA AMIS Kế toán.** Giữ tên tra cứu Telegram riêng với `vat_name` dùng nội bộ. Ghép `misa_id` theo kho và sản phẩm. [Bộ nhập hiện tại](../web/misa.js) nhận JSON đã chuẩn hóa và cần xác nhận trước khi ghi. Sau lần nhập AMIS đầu tiên cho mặt hàng, chặn sửa tồn tay và ghi đè từ bảng tính. Xem [mẫu JSON và quy trình](../HUONG-DAN.md). Chưa kết nối API trực tiếp. Trước khi tự động hóa cần xác nhận quyền đọc, mã định danh, trường tên xuất VAT, kho, đơn vị tính, thời điểm chốt và số tồn đã trừ giữ hàng hay chưa. Thống nhất cách cảnh báo dữ liệu cũ khi mất kết nối.

### Yêu cầu mới cho Web Admin · chưa triển khai

1. Thêm **Tích hợp → MISA AMIS Kế toán → Kết nối MISA** khi cần triển khai. Admin nhập cấu hình trực tiếp trên web. Xác định trường bắt buộc theo tài liệu và quyền API thực tế của đơn vị.
2. Cho phép thử kết nối chỉ đọc, chọn kho và ghép mã vật tư. Hiển thị lỗi dễ hiểu, trạng thái kết nối và thời điểm đồng bộ thành công gần nhất. Xử lý thông tin xác thực phía máy chủ, che giá trị khi hiển thị và không đưa bí mật vào Git, log hay bộ nhớ lâu dài của trình duyệt.
3. Xem trước chênh lệch tên VAT và số tồn trước khi xác nhận. Dùng lại quy tắc kiểm tra của [bộ nhập](../web/bridge.js). Không gửi tin tự động khi đồng bộ. Khi lỗi, giữ dữ liệu gần nhất và cảnh báo admin. Cho phép ngắt kết nối mà không xóa dữ liệu.
4. Khi chưa cấu hình MISA, mọi chức năng tra cứu, nhập Excel, dán Google Sheets và soạn thông báo vẫn phải hoạt động. Không bắt buộc admin dùng CLI để kết nối MISA khi tính năng web hoàn tất.

## 4. Hạ tầng theo ngân sách 0 đồng

Chủ dự án có thể tạo tài khoản Aiven, Vercel và Render trên gói miễn phí. Đây là các lựa chọn đã xem xét, chưa có tài nguyên cloud nào được xác nhận đã tạo cho dự án. Không yêu cầu tên miền Tenten hay hosting riêng.

| Dịch vụ | Kết quả kiểm tra và tác động |
|---|---|
| [Aiven](https://aiven.io/free-mysql-database-retired) | Đã ngừng tạo mới MySQL Free. PostgreSQL Free là hệ khác. Không thể chỉ đổi chuỗi kết nối vì ứng dụng dùng mysql2, schema và truy vấn MySQL. Chưa quyết định chuyển hệ quản trị dữ liệu. |
| [Vercel Hobby](https://vercel.com/pricing) | Chỉ dành cho cá nhân, phi thương mại. Loại khỏi phương án vận hành website doanh nghiệp Nhật Linh. |
| [Render Free](https://render.com/docs/free) | Web service ngủ sau 15 phút không có lưu lượng đến. Long polling gọi ra ngoài và bộ lập lịch trong tiến trình chưa bảo đảm chạy liên tục ở đây. Nếu thử webhook, vẫn cần giải pháp cho tác vụ theo lịch khi không có khách nhắn. |

### Chuyển nơi chạy bot theo hai chiều · yêu cầu chưa triển khai

**Hiện tại** có thể chạy tạm trên máy cá nhân trong giờ máy hoạt động. Khi máy tắt, ngủ hoặc mất kết nối, không thể bảo đảm tra cứu hay gửi đúng giờ. Không coi máy này là nguồn chạy 24/7. Đặc biệt, nếu cả web và MySQL cùng ở máy đó thì admin cũng không thể dùng web để bật máy từ xa.

**Khi có hạ tầng chạy liên tục**, máy chủ là nơi chạy chính. Máy cá nhân là phương án dự phòng, chỉ nhận việc khi được chuyển quyền. Có thể chuyển ngược về máy chủ sau khi khôi phục. Đây là chuyển nơi thực thi hai bot và bộ lập lịch, độc lập với việc chọn nguồn tồn kho Excel hay AMIS. [Tài liệu VPS](VPS.md) chỉ áp dụng nếu có máy Linux phù hợp.

Đề xuất cho phiên bản đầu là chuyển thủ công có xác nhận trên Web Admin, chưa tự động chuyển khi mất mạng.

1. Hiển thị nơi đang chạy, lần liên lạc gần nhất, trạng thái từng máy và trạng thái bật/tạm dừng do admin đặt. Tách nút **Chuyển nơi chạy** khỏi **Khởi chạy/Tạm dừng**. Chỉ cho người có quyền vận hành chuyển máy.
2. Trước khi chuyển, kiểm tra máy đích đang trực tuyến, kết nối được Telegram và cùng nguồn dữ liệu. Khi chuyển sang máy chủ, phải đặt MySQL và thông tin điều phối ở nơi vẫn truy cập được khi máy cá nhân tắt. Không dùng hai bản localhost ghi độc lập. Nếu chính máy chủ chứa DB bị hỏng, máy phụ cũng cần DB được khôi phục mới có thể tiếp quản.
3. Máy cũ ngừng nhận việc mới, hoàn tất hoặc đánh dấu lượt gửi chưa rõ kết quả. Chỉ cấp quyền chạy cho máy đích sau khi máy cũ nhả quyền hoặc hết hạn quyền chạy độc quyền. Máy mất quyền phải dừng nhận cập nhật và gửi tin. Nếu không xác minh được quyền, giữ trạng thái dừng. Chặn tiến trình cũ tự khởi chạy lại khi có mạng.
4. Kiểm tra tiến trình đích, ghi người chuyển, thời gian, nguồn, đích và kết quả. Giữ trạng thái tạm dừng qua các lần chuyển, giữ lịch và nhật ký gửi. Không tự gửi lại tin chưa rõ kết quả. Khi chuyển ngược, áp dụng cùng quy trình.

### Truy cập Web Admin · yêu cầu chưa triển khai

- Mỗi thành viên có tài khoản riêng, có thể thu hồi quyền và xem lịch sử thao tác theo người. Đề xuất tách quyền quản lý sản phẩm, gửi thông báo, điều khiển bot và quản lý tài khoản. Chờ chủ dự án chốt phân công.
- Ngoài đăng nhập, giới hạn truy cập bằng danh sách mạng được phép hoặc thiết bị đã đăng ký. Chưa chọn cơ chế cụ thể. Áp dụng cho cả giao diện và API. Từ chối truy cập ngoài phạm vi được duyệt. Quy định này dành cho quản trị, không giới hạn mạng của khách Telegram.
- Bản hiện tại dùng liên kết riêng cho một người và một WEB_ADMIN_ID. Không chia sẻ liên kết này cho cả nhóm. Không công khai cổng quản trị, MySQL hoặc danh sách IP và thiết bị trong repo.

## 5. Các thông tin còn thiếu

- Ưu tiên duyệt theo mạng văn phòng, theo từng thiết bị hay kết hợp cả hai? IP văn phòng cố định hay thay đổi? Có cần truy cập từ điện thoại bên ngoài văn phòng?
- Ai được duyệt thành viên, chuyển nơi chạy, bật/tắt bot, nhập tồn và xác nhận gửi tin?
- Máy cá nhân dùng hệ điều hành nào? MySQL đang ở phiên bản và migration nào? Có bản sao lưu khôi phục được chưa? Hai bot hiện chạy ở đâu?
- Có bao nhiêu nhóm và người nhận mỗi đợt? Tần suất cập nhật tồn và gửi tin thế nào? Kho nào làm chuẩn? Khi tích hợp AMIS, đơn vị có quyền đọc dữ liệu nào?

Chỉ ghi câu trả lời không nhạy cảm vào repo công khai. Giữ mật khẩu, token, liên kết quản trị, chuỗi kết nối, file khách hàng và bản sao DB ngoài Git.

## 6. Tiêu chí nghiệm thu trước khi vận hành

- [ ] Thử chuyển máy cá nhân → máy chủ → máy cá nhân khi có lịch đang chạy. Mỗi thời điểm chỉ một máy xử lý cập nhật và gửi. Kiểm tra máy cũ kết nối lại, máy đích ngoại tuyến và mất kết nối DB.
- [ ] Chuyển nơi chạy lúc bot đang tạm dừng và xác nhận cả hai máy đều không tự bật bot.
- [ ] Thử tài khoản hợp lệ trên mạng hoặc thiết bị được duyệt và ngoài phạm vi. Kiểm tra cả API, quyền từng người, thu hồi quyền và nhật ký thao tác.

- [ ] Kiểm tra phục hồi bản sao MySQL, đối chiếu sản phẩm và số tồn mẫu trước khi chuyển nguồn.
- [ ] Xác nhận khách tra cứu đúng, có liên hệ và không thấy giá hay tên VAT nội bộ.
- [ ] Kiểm tra nhập bảng không gây gửi tin, luồng chỉ soạn không đổi tồn, SKU trùng bị chặn.
- [ ] Thử gửi giới hạn bằng tài khoản thử đã đồng ý và nhóm thử. Kiểm tra /stop, hủy lịch và không gửi trùng sau khởi động lại.
- [ ] Tạm dừng rồi khởi động lại máy chủ, xác nhận web vẫn dùng được và bot vẫn tắt. Bật lại, kiểm tra cả hai bot và lịch khi không có truy cập web.
- [ ] Ghi lại nền tảng đã chọn, cách xem log, sao lưu, phục hồi và người phụ trách. Cập nhật tài liệu này khi thay đổi kiến trúc.
