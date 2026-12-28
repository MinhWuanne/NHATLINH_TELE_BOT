# Bàn giao dự án Nhật Linh

Mốc mã nguồn đã kiểm tra là [1c570b4](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/commit/1c570b4c6df051ee3119d85636b93613368323b6). **Chưa chốt nhà cung cấp, ngân sách hoặc máy chủ chạy thật.** Việc đầu tiên của người tiếp quản là chạy demo, xác nhận dữ liệu hiện có và chọn nơi chạy bot. Chưa cần đổi kiến trúc để thử nghiệm.

## 1. Phạm vi đã thống nhất

- Khách dùng Telegram để tìm sản phẩm, xem thông số, kiểm tra tồn, theo dõi sản phẩm, nhận thông báo giới thiệu hàng và lấy thông tin liên hệ.
- Không công khai giá. Không thêm yêu cầu báo giá, giỏ hàng, đơn hàng, thanh toán hoặc quy trình bán hàng vào bot. Giao dịch diễn ra qua người liên hệ.
- Admin dùng website để quản lý danh sách, nhập tồn, cập nhật liên hệ, chọn mặt hàng muốn chào, xem trước và lên lịch thông báo. Admin cần bật hoặc tạm dừng bot mà vẫn truy cập được website.
- Mục tiêu vận hành là chạy 24/7 khi admin bật bot, kể cả khi máy cá nhân đã tắt. Ưu tiên tiết kiệm chi phí, chưa có quyết định bắt buộc dùng gói miễn phí.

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

## 4. Phương án triển khai đang cân nhắc

| Phương án | Điều kiện và việc cần làm |
|---|---|
| VPS Ubuntu + systemd | Gần nhất với mã hiện tại. Giữ long polling, web và bot cùng máy. Dùng MySQL cục bộ hoặc kiểm tra cấu hình kết nối MySQL từ xa. Có sẵn [tệp dịch vụ](../deploy/nhatlinh.service). |
| Vercel + Render + Aiven | Phương án thử nghiệm, chưa triển khai. Cần tách giao diện và API, bổ sung xác thực web, điều chỉnh địa chỉ lắng nghe, cổng và quyền truy cập. Nếu tách worker, thay cách điều khiển tiến trình con bằng cơ chế nhận trạng thái bật/tắt từ DB. |
| 123HOST và Tenten | Xác minh gói hosting có cho chạy Node.js nền, tự khởi động lại và kết nối ra ngoài hay không. Xác minh điều kiện tên miền, DNS và phí gia hạn. Tên miền riêng chưa cần cho bản VPS qua SSH. |

[Render Free](https://render.com/docs/free) có thể ngủ sau 15 phút không nhận lưu lượng đến. [Vercel Functions](https://vercel.com/docs/functions/limitations) giới hạn thời gian chạy. Nếu dùng webhook thay long polling, vẫn cần cơ chế chạy lịch độc lập khi không có khách nhắn. Kiểm tra giới hạn, chi phí, điều kiện sử dụng và khả năng chạy liên tục của từng gói trước khi chọn. Không đưa cổng quản trị hiện tại hoặc MySQL ra Internet công khai.

## 5. Những thông tin cần hỏi chủ dự án

| # | Cần xác nhận |
|---|---|
| 1 | Ngân sách mỗi tháng, có cần thử miễn phí trước hay không? |
| 2 | Aiven còn dịch vụ nào hoạt động? Có phải MySQL, phiên bản nào, yêu cầu TLS/CA và giới hạn kết nối ra sao? |
| 3 | Render đang có dịch vụ gì, gói nào, đã kết nối đúng repo GitHub chưa? |
| 4 | Vercel đã kết nối repo chưa, có dự án cần giữ lại không? |
| 5 | Đã có tên miền, quyền quản lý DNS hoặc gói 123HOST nào? |
| 6 | Database chính đang ở máy cá nhân hay cloud? Đã có dữ liệu thật, bản sao lưu và migration nào? |
| 7 | Đã tạo đủ hai bot chưa, đang chạy ở đâu, dùng polling hay webhook? |
| 8 | Nguồn sản phẩm hiện tại là Excel, Google Sheets hay MySQL? Kho nào làm chuẩn? |
| 9 | Có bao nhiêu sản phẩm và tần suất cập nhật tồn dự kiến? |
| 10 | Số khách, nhóm, người nhận mỗi chiến dịch và số admin dự kiến? |

Chỉ ghi câu trả lời không nhạy cảm vào repo công khai. Giữ mật khẩu, token, liên kết quản trị, chuỗi kết nối, file khách hàng và bản sao DB ngoài Git. Dùng biến môi trường hoặc kho bí mật của nền tảng.

## 6. Tiêu chí nghiệm thu trước khi vận hành

- [ ] Kiểm tra phục hồi bản sao MySQL, đối chiếu sản phẩm và số tồn mẫu trước khi chuyển nguồn.
- [ ] Xác nhận khách tra cứu đúng, có liên hệ và không thấy giá hay tên VAT nội bộ.
- [ ] Kiểm tra nhập bảng không gây gửi tin, luồng chỉ soạn không đổi tồn, SKU trùng bị chặn.
- [ ] Thử gửi giới hạn bằng tài khoản thử đã đồng ý và nhóm thử. Kiểm tra /stop, hủy lịch và không gửi trùng sau khởi động lại.
- [ ] Tạm dừng rồi khởi động lại máy chủ, xác nhận web vẫn dùng được và bot vẫn tắt. Bật lại, kiểm tra cả hai bot và lịch khi không có truy cập web.
- [ ] Ghi lại nền tảng đã chọn, cách xem log, sao lưu, phục hồi và người phụ trách. Cập nhật tài liệu này khi thay đổi kiến trúc.
