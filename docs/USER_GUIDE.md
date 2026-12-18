# Hướng dẫn NhatLinh Telegram

## Member Bot
- /start mở menu.
- Chọn Danh mục sản phẩm để duyệt nhóm hàng và danh mục con.
- Menu Member hiển thị 2 nút mỗi hàng; nhóm hàng hiển thị 2 nút mỗi hàng, danh mục con 3 nút mỗi hàng. Nút Trang chủ luôn nằm riêng ở cuối.
- Danh sách sản phẩm hiển thị một sản phẩm mỗi hàng, kèm tổng số sản phẩm và số trang; có nút chuyển trang.
- Tìm kiếm chuẩn hóa dấu tiếng Việt và chữ hoa/thường, ưu tiên khớp chính xác rồi xếp hạng gần đúng theo từng từ khóa, mã hàng, model, mã định danh và thông số. Tìm trong danh mục chỉ trả kết quả thuộc nhánh danh mục đã chọn.
- Nếu không có kết quả đủ phù hợp, bot thông báo không tìm thấy và hiển thị nút quay lại.
- Tìm kiếm theo tên, mã hàng, model hoặc thông số.
- Mở chi tiết sản phẩm để xem thông số kỹ thuật (nếu Admin bật).
- Bấm Xin giá sản phẩm này để xem thông tin người liên hệ.
- Bấm ⭐ THEO DÕI SẢN PHẨM trong trang chi tiết. Mở ⭐ SẢN PHẨM ĐANG THEO DÕI ở menu chính để xem danh sách; mỗi sản phẩm có nút ❌ BỎ THEO DÕI.

## Admin Bot
- Gõ /start để mở bảng điều khiển quản trị bằng nút bấm.
- Bảng điều khiển chia thành 6 nhóm: Sản phẩm, Danh mục, Tồn kho, Nhập Excel, Thông tin liên hệ và Lịch sử thao tác.
- Trong các màn hình chức năng có nút quay lại bảng điều khiển; nút Làm mới đưa về trang chính.
- Danh mục: xem cây danh mục; thêm danh mục gốc/con bằng cách chọn loại, chọn danh mục cha (nếu là danh mục con) rồi nhập tên; đổi tên bằng cách chọn danh mục rồi nhập tên mới; ẩn/khôi phục bằng cách chọn danh mục và xác nhận. Các quy tắc an toàn hiện có của database/service vẫn được áp dụng.
- Thông tin liên hệ: xem thông tin hiện tại bằng nút tương ứng.
- Lịch sử thao tác: xem 15 thao tác gần nhất bằng nút tương ứng.
- Các luồng CRUD danh mục đã chuyển sang nút bấm và nhập liệu theo từng bước. Các luồng sản phẩm, tồn kho, nhập Excel và cập nhật liên hệ hiện vẫn có nút hướng dẫn cú pháp; sẽ được chuyển đổi tiếp ở các giai đoạn sau.
- Các lệnh quản trị hiện tại vẫn được giữ để dự phòng:
  - /cats, /catadd <tên> hoặc /catadd <tên>|<parent_id>, /catedit <id> <tên mới>, /catdelete <id>, /catrestore <id>.
  - /products <từ khóa>, /productadd <category_id>|<tên>|<SKU>|<model>|<thương hiệu>.
  - /productedit <id> <name|sku|model|description|category|brand> <giá trị>, /productdelete <id>, /productrestore <id>.
  - /specset <id>|<tên thông số>|<giá trị>|<đơn vị>, /spechide <id>, /specshow <id>.
  - /contactset <tên>|<điện thoại>|<email>|<ghi chú>, /contact.
  - /inventory, /stockfind, /stock, /stockinit, /stockin, /stockout, /stockadjust, /stockhistory.
  - /audit [số dòng].
- Nhập Excel: gửi file .xlsx có caption /import. Sheet đầu tiên cần các cột category_id, name, sku, model, brand, short_description, stock. Ô stock trống không cập nhật tồn kho; 0 là tồn kho đã xác nhận.

## Quy tắc
- SKU có thể trùng; dùng product_id để sửa sản phẩm.
- Danh mục được ẩn thay vì xóa vật lý; danh mục có sản phẩm hoặc danh mục con (kể cả đã ẩn) không thể ẩn để tránh làm mất đường dẫn dữ liệu.
- Xóa sản phẩm là ẩn để giữ lịch sử.
- Không nhập giá bán, giỏ hàng, đơn hàng hoặc thanh toán.
