# 016 · Tra cứu và nhắn tin trong Telegram

## Cập nhật

Với hệ thống đang chạy bản 015, cập nhật mã rồi khởi động lại Web Admin bằng `npm run web` theo quy trình hiện tại. Không cần migration, nhập lại Excel hay thay token. Tránh chạy đồng thời hai tiến trình lấy tin của cùng một bot.

## Dành cho khách

Sau khi đăng nhập, gửi `/start` và bấm **Danh mục**. Chọn loại thiết bị rồi lọc theo những đặc điểm có trong nhóm đó. Ví dụ, với SSD có thể chọn **Giao tiếp → SAS**, **Dung lượng → 1.92 TB**, sau đó chọn hãng nếu có nhiều lựa chọn. Khi tất cả sản phẩm có cùng một giá trị, giá trị này hiện ngay trong tiêu đề. Bấm **Xem sản phẩm** để mở danh sách, bấm mã hàng để xem chi tiết. **Quay lại** giữ trang đang xem hoặc bỏ điều kiện cuối. **Danh mục gốc** mở cây phân loại trong MySQL.

- Nút còn hàng chỉ tính sản phẩm đã cập nhật tồn và có số lượng khả dụng lớn hơn 0. Chấm trắng là chưa cập nhật, đỏ là hết hàng và xanh là còn hàng.
- Có thể gõ trực tiếp mã sản phẩm. Khi bắt đầu bằng SSD, HDD, CPU, GPU, RAM hoặc HBA, tìm kiếm toàn bộ danh mục ưu tiên đúng loại linh kiện và loại các nhóm khác đã nhận diện. Vẫn giữ mã khớp chính xác. Tìm nhiều lựa chọn bằng dấu phẩy hoặc tìm trong danh mục gốc vẫn dùng cách tìm trước đây.
- Bộ lọc lấy dữ liệu hiện tại theo từng lần bấm. Khi giá trị cũ biến mất, chọn lại từ danh mục. Nhóm và thuộc tính suy ra từ tên, danh mục, hãng và mô tả được phép hiển thị. Cần kiểm tra mã và tài liệu kỹ thuật trước khi tư vấn tương thích. Mô tả ổ đĩa ghi đồng thời SSD và HDD được xếp riêng để kiểm tra.

## Nhân viên nhắn trước

Quản lý hoặc Super Admin mở **Hộp thư → Có thể nhắn**, tìm tên thành viên, chọn đúng khách, nhập lời chào rồi bấm **Nhắn bằng bot**. Thành viên còn đăng nhập có thể nhận tin đầu tiên kể cả khi đã mở menu hơn 15 phút trước hoặc lịch sử tra cứu đã được dọn. Bộ lọc **Vừa mở menu** chỉ hiển thị các lượt mở gần đây. Trang chủ của khách có ba hàng nút. Thông tin về lịch sử tra cứu nằm trong **Hướng dẫn**. Bot khách phải đang chạy. Khách chưa đăng nhập, chưa được duyệt hoặc đã bị khóa vẫn theo luồng xác thực cũ.

Khách nhận nội dung tin hoặc ảnh từ chính bot. Trong phiên này tin chữ và ảnh của khách vào Hộp thư, không chạy tìm kiếm. Khách không cần bấm nút hỗ trợ. Một người phụ trách tại một thời điểm. Nhân viên bấm **Trả lại cho bot** khi xong. Khách cũng có thể dùng `/start`, `/search`, `/categories` hoặc `/endchat`. Sau 15 phút không hoạt động, nếu khách gửi tin vào phiên hết hạn thì bot báo tin đó chưa được chuyển. Không yêu cầu khách gửi mật khẩu hoặc OTP.

## Rà soát riêng trên máy

```powershell
node scripts/review-catalog.js "duong-dan-den-bang-hang.xlsx"
```

Công cụ chỉ dùng cột số thứ tự và mô tả của sheet Microsoftgenuine. Nếu có `database/catalog-import.json`, công cụ so khớp từng mô tả sau chuẩn hóa chữ và dấu câu, mỗi bản ghi đối chiếu tối đa một lần. Số dòng dùng để kiểm tra bằng mắt, không dùng làm mã sản phẩm. Bản nhập cũ có thể khác MySQL hiện hành. Không suy ra tồn từ các cột phụ, không tự gộp các dòng giống nhau. Giữ bảng hàng, giá, thông tin liên hệ và bản nhập trên máy riêng.

## Kiểm tra

Chạy `npm run check`. Kịch bản `npm run test:web:mysql` chỉ dành cho MySQL thử nghiệm riêng với Telegram giả lập. Khi nghiệm thu, dùng tài khoản thử để kiểm tra nút quay lại sau khi lưu, lọc tồn sau khi cập nhật và chat hai chiều với ảnh.
