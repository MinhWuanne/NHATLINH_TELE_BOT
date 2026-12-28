# Bàn giao dự án Nhật Linh

**Ngân sách hạ tầng 0 đồng, không dùng tên miền riêng. Web Admin là kênh quản trị chính.** Mã ứng dụng tại [1c570b4](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/commit/1c570b4c6df051ee3119d85636b93613368323b6) chưa được xác nhận triển khai 24/7. Database hiện ở localhost. Đã có hai bot Telegram, chưa xác nhận nơi đang chạy.

## 1. Phạm vi đã thống nhất

- Khách dùng Telegram để tìm sản phẩm, xem thông số, kiểm tra tồn, theo dõi sản phẩm, nhận thông báo giới thiệu hàng và lấy thông tin liên hệ.
- Không công khai giá. Không thêm yêu cầu báo giá, giỏ hàng, đơn hàng, thanh toán hoặc quy trình bán hàng vào bot. Giao dịch diễn ra qua người liên hệ.
- Web Admin là nơi thao tác chính. Telegram Admin Bot chỉ là kênh phụ. Ưu tiên chuyển các thao tác còn phụ thuộc Admin Bot như tạo sản phẩm, quản lý danh mục và thành viên lên web. Giữ cả hai bot hiện có.
- Admin dùng website để quản lý danh sách, nhập tồn, cập nhật liên hệ, chọn mặt hàng muốn chào, xem trước và lên lịch thông báo. Admin cần bật hoặc tạm dừng bot mà vẫn truy cập được website.
- Mục tiêu vận hành là chạy 24/7 khi admin bật bot, kể cả khi máy cá nhân đã tắt. Chỉ xem xét gói miễn phí. Không tự kích hoạt gói trả phí hoặc dựa vào ưu đãi dùng thử có thời hạn để vận hành lâu dài.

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

**Đề xuất cần xác nhận trước tiên** là dùng máy sẵn có có thể bật liên tục với MySQL hiện tại, Web Admin, hai bot và scheduler. Cách này tránh phí thuê mới, vẫn phụ thuộc nguồn điện, Internet và chi phí vận hành máy. Nếu máy tắt hoặc ngủ, bot và lịch cũng dừng. Giữ trang quản trị ở localhost hoặc qua kênh riêng. Không mở trực tiếp cổng web hoặc MySQL ra Internet. [Tài liệu VPS](VPS.md) chỉ là tham khảo cho máy Linux phù hợp.

Nếu không có máy chạy liên tục, cần đánh giá lại khả năng đáp ứng lịch gửi và thời gian hoạt động trước khi cam kết 24/7. Không tự chuyển database, tách frontend hoặc đổi sang webhook chỉ vì có tài khoản miễn phí.

## 5. Các thông tin còn thiếu

- Máy đang chạy MySQL có thể bật 24/7 không? Hệ điều hành nào? Admin cần truy cập từ máy đó hay từ xa?
- MySQL đang ở phiên bản và migration nào? Có bản sao lưu khôi phục được chưa? Hai bot hiện chạy ở đâu?
- Bao nhiêu sản phẩm, khách hàng, nhóm và người nhận mỗi đợt? Tần suất cập nhật tồn và gửi tin thế nào?
- Kho nào làm chuẩn? Có bao nhiêu người quản trị? Khi tích hợp AMIS, đơn vị có quyền đọc dữ liệu nào?

Chỉ ghi câu trả lời không nhạy cảm vào repo công khai. Giữ mật khẩu, token, liên kết quản trị, chuỗi kết nối, file khách hàng và bản sao DB ngoài Git.

## 6. Tiêu chí nghiệm thu trước khi vận hành

- [ ] Kiểm tra phục hồi bản sao MySQL, đối chiếu sản phẩm và số tồn mẫu trước khi chuyển nguồn.
- [ ] Xác nhận khách tra cứu đúng, có liên hệ và không thấy giá hay tên VAT nội bộ.
- [ ] Kiểm tra nhập bảng không gây gửi tin, luồng chỉ soạn không đổi tồn, SKU trùng bị chặn.
- [ ] Thử gửi giới hạn bằng tài khoản thử đã đồng ý và nhóm thử. Kiểm tra /stop, hủy lịch và không gửi trùng sau khởi động lại.
- [ ] Tạm dừng rồi khởi động lại máy chủ, xác nhận web vẫn dùng được và bot vẫn tắt. Bật lại, kiểm tra cả hai bot và lịch khi không có truy cập web.
- [ ] Ghi lại nền tảng đã chọn, cách xem log, sao lưu, phục hồi và người phụ trách. Cập nhật tài liệu này khi thay đổi kiến trúc.
