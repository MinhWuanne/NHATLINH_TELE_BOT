# Nhật Linh · Bàn giao dự án sau bản 015

**Ngày rà soát 28/12/2026** · [Mã nguồn 505369b](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/tree/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c) · [GitHub Actions đã đạt](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/actions/runs/52338265316)

> **Kết luận.** Có thể tiếp tục dùng Telegram để tra cứu, nhận thông báo và hỗ trợ khách khi máy chạy ứng dụng và MySQL cùng hoạt động. Web Admin đã xử lý được phần lớn việc hằng ngày. Ba việc còn thiếu so với mục tiêu ban đầu là vận hành độc lập 24/7, kết nối trực tiếp MISA AMIS Kế toán và chuyển hết tác vụ quản trị thường dùng lên web.

Dự án phục vụ khoảng 400 mặt hàng, dự kiến 100 khách và 3–7 quản trị viên. Ngân sách hạ tầng 0 đồng, không dùng tên miền riêng. Các con số này là quy mô dự kiến. Chưa có kết quả đo tải với 100 khách đồng thời.

**Giữ nguyên phạm vi.** Telegram giúp khách tìm hàng, xem tồn và liên hệ Nhật Linh. Giá bán, báo giá, giỏ hàng, đơn hàng và thanh toán nằm ngoài phạm vi. Màn hình sản phẩm không có trường giá bán. Người soạn vẫn cần kiểm tra tên, mô tả, ảnh và nội dung tự nhập trước khi công khai.

## 1. Những gì đã hoàn thành

| Khu vực | Chức năng dùng được ở bản 015 | Nơi thao tác |
|---|---|---|
| Truy cập của khách | Gửi yêu cầu bằng `/start`, duyệt theo Telegram ID, cấp tài khoản, đăng nhập, đăng xuất, xem hồ sơ và 20 lần đăng nhập hoặc đăng xuất gần nhất | Bot khách và Admin Bot |
| Tra cứu | Duyệt nhóm hàng, tìm trong nhánh danh mục, xem SKU, model, thông số, bảo hành, liên hệ và lưu sản phẩm yêu thích | Bot khách |
| Hiển thị | Chuyển Việt / English bằng nút hoặc `/language`, nhớ theo Telegram ID. Tên đầy đủ nằm trong nội dung, tối đa 5 sản phẩm mỗi trang, chọn bằng nút số | Bot khách |
| Tìm kiếm 015 | Không phân biệt hoa thường và dấu tiếng Việt. Hỗ trợ viết tắt, một số lỗi gõ, đảo ký tự, nhiều lựa chọn cách nhau bằng dấu phẩy. Ưu tiên khớp chính xác, có nhãn gần đúng | Cả hai bot và Web Admin |
| Danh mục | Lọc tồn, tìm theo tên, SKU, model, thương hiệu, mã AMIS, tên VAT và `#ID`. Sửa tên, ẩn hoặc hiện lại, chọn tất cả mặt hàng hợp lệ trong kết quả, bỏ chọn | Web Admin |
| Kho | Phân biệt còn hàng, hết hàng và chưa cập nhật. Tồn khả dụng bằng tồn thực tế trừ phần đã giữ, tối thiểu bằng 0. Có lịch sử biến động theo kho | Bot khách xem tồn, admin cập nhật |
| Bảng tính | Xuất Excel, nhập `.xlsx` hoặc dán vùng ô Google Sheets. Kiểm tra mã trùng, xem chênh lệch, xác nhận trước khi ghi. Có thể chỉ chọn hàng để soạn tin mà không đổi tồn | Web Admin |
| Thông báo | Chọn hàng, sửa nội dung và liên hệ, xem trước, lưu nháp, chọn người nhận, hẹn giờ Việt Nam và hủy. Dán hoặc tải tối đa 10 ảnh theo thứ tự | Web Admin |
| Hỗ trợ | Xem khách vừa tra gì, số kết quả, các sản phẩm ở trang đầu và sản phẩm đã mở. Lọc khách cần giúp, chờ phản hồi hoặc do mình phụ trách. Tiếp quản, chat chữ và ảnh hai chiều, trả lại cho bot | Web Admin và bot khách |
| Thành viên | Tìm kiếm, lọc trạng thái, 10 tài khoản mỗi trang, khóa hoặc mở khóa. Super Admin có thể xóa sau khi nhập đúng tên xác nhận | Web Admin |
| Quản trị | Ba vai trò, cấp và thu hồi trình duyệt, đổi quyền, đặt lại mật khẩu, xem nhật ký, giới hạn mạng hoặc thiết bị | Web Admin |
| Điều khiển | Khởi chạy hoặc tạm dừng cả hai bot và bộ lập lịch trong khi web vẫn hoạt động. Chuyển nguồn chạy thủ công hai chiều. Thử khởi động lại tiến trình bot sau 15 giây nếu thoát bất thường | Web Admin |

### Ví dụ kiểm tra tìm kiếm

Trên bản SQL được cung cấp có 448 sản phẩm đang hoạt động, thử bộ tìm kiếm với dữ liệu sản phẩm cho cùng **7 kết quả** khi nhập `winsvr`, `win svr` hoặc `Windows Server`. Cụm này được kiểm tra liền nhau sau chuẩn hóa, tránh lẫn máy Windows 11 trong nhóm “Máy tính & Máy chủ”. Kết quả có thể đổi khi danh mục thay đổi.

| Nhập thử | Điều cần quan sát |
|---|---|
| `win svr dat 2025` | Tìm đúng Windows Server Datacenter 2025 kể cả tên viết tắt |
| `microsfot` | Đề xuất Microsoft và đánh dấu gần đúng |
| `SSD 1.92T, SSD 3.84TB` | Gộp hai lựa chọn, loại kết quả trùng |
| `winsvr 2024` | Không thay năm thành 2022 hay 2025 để ép ra kết quả |

Từ viết tắt được khai báo trong [bộ tìm kiếm](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/src/shared/search.js). Khi gặp cách viết mới, thêm cả ví dụ đúng lẫn trường hợp dễ nhầm vào [kiểm thử tìm kiếm](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/test/search.test.js).

## 2. Việc nào làm trên web, việc nào cần Admin Bot

Quyền Web Admin được kiểm tra ở máy chủ trong [web/access.js](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/web/access.js). Mỗi cấp cao hơn kế thừa quyền cấp dưới.

| Vai trò | Quyền chính |
|---|---|
| Nhân viên · `STAFF` | Xem danh mục, sửa tên, ẩn hoặc hiện sản phẩm, chọn hàng và tạo nháp. Không có Hộp thư hoặc quyền kích hoạt gửi |
| Quản lý · `MANAGER` | Thêm quyền xuất và cập nhật tồn, sửa liên hệ, kích hoạt hoặc hủy thông báo, điều khiển bot, quản lý trạng thái thành viên và chat với khách |
| Super Admin · `OWNER` | Thêm quyền chuyển máy chạy, xóa thành viên, quản lý tài khoản web, trình duyệt và nhật ký hệ thống |

- **Đăng nhập web.** Nhập ID Telegram và mật khẩu web trước. Khi cần ghép trình duyệt, mã dùng một lần có hiệu lực 15 phút. Phiên đăng nhập kéo dài 8 giờ, trình duyệt được ghi nhớ tối đa 90 ngày. Đăng xuất thông thường giữ ghép nối. Xóa cookie, dùng trình duyệt khác, bị thu hồi hoặc hết hạn có thể phải ghép lại.
- **Giới hạn truy cập.** `BOTH` yêu cầu đúng mạng và trình duyệt đã ghép. `DEVICE` dùng trình duyệt, `NETWORK` dùng mạng. Ghép nối dựa trên cookie của hồ sơ trình duyệt. Mọi chế độ đều cần tài khoản. Mặc định web nghe tại `127.0.0.1:4178`.
- **Admin Bot vẫn cần thiết** để duyệt yêu cầu của khách, đặt lại mật khẩu thành viên, tạo sản phẩm và nhóm hàng, quản lý thông số, điều chỉnh tồn từng món, thiết lập nhóm Telegram, lịch gửi lặp và báo cáo giao tin. Bot dùng danh sách ID quản trị và PIN riêng. Khi đổi nhân sự, rà cả quyền Web Admin lẫn danh sách ID của Admin Bot.

## 3. Những gì còn thiếu hoặc cần lưu ý

| Hạng mục | Hiện trạng và ảnh hưởng | Đề xuất |
|---|---|---|
| Nhận tin mặc định | `/start` ghi nhận liên hệ. Chỉ `/consent` bật nhận tin riêng, `/stop` tắt. Duyệt hoặc đăng nhập chưa tự bật như mong muốn ban đầu. Danh sách nhận tin riêng dựa vào liên hệ và đăng ký, độc lập với trạng thái thành viên | Hiển thị trạng thái nhận tin khi đăng nhập, cho phép đổi bằng một nút. Chốt quy tắc cho khách mới và tài khoản bị khóa. Giữ nguyên lựa chọn của khách đã dùng `/stop` |
| Ngôn ngữ | Giao diện khách có Việt và Anh. Tên hàng, mô tả và nội dung chiến dịch giữ nguyên bản nhập. Mỗi chiến dịch có một nội dung chung | Trước mắt có thể tự soạn tiếng Anh hoặc song ngữ. Sau đó thêm các ô Việt, Anh, Trung và bản mặc định, xem trước theo ngôn ngữ trước khi gửi |
| Quản trị trên web | Thiếu một số thao tác nêu ở mục 2. Web hiển thị tối đa 100 chiến dịch gần nhất, có lịch một lần và chọn một nhóm mỗi lần kích hoạt | Đưa duyệt thành viên và tạo sản phẩm lên web trước. Sau đó bổ sung lịch lặp, chọn nhiều nhóm, tạm dừng, tiếp tục và báo cáo theo người nhận |
| Google Sheets | Dán thủ công dữ liệu từ bảng tính hoặc tải Excel. Chưa đọc trực tiếp từ đường dẫn và chưa đồng bộ nền | Giữ cách nhập hiện tại nếu tần suất thấp. Chỉ bổ sung đồng bộ khi đã thống nhất nguồn tồn chính |
| MISA AMIS Kế toán | Có ghép mã, tên VAT nội bộ và nhập JSON qua dòng lệnh. Chưa có nút kết nối, xác thực API, đồng bộ tự động hoặc cảnh báo tồn quá cũ | Làm thử kết nối chỉ đọc, chọn kho, ghép vật tư, đối soát chênh lệch rồi xác nhận. Hiển thị lần đồng bộ thành công cuối, giữ số liệu gần nhất khi lỗi |
| Chạy 24/7 | Có cơ chế chuyển máy và mẫu dịch vụ Linux. Chưa xác nhận có máy chủ và MySQL độc lập với máy cá nhân, chưa tự chuyển máy dự phòng | Xác minh nơi chạy liên tục trong ngân sách trước. Thử tắt máy cá nhân và kiểm tra từ máy khác. Chỉ công nhận 24/7 sau khi kiểm tra khởi động lại và mất kết nối |
| Hiệu năng | Bot lấy danh sách ứng viên từ MySQL rồi chấm điểm trong Node.js cho từng lần tìm. Web tải danh mục rồi tìm trong trình duyệt. Chưa đo thời gian đáp ứng khi nhiều người tra cùng lúc | Đo với dữ liệu hiện có. Nếu chậm, lưu tạm chỉ mục tên và mã, làm mới khi sửa danh mục. Luôn giữ số tồn ở trang chi tiết cập nhật |
| Bảo trì | Các tệp `src/admin/bot.js`, `src/client/bot.js` và `web/app.js` đang chứa nhiều chức năng. Một số hướng dẫn cũ còn dùng tên nút hoặc mốc nâng cấp trước 014 | Tách dần theo chức năng, giữ bộ kiểm thử trước khi tách. Dùng hướng dẫn Web Admin và schema hiện tại làm mốc khi cập nhật tài liệu |

### Ba lưu ý về dữ liệu kho

1. **Hàng đã có.** Xuất Excel từ web, ưu tiên ghép theo `product_id`. Chỉ dùng `sku` nếu duy nhất. Ô tồn trống giữ nguyên, số 0 xác nhận hết hàng. Không dùng `/import` của Admin Bot để cập nhật danh sách cũ vì lệnh đó tạo sản phẩm mới.
2. **Khi có MISA.** Ghép `misa_id` theo kho. `vat_name` lưu riêng với tên Telegram. Chạy `npm run misa -- snapshot.json` để xem trước và chỉ xác nhận sau khi kiểm tra đúng kho, thời điểm và số lượng. Sau lần nhập MISA đầu tiên, luồng nhập bảng tính trên web và chỉnh tồn thủ công của Admin Bot chặn ghi đè mặt hàng đó. [Mẫu dữ liệu và lệnh xác nhận](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/HUONG-DAN.md).
3. **Rủi ro cần sửa trước khi dùng MISA thật.** [Script nhập danh mục ban đầu](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/src/scripts/import-catalog.js) yêu cầu đúng 448 sản phẩm, có thể cập nhật tồn và bật lại sản phẩm cũ. Luồng này chưa kiểm tra nguồn MISA như [dịch vụ kho](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/src/services/inventory.service.js). Tránh chạy lại trên kho đang dùng. Bổ sung kiểm tra nguồn và bài thử chứng minh nhập lại không đổi tồn MISA hay tự hiện hàng đã ẩn.

### Dữ liệu hỗ trợ và dung lượng MySQL

| Dữ liệu | Cách lưu và giới hạn hiện tại |
|---|---|
| Trước khi tiếp quản | Tối đa 10 lượt trong 24 giờ cho mỗi tài khoản, lưu từ khóa tối đa 500 ký tự, số kết quả và ID hàng đã hiển thị. Hộp thư dựng lại tên từ danh mục hiện tại. Đây là phần tóm tắt để hỗ trợ, không phải bản sao toàn bộ cuộc trò chuyện |
| Cảnh báo cần giúp | Lượt tìm gần nhất không có kết quả trong 15 phút, khách còn đăng nhập, chưa mở sản phẩm khác, chưa có người tiếp quản hoặc trả lời. Mở Hộp thư, lọc **Không có kết quả**, kiểm tra từ khóa rồi chọn **Gửi và tiếp quản** |
| Chat trực tiếp | Mỗi phiên có một người phụ trách. Tự kết thúc sau 15 phút không có tin nhắn, hoặc khách dùng `/endchat`, hoặc admin trả lại cho bot. Dọn tin quá 30 ngày và chỉ giữ tối đa 100 tin gần nhất mỗi cuộc sau khi dọn |
| Ảnh chat | Admin dán hoặc tải một ảnh mỗi tin. Khách gửi bằng chế độ Ảnh của Telegram. MySQL giữ mã `file_id`, tải từ Telegram khi xem. Việc xem lại phụ thuộc Telegram |
| Ảnh thông báo | Lưu JPEG nén một lần cho từng vị trí trong chiến dịch và tái sử dụng mã Telegram khi có. Ảnh đơn tối đa 1 MiB, album tối đa 10 ảnh × 512 KiB. Không nhân bản JPEG theo số người nhận |
| Dữ liệu tăng lâu dài | Chưa thấy lịch tự dọn ảnh chiến dịch, lịch sử gửi và các nhật ký vận hành. Ví dụ 100 chiến dịch có đủ 10 ảnh sát mức tối đa có thể chiếm khoảng 500 MiB riêng phần JPEG, chưa tính bản sao lưu |

Dọn hỗ trợ chạy lúc khởi động và mỗi giờ khi ứng dụng hoạt động. Cần theo dõi riêng dung lượng ảnh chiến dịch và quy định thời gian lưu trước khi bổ sung tác vụ dọn. Không xóa ảnh của lịch còn hiệu lực hoặc đang chờ gửi lại.

### Khi gửi thông báo

- Bản nháp chưa gửi tin. Kiểm tra nội dung và người nhận lúc kích hoạt. Giới hạn soạn trên web là 4.096 ký tự cho văn bản và 1.024 ký tự khi kèm ảnh. Nhóm phải bật nhận thông báo.
- Người nhận được lập khi kích hoạt. [Bộ lập lịch](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/src/jobs/message-scheduler.js) kiểm tra lại đăng ký hoặc trạng thái nhóm trước khi gửi. Lịch chờ trễ quá 60 giây bị đánh dấu `MISSED`. Lượt đang xử lý có thể tiếp tục khi bật lại.
- Kiểm tra báo cáo giao tin trước khi gửi lại. Trạng thái chiến dịch hoàn tất vẫn có thể bao gồm lượt lỗi hoặc bị bỏ qua. Khi kết quả gửi không chắc chắn, chương trình hạn chế gửi lặp.

## 4. Đề xuất thứ tự cải tiến

Các mốc sau là đề xuất để lên kế hoạch. Chưa phát hành các bản này.

| Ưu tiên | Việc nên làm | Điều kiện nghiệm thu |
|---|---|---|
| Trước khi mở rộng | Rà soát token hai bot, PIN quản trị và thông tin đăng nhập. Thay thông tin từng bị chia sẻ nếu còn dùng. Tách tài khoản MySQL của ứng dụng khỏi tài khoản quản trị. Sao lưu và thử khôi phục | Chạy được trên bản phục hồi riêng, đối chiếu số sản phẩm và tồn mẫu. Không để dữ liệu thật, `.env`, mã ghép hay token trong Git |
| 016 · Web Admin | Duyệt khách, cấp lại mật khẩu, tạo và sửa sản phẩm, danh mục, thông số. Cho khách xem và thay đổi trạng thái nhận tin | Quản lý xử lý được một yêu cầu mới trọn vẹn trên web. Kiểm tra từng vai trò và trường hợp khách đã ngừng nhận tin |
| 017 · Kho và MISA | Bảo vệ tất cả đường ghi tồn, bổ sung nút kết nối, thử đọc và đối soát trên một kho. Làm rõ tồn MISA đã trừ lượng giữ hay chưa | Sai kho, dữ liệu cũ, mã trùng hoặc mất kết nối đều không làm sai số tồn. Không kết nối MISA vẫn dùng được Excel |
| 018 · Thông báo | Thêm báo cáo đã gửi, bỏ qua, trễ và lỗi. Tạo bản dịch thủ công theo ngôn ngữ. Theo dõi dung lượng và thiết lập lưu trữ ảnh cũ | Thử với nhóm nội bộ, mỗi người nhận đúng một phiên bản. Xác nhận `/stop` vẫn có tác dụng sau khi đã lên lịch |
| Khi có hạ tầng | Đặt ứng dụng và MySQL trên nguồn có thể chạy liên tục. Giữ máy cá nhân làm dự phòng. Theo dõi tiến trình, lần sao lưu và dữ liệu kho quá hạn | Tắt máy cá nhân mà khách vẫn tra được. Chuyển nguồn hai chiều không chạy trùng bot. Sau khi khởi động lại, kiểm tra lịch gửi và thử phục hồi dữ liệu |

## 5. Bắt đầu cho người tiếp quản

**Kiến trúc.** Node.js 22 phục vụ giao diện và API từ [web/server.js](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/web/server.js). [Bộ điều phối](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/web/routing.js) chọn máy được chạy. [Tiến trình con](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/src/index.js) chạy hai bot Telegraf và bộ lập lịch. Trạng thái chung nằm trong MySQL. Hai nguồn phải dùng cùng cơ sở dữ liệu, cùng cặp bot và tên `BOT_SOURCE` khác nhau. `BOT_ONLY=1` tắt giao diện trên máy chỉ chạy bot. Nếu MySQL vẫn nằm trên máy cá nhân thì tắt máy đó cũng làm nguồn từ xa mất kết nối dữ liệu.

**Thử trên máy mới** trong thư mục dự án với Node.js 22.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run check
npm.cmd run demo
```

Mở đúng liên kết do terminal in ra. Demo chỉ dùng dữ liệu mẫu. Dừng bằng Ctrl+C trước khi chạy chế độ thật.

**Chạy thật.** Đọc [hướng dẫn Web Admin](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/docs/WEB-ADMIN.md) và [hướng dẫn VPS](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/docs/VPS.md). Cài mới dùng [schema.sql](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/database/schema.sql). DB cũ cần sao lưu, xác định mốc hiện tại và chỉ chạy các migration còn thiếu đến 014. **Từ 014 lên 015 không cần chạy SQL.** Dùng `npm run web:admin -- bootstrap` khi tạo chủ quản trị đầu tiên. Khởi động bằng `npm run web`. Không chạy thêm `npm start` song song vì hai lệnh mở cùng ứng dụng. Kiểm tra kho, liên hệ, nguồn chạy và lịch còn hiệu lực trước khi bật bot.

### Kết quả rà soát bản 015

- Đối chiếu cây dự án tại commit trên gồm 84 tệp được Git theo dõi, 14 tệp migration và 44 định nghĩa bảng trong schema cài mới. Đã kiểm tra cú pháp cả 50 tệp JavaScript bằng Node.js 22.17.0.
- `npm run check` đạt **38/38** bài kiểm thử. [Kiểm thử tích hợp](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/scripts/integration-web.js) đạt trên MySQL 8 riêng với Telegram giả lập, gồm chuyển nguồn, phân quyền, ghép máy, thành viên, tìm kiếm, hộp thư, gửi ảnh và album.
- Đã thử danh mục demo trên Chrome ở kích thước máy tính và điện thoại, gồm bộ lọc tồn, chọn hàng, từ khóa viết tắt, nhãn gần đúng và làm mới trang.
- **Chưa xác minh trong lần rà soát này** việc gửi cho khách Telegram thật, kết nối API AMIS thật, chuyển đổi giữa hai máy chủ vật lý, kiểm thử tải dài hạn hay phục hồi bản sao MySQL đang vận hành. Kiểm thử tích hợp phải dùng MySQL riêng dành cho thử nghiệm.

### Tra nhanh mã nguồn

- [Bot khách](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/src/client/bot.js) · [Admin Bot](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/src/admin/bot.js) · [Giao diện web](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/web/app.js)
- [Nhập bảng tính](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/web/bridge.js) · [Ghi tồn](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/web/store.js) · [Đầu vào AMIS](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/web/misa.js)
- [Hộp thư và dọn dữ liệu](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/src/services/support.js) · [Chiến dịch](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/src/services/message-campaign.service.js) · [Ảnh thông báo](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/src/services/campaign-photo.js)
- [Kịch bản kiểm thử tự động](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/.github/workflows/ci.yml) · [Mẫu dịch vụ Linux](https://github.com/MinhWuanne/NHATLINH_TELE_BOT/blob/505369b7c89ae2ec2eb6279ca0ac7bb014d6763c/deploy/nhatlinh.service)
