# Hướng dẫn lọc sản phẩm trong Admin Bot

Trong Admin Bot, mở **Sản phẩm → Tìm / danh sách sản phẩm**.

Nhập một trong các dạng sau:

- Chỉ tìm từ khóa: `vợt`
- Lọc theo danh mục: `vợt | 12`
- Lọc theo thương hiệu: `vợt | - | 4`
- Lọc theo trạng thái: `vợt | - | - | hidden`
- Kết hợp: `vợt | 12 | 4 | active`

Cấu trúc đầy đủ:

```text
từ khóa | category_id hoặc - | brand_id hoặc - | all/active/hidden
```

- `-`: không áp dụng bộ lọc tương ứng.
- `all`: gồm cả sản phẩm đang hiển thị và đang ẩn.
- `active`: chỉ sản phẩm đang hiển thị.
- `hidden`: chỉ sản phẩm đang ẩn.

Ngay sau khi mở tìm kiếm, bot hiển thị danh sách ID danh mục và thương hiệu đang hoạt động để chọn chính xác. Kết quả được phân trang; bộ lọc được giữ nguyên khi chuyển trang.
