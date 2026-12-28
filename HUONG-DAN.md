# Nhật Linh • Quản trị danh mục và thông báo

Bản phát triển từ commit 3103844. Hướng dẫn này thay thế phần khởi chạy trong README cũ khi dùng Web Admin.

## Dùng thử trên Windows

Cài Node.js 22 kèm npm. Giải nén, mở DEMO.cmd và truy cập nguyên đường dẫn được in ra, gồm cả phần sau dấu #. Lần đầu cần Internet để cài thư viện. Có thể chạy thủ công bằng npm ci --ignore-scripts và npm run demo. Dữ liệu mẫu mất khi đóng máy chủ. Các thao tác bật, tắt và gửi trong demo chỉ mô phỏng.

1. Tại Sản phẩm, chọn hai mặt hàng và bấm Soạn thông báo. Hoặc vào Nhập tồn kho, dán khối sau từ bảng tính và bấm Chỉ soạn tin từ danh sách.

```tsv
sku
MCB-32
LED-18
```

2. Dán ảnh nhiều lần bằng Ctrl+V, kéo thả hoặc chọn tối đa 10 ảnh từ máy. Dùng ‹ và › để sắp xếp album trước khi lưu. Kiểm tra tên hàng và liên hệ. Không đưa giá hoặc dữ liệu nội bộ vào nội dung tự soạn. Chọn giờ Việt Nam trong tương lai, lưu nháp, mở Xem chi tiết, chọn người nhận và xác nhận lên lịch. Tin nhắn cá nhân chỉ tới khách đã đồng ý. Lựa chọn nhóm là riêng biệt. Khách dùng /stop để ngừng tin cá nhân.
3. Để cập nhật tồn, tải bảng Excel hiện tại, chỉnh stock rồi tải lên và xem trước. Thử dán bảng sau vào màn hình nhập.

```tsv
product_id	sku	stock
1	MCB-32	10
2	CV-25	0
```

Chỉ ghi khi bấm Xác nhận cập nhật. Sản phẩm trong danh sách được chọn sẵn để soạn tin tiếp nếu cần. Nhập kho không tự gửi tin.

## Quy ước dữ liệu

- Dùng tệp .xlsx đầu tiên, sheet đầu, tối đa 5 MB và 5.000 dòng mỗi lần. Google Sheets dùng thao tác sao chép vùng ô gồm tiêu đề, không cần công khai đường dẫn. Nếu bảng có công thức hãy dán giá trị. Giữ mã có số 0 đầu ở định dạng văn bản.
- Các cột được nhận gồm product_id, sku, name, stock, vat_name, misa_id. Dùng product_id của chính cơ sở dữ liệu hoặc sku duy nhất. Nếu có cả mã và tên, chúng phải khớp. Danh sách soạn tin không cần stock. Với sản phẩm mới dùng chức năng tạo của Admin Bot trước. Lệnh /import cũ tạo mới và có thể tạo trùng, không dùng để cập nhật tồn.
- stock là số nguyên tồn thực tế của kho mặc định trước khi trừ lượng đã giữ. Ô trống giữ nguyên, số 0 là hết hàng. Hàng chưa có dữ liệu giữ trạng thái chưa cập nhật. Sản phẩm ngoài bảng không thay đổi. Mỗi lần nhập dùng một giao dịch, có nhật ký. Kiểm tra chênh lệch trước khi xác nhận để tránh ghi đè bằng bảng xuất cũ.
- Tên vat_name phục vụ admin, không thay tên Telegram. Gán misa_id ổn định, duy nhất theo kho. Kiểm tra kỹ khi ghép lần đầu, giao diện không cho tự đổi mã đã ghép.

## Thử hỗ trợ trực tiếp

Trong Danh mục sản phẩm của demo, nhập `winsvr`, `win svr` hoặc `Windows Server` để tìm hai sản phẩm. Chọn Còn hàng để chỉ xem bản 2025. Thử `microsfot` để xem nhãn Gần đúng.

Mở Hộp thư trong demo. Chọn bộ lọc Không có kết quả, mở khách thứ hai đã nhập `winsvr 2016`, dán một ảnh hoặc nhập lời chào rồi bấm Gửi và tiếp quản. Kiểm tra bộ lọc Tôi phụ trách, sau đó bấm Trả lại cho bot. Demo chỉ mô phỏng thao tác quản trị.

## Chạy thật với MySQL 8

Đọc [hướng dẫn nâng cấp, tạo tài khoản và chuyển máy](docs/WEB-ADMIN.md) trước khi chạy. Bản nâng cấp từ 008 cần migration 009, 010, 011, 012, 013 và 014. Nếu đang ở bản 013, sao lưu MySQL và chỉ chạy database/migrations/014_client_context.sql. Sao lưu trước khi bật bản 012 vì hộp thư tự dọn tin quá 30 ngày và chỉ giữ 100 tin gần nhất mỗi cuộc. Dùng [hướng dẫn VPS](docs/VPS.md) nếu có máy chạy Linux. Lần cài mới mặc định tắt bot. Kiểm tra các chiến dịch cũ trước khi bật vì lịch còn hiệu lực và lượt xử lý dở có thể tiếp tục. Telegram có thể trả cập nhật còn chờ sau khi khởi động.

## Đường nối AMIS Kế toán

Hiện có bước tiếp nhận dữ liệu chuẩn hóa, chưa gọi API MISA. Không dùng ví dụ dưới đây làm dữ liệu thật. Xác nhận với MISA quyền đọc, trường tên xuất VAT, mã vật tư ổn định, kho, đơn vị và ý nghĩa số tồn trước khi kết nối. Bộ đọc tương lai chỉ cần chuyển phản hồi thành JSON theo mẫu này. Không gửi dữ liệu ngược về AMIS.

```json
{"warehouse":"MAIN","observedAt":"2026-12-01T02:00:00Z","items":[{"misa_id":"ITEM-01","stock":35,"vat_name":"Tên được kế toán xác nhận"}]}
```

Trong chế độ thật, chạy npm run misa -- snapshot.json để đối soát. Chạy npm run misa -- snapshot.json MA_XAC_NHAN với mã do lần trước in ra để ghi. Chỉ áp dụng khi thời điểm UTC mới hơn lần nhập trước, đúng kho và đã ghép misa_id. Từ lần nhập AMIS đầu tiên, Web Admin và lệnh điều chỉnh tồn của Admin Bot sẽ chặn sửa tay mặt hàng đó. Không có đồng bộ nền. Khi mất nguồn, bot vẫn hiển thị số tồn đã lưu gần nhất. Theo dõi thời điểm nhập trên web và ẩn sản phẩm nếu dữ liệu không còn đáng tin cậy.
