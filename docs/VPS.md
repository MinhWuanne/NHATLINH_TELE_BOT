# Triển khai Nhật Linh trên VPS Ubuntu 24.04 LTS

Dùng một VPS riêng, tài khoản SSH có sudo, MySQL cục bộ và tài khoản web riêng cho từng người. Chỉ cần cho phép SSH từ địa chỉ quản trị. Không mở các cổng 3306 và 4178 ra Internet. Bot dùng long polling, cần truy cập ra Telegram qua HTTPS.

## 1. Cài phần mềm và lấy mã

Đăng nhập từ PowerShell bằng `ssh user@IP_VPS`, rồi chạy trên VPS mới.

```bash
sudo apt update
sudo apt install -y git curl ca-certificates mysql-server
sudo systemctl enable --now mysql
curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nhatlinh-node22.sh
less /tmp/nhatlinh-node22.sh
sudo bash /tmp/nhatlinh-node22.sh
sudo apt install -y nodejs
/usr/bin/node -v
npm -v
sudo useradd --system --user-group --home-dir /opt/nhatlinh --shell /usr/sbin/nologin nhatlinh
sudo install -d -o "$USER" -g nhatlinh -m 0750 /opt/nhatlinh
git clone --branch main https://github.com/MinhWuanne/NHATLINH_TELE_BOT.git /opt/nhatlinh
cd /opt/nhatlinh
npm ci --ignore-scripts
npm run check
```

Kiểm tra mã cài NodeSource trước khi chạy bằng sudo. Bấm q để thoát less. Chỉ tiếp tục khi Node là v22 và các test thành công. Không chạy lại useradd hoặc clone nếu tài khoản và thư mục dự án đã có.

## 2. Chuẩn bị MySQL

**Chọn một cách.** Với cơ sở dữ liệu hoàn toàn mới, chạy từ /opt/nhatlinh

```bash
sudo mysql < database/schema.sql
```

Nếu đang dùng dữ liệu cũ, sao lưu và phục hồi bản sao trên VPS trước. Không khởi tạo DB mới đè lên dữ liệu cũ. Ví dụ bên dưới dành cho DB tên nhatlinh_tele_bot đã có migration 006. Nếu tên khác, đổi tên tương ứng trong toàn bộ lệnh và .env. Nếu chưa có 006, áp dụng database/migrations/006_telegram_campaign_foundation.sql trước 007.

```bash
umask 077
sudo mysqldump --single-transaction nhatlinh_tele_bot > "$HOME/nhatlinh-$(date +%Y%m%d-%H%M%S).sql" &&
sudo mysql nhatlinh_tele_bot < database/migrations/007_catalog_bridge.sql &&
sudo mysql nhatlinh_tele_bot < database/migrations/008_bot_control.sql &&
sudo mysql nhatlinh_tele_bot < database/migrations/009_web_access_and_sources.sql &&
sudo mysql nhatlinh_tele_bot < database/migrations/010_support.sql &&
sudo mysql nhatlinh_tele_bot < database/migrations/011_campaign_photos.sql &&
sudo mysql nhatlinh_tele_bot < database/migrations/012_live_support.sql &&
sudo mysql nhatlinh_tele_bot < database/migrations/013_support_photos.sql &&
sudo mysql nhatlinh_tele_bot < database/migrations/014_client_context.sql
```

Tạo tài khoản dành riêng cho ứng dụng nếu chưa có. Mở `sudo mysql` và chạy các lệnh sau. Lưu mật khẩu được sinh ra ở dòng CREATE USER để điền vào .env.

```sql
CREATE USER 'tech_device_app'@'127.0.0.1' IDENTIFIED BY RANDOM PASSWORD;
GRANT SELECT, INSERT, UPDATE, DELETE ON nhatlinh_tele_bot.* TO 'tech_device_app'@'127.0.0.1';
SELECT enabled FROM nhatlinh_tele_bot.bot_control WHERE id=1;
EXIT;
```

## 3. Cấu hình riêng

```bash
cd /opt/nhatlinh
node scripts/generate-admin-pin.js
sudo install -o root -g nhatlinh -m 0640 .env.example .env
sudoedit /opt/nhatlinh/.env
```

Chỉ chạy lệnh install trên khi chưa có .env. Điền NODE_ENV=production, hai token riêng CLIENT_BOT_TOKEN và ADMIN_BOT_TOKEN từ BotFather, ADMIN_TELEGRAM_IDS, WEB_ADMIN_ID thuộc danh sách đó, ADMIN_PIN_SALT và ADMIN_PIN_HASH vừa tạo. Đặt DB_HOST=127.0.0.1, DB_NAME=nhatlinh_tele_bot, DB_USER=tech_device_app và DB_PASSWORD theo mật khẩu MySQL, bọc giá trị trong dấu nháy nếu có ký tự #. Kiểm tra DEFAULT_WAREHOUSE_CODE. Không đưa .env, token hoặc liên kết quản trị vào Git.

Cấu hình DB_PUBLIC_KEY_FILE theo [hướng dẫn MySQL 8](WEB-ADMIN.md#kết-nối-mysql) khi dùng mật khẩu trên localhost. Trước khi khởi động, chạy `sudo -u nhatlinh /usr/bin/node scripts/web-admin.js bootstrap` một lần để tạo tài khoản đầu tiên. Xem [hướng dẫn ghép trình duyệt, vai trò và BOT_SOURCE](WEB-ADMIN.md). Nếu dùng cùng DB với máy cá nhân, đặt BOT_SOURCE=cloud trên VPS.

## 4. Khởi chạy dịch vụ

Dừng tiến trình bot cũ trên máy khác trước khi chuyển sang VPS. Mỗi cặp token chỉ chạy một bản. Không chạy npm start song song. Nếu DB chuyển từ máy cũ có enabled=1, bot sẽ khởi chạy ngay khi dịch vụ bật.

```bash
cd /opt/nhatlinh
sudo install -m 0644 deploy/nhatlinh.service /etc/systemd/system/nhatlinh.service
sudo systemctl daemon-reload
sudo systemctl enable --now nhatlinh
sudo systemctl status nhatlinh --no-pager
```

Khi cần, kiểm tra nhật ký bằng `sudo journalctl -u nhatlinh -n 50 --no-pager`. Tránh chia sẻ nhật ký chứa thông tin nhạy cảm.

## 5. Mở Web Admin và kiểm tra

Trên máy cá nhân, mở một cửa sổ PowerShell mới, thay user và IP_VPS bằng thông tin VPS. Dừng bản demo cục bộ nếu cổng 4178 đang bận.

```powershell
ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:4178:127.0.0.1:4178 user@IP_VPS
```

Giữ cửa sổ này mở khi quản trị. Mở http://127.0.0.1:4178 và đăng nhập bằng tài khoản đã tạo, ghép trình duyệt lần đầu. Rà soát kho, liên hệ và lịch gửi cũ, rồi bấm **Khởi chạy bot**. Thử /start trên cả hai bot và tra cứu một mã đã biết. DB mới chưa có sản phẩm, hãy dùng Admin Bot tạo danh mục và sản phẩm trước khi nhập tồn trên web. Xem [hướng dẫn dữ liệu](../HUONG-DAN.md).

Đóng đường hầm SSH chỉ ngắt quyền truy cập web từ máy cá nhân. Dịch vụ vẫn chạy trên VPS. systemd khởi động lại dịch vụ khi máy khởi động. Bot giữ trạng thái bật hoặc tạm dừng trong MySQL.

## 6. Bảo trì

- Kiểm tra bằng `sudo systemctl is-enabled nhatlinh` và `sudo systemctl is-active nhatlinh`. Kết quả mong đợi là enabled và active. Xác nhận thêm trạng thái bot trên web.
- Sau khi sửa .env, chạy `sudo systemctl restart nhatlinh`. Dừng toàn bộ dịch vụ bằng `sudo systemctl stop nhatlinh` khi cần bảo trì.
- Sao lưu MySQL định kỳ ra nơi riêng, kiểm tra phục hồi. Trước mỗi lần cập nhật, sao lưu và xem migration mới. Không mở cổng quản trị công khai cho nhiều người dùng.

Tham khảo [Ubuntu MySQL](https://ubuntu.com/server/docs/databases-mysql/), [NodeSource](https://github.com/nodesource/distributions/blob/master/scripts/deb/setup_22.x) và [SSH local forwarding](https://man.openbsd.org/ssh.1#L).
