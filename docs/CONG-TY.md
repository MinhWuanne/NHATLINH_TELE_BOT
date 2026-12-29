# Triển khai Nhật Linh trên máy chủ Windows tại công ty

Dành cho một máy chạy MySQL, Web Admin và hai bot Telegram. Nhân viên chỉ cần trình duyệt. Phát hành từ nhánh main, dùng schema đến 015. Số migration và số bản phát hành là hai thông tin riêng.

## 1. Chuyển từ thử nghiệm sang công ty

1. Trên PC ở nhà, tạm dừng bot trong Web Admin, chạy DUNG-WEB-THU.cmd và kiểm tra web đã dừng. Tắt cả nguồn cũ ở công ty nếu đang chạy. Tránh hai máy cùng nhận tin của một bot. Không mang thư mục work, mật khẩu mẫu, tệp khóa hoặc bản database thử sang công ty.
2. Trên máy chủ công ty, dùng Windows PowerShell 5.1 với quyền quản trị dưới chính tài khoản Windows sẽ vận hành. Cần mật khẩu Windows của tài khoản này, không dùng mã PIN Windows Hello. Đặt thư mục ứng dụng và sao lưu ngoài thư mục chia sẻ, chỉ tài khoản vận hành, SYSTEM và quản trị máy có quyền. Dùng ổ NTFS, cài Node.js 22 và MySQL 8 hoặc MariaDB tương thích, kèm công cụ dump đúng hệ. Bật tự khởi động dịch vụ MySQL, tắt Sleep khi cắm điện.
3. Giải nén gói phát hành vào C:\NhatLinh\Office. Nếu dùng Git thì thay bước giải nén bằng lệnh sau tại thư mục trống.

```powershell
git clone --branch main --single-branch https://github.com/MinhWuanne/NHATLINH_TELE_BOT.git C:\NhatLinh\Office
```

Với cả hai cách, chạy tiếp trong cùng một cửa sổ PowerShell.

```powershell
Set-Location C:\NhatLinh\Office
npm.cmd ci --ignore-scripts
npm.cmd run network:check
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad.exe .env
```

Nếu Windows chặn tệp tải xuống, kiểm tra SHA256 của ZIP, đọc mã và dùng Unblock-File trên ZIP đã xác thực trước khi giải nén lại. Không hạ chính sách toàn máy.

## 2. Mạng nhân viên và tên miền

Ghi lại IPv4 và subnet của card mạng máy chủ từ network:check. Đặt DHCP reservation cho địa chỉ này trên router công ty. Nếu có nhiều card, chọn card nối mạng nhân viên. Đối chiếu IPv4 và subnet mask từ ipconfig trên laptop. Bản này chấp nhận đúng một subnet trực tiếp trên card. Máy cắm dây và Wi-Fi cùng subnet sẽ được vào trang đăng nhập. Wi-Fi khách phải ở VLAN/subnet khác, chặn định tuyến tới máy chủ, không dùng chung dải với nhân viên. Ứng dụng không xác định được tên Wi-Fi.

Trên [DuckDNS](https://www.duckdns.org/domains), sửa current ip của nhatlinh-admin thành **IPv4 nội bộ máy chủ công ty**. Tắt cập nhật IP tự động. Không trỏ tới IP Internet. Không chuyển tiếp cổng, không mở MySQL cho LAN. Tên miền và IP riêng có thể được truy vấn công khai. Kiểm tra trên cả máy chủ và laptop.

```powershell
Resolve-DnsName nhatlinh-admin.duckdns.org -Type A
```

Chỉ tiếp tục nếu trả về đúng IPv4 vừa chọn và không có AAAA sai. Nếu DNS chặn địa chỉ riêng, nhờ quản trị mạng tạo bản ghi nội bộ. Khi đổi IP mà vẫn dùng cùng tên trên cùng máy, không cần cấp lại chứng chỉ còn hạn. Với máy công ty mới, hướng dẫn này cấp chứng chỉ riêng để khóa của PC ở nhà không phải di chuyển.

## 3. Điền .env tại máy chủ

Giữ tệp ngoài Git. Thay các giá trị ví dụ bằng dữ liệu của công ty. Không để ô có chữ replace_with. Dùng dấu nháy cho mật khẩu có ký tự # hoặc khoảng trắng.

| Trường | Giá trị cần đặt |
|---|---|
| NODE_ENV | production |
| DB_HOST, DB_PORT, DB_NAME | 127.0.0.1, cổng MySQL thực tế, tên database chính |
| DB_USER, DB_PASSWORD | Tài khoản riêng, mật khẩu mạnh. Chỉ cấp quyền trên database dự án. Cần SELECT, INSERT, UPDATE, DELETE, CREATE, REFERENCES, ALTER và quyền dump phù hợp. Không dùng root để chạy web. |
| DB_PUBLIC_KEY_FILE, DB_CA_FILE | Có thể để trống nếu kết nối cục bộ không cần. Nếu MySQL yêu cầu khóa công khai, chỉ dùng đúng public_key.pem của máy chủ. |
| CLIENT_BOT_TOKEN | Token mới của bot khách vừa dùng để thử. Không sử dụng lại token đã lộ. |
| ADMIN_BOT_TOKEN | Token bot admin riêng. Đổi token đã từng dán vào chat bằng /revoke trong [BotFather](https://t.me/BotFather). |
| ADMIN_TELEGRAM_IDS, WEB_ADMIN_ID | ID Telegram dạng số của chủ quản trị. WEB_ADMIN_ID phải có trong danh sách đầu. Nhân viên chỉ dùng web không cần thêm vào danh sách bot admin. |
| ADMIN_PIN_SALT, ADMIN_PIN_HASH | Chạy Set-Pin.ps1 bên dưới để tạo mới sau khi lưu và đóng .env. |
| BOT_SOURCE, BOT_ONLY | office và 0. Mỗi máy chạy một tên nguồn riêng. |
| WEB_BIND, WEB_NETWORKS | IPv4 và subnet đúng từ network:check, ví dụ 192.168.20.8 và 192.168.20.0/24. Không lấy IP ở nhà. |
| WEB_HOSTNAME, WEB_PORT, WEB_ACCESS | nhatlinh-admin.duckdns.org, 4179, BOTH |
| WEB_CERT, WEB_KEY | Để trống lúc cài mới. Office-Certificate.ps1 tự ghi đường dẫn. |
| NL_BACKUP_DIR | Ví dụ C:/NhatLinh/Backups. Dùng thư mục riêng nằm ngoài mã nguồn. |
| MYSQL_DUMP, MYSQL_CLIENT | Đường dẫn tuyệt đối đến đúng mysqldump.exe, mysql.exe. Ví dụ C:/Program Files/MySQL/MySQL Server 8.0/bin/mysqldump.exe và C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql.exe. XAMPP thường dùng C:/xampp/mysql/bin/. |

```powershell
powershell.exe -NoProfile -File .\deploy\Set-Pin.ps1
```

PIN ở đây dành cho bot quản trị. Tài khoản web có mật khẩu riêng.

## 4. Kiểm tra database trước khi bật

Sao lưu độc lập database hiện tại trước khi nâng cấp, giữ một bản an toàn ngoài máy. Nếu đã có database chính, **không nhập lại schema.sql hoặc bản SQL thử ở nhà**. Nếu chuyển máy, khôi phục bản sao công ty đã xác thực vào database riêng và kiểm tra trước. Cài mới trống hoàn toàn thì tạo schema theo database/schema.sql bằng công cụ MySQL. Bản cũ phải có đủ migration 001–009 trước bước sau.

```powershell
node deploy/prepare-db.mjs
```

Xem đúng tên database, số sản phẩm và chủ quản trị. Nếu enabled=1, tạm dừng bot trên bản cũ, đợi xử lý xong, dừng web cũ, đợi 60 giây. Nếu processing khác 0, đối chiếu đợt gửi đang dở trước khi chuyển. Dừng nhập liệu và giữ máy cũ tắt. Khi đúng dữ liệu, chạy riêng lệnh sau.

```powershell
node deploy/prepare-db.mjs --apply
```

Chỉ tiếp tục khi thấy Schema 015 OK. Lệnh tạo thêm bản sao gzip trước khi nâng cấp 010–015. MySQL có thể ghi từng thay đổi cấu trúc ngay. Nếu lỗi giữa chừng, không bật bot, kiểm tra bản sao và nguyên nhân. Kiểm tra số sản phẩm và trạng thái tồn kho trong database chính, không suy ra số lượng hàng từ bản mẫu.

Nếu owners bằng 0, chạy một lần để khởi tạo chủ quản trị. Lưu riêng mật khẩu hiện ra.

```powershell
npm.cmd run web:admin -- bootstrap
```

Nếu đã có chủ quản trị, giữ nguyên tài khoản cũ. Chỉ dùng pair khi cần ghép trình duyệt mới. Nếu quên mật khẩu chủ quản trị, reset sẽ thu hồi phiên và đặt lại mật khẩu, cần xác nhận đúng ID trước khi chạy.

## 5. HTTPS miễn phí và kiểm tra kết nối

Chạy bằng cùng tài khoản Windows dùng ở bước 1. Cài Posh-ACME từ PowerShell Gallery. Nếu máy yêu cầu NuGet hoặc xác nhận nguồn, kiểm tra đúng PSGallery.

```powershell
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Install-Module Posh-ACME -RequiredVersion 4.37.1 -Scope CurrentUser -Repository PSGallery
powershell.exe -NoProfile -File .\deploy\Office-Certificate.ps1 -CheckOnly
powershell.exe -NoProfile -File .\deploy\Office-Certificate.ps1
```

Đọc [điều khoản Let's Encrypt](https://letsencrypt.org/repository/). Nếu quản lý tên miền, không có TXT cần giữ và đồng ý, nhập YES rồi dán riêng token DuckDNS đủ 36 ký tự gồm 4 dấu gạch ngang. Chờ DNS-01, không chạy lặp nhiều cửa sổ. Tệp khóa và cấu hình gia hạn nằm trong %LOCALAPPDATA%\NhatLinh\ACME. Chỉ Web Admin dùng các đường dẫn trong .env.

```powershell
node deploy/check-office.mjs --offline
```

Kiểm tra hai tên bot hiển thị đúng vai trò. Lệnh chỉ đọc getMe và getWebhookInfo, không lấy tin nhắn. Nếu còn webhook, dừng và kiểm tra nơi đang dùng bot. Nếu báo sai cặp bot, kiểm tra ID hai bot và dữ liệu nguồn, không tự xóa thông tin điều phối. Dùng token mới của cùng bot vẫn giữ nguyên ID.

## 6. Khởi động cùng Windows

Cần card mạng ở chế độ Private hoặc DomainAuthenticated trên mạng công ty đã tin cậy. Không mở cổng ở mạng Public. Kiểm tra Windows Firewall không có quy tắc cho phép rộng khác. Lệnh đầu chỉ xem trước. Bước cài thật yêu cầu nhập mật khẩu đăng nhập Windows tại máy, dùng để đăng ký hai tác vụ chạy ngay cả khi chưa đăng nhập. Dùng tài khoản Windows cố định và hạn chế người có quyền sửa thư mục chương trình.

```powershell
powershell.exe -NoProfile -File .\deploy\Install-Office.ps1 -AutoStart -OfficeFirewall -AutoRenew -WhatIf
powershell.exe -NoProfile -File .\deploy\Install-Office.ps1 -AutoStart -OfficeFirewall -AutoRenew
```

Sau khi cài thành công mới chạy tiếp. Không chạy song song npm start hoặc npm run web.

```powershell
Start-ScheduledTask -TaskName NhatLinh-Web
Start-Sleep -Seconds 20
node deploy/check-office.mjs --live
Get-ScheduledTask -TaskName 'NhatLinh-*' | Select-Object TaskName,State
```

Mở [Web Admin](https://nhatlinh-admin.duckdns.org:4179/) trên máy chủ. Nếu cần mã ghép mới, chạy lệnh sau trên máy chủ, giữ mật khẩu hiện có. Mã chỉ dùng một lần trong 15 phút.

```powershell
npm.cmd run web:admin -- pair
```

Trong Hệ thống, chọn nguồn office nếu trước đó là personal. Kiểm tra mục Thông báo, tạm dừng hoặc hủy những lịch cũ không muốn phát. Sau đó mới chọn Khởi chạy bot. Bản chính thức chạy bot khách, bot quản trị và lịch gửi, không giới hạn một khách, không tự dừng sau 4 giờ. Windows tự chạy web khi khởi động. Bot chỉ tự chạy nếu lần trước đang bật và nguồn office đang được chọn. Không có máy chủ dự phòng tự động khi mất điện.

## 7. Năm người và kiểm tra bàn giao

- Dùng một Super Admin và mời riêng bốn thành viên trong Hệ thống. Chọn Quản lý cho người cần Hộp thư, duyệt khách hoặc điều khiển bot. Nhân viên có quyền danh mục và soạn nháp, không có Hộp thư. Quyền Quản lý cũng bao gồm thao tác thông báo. Không chia sẻ tài khoản chủ.
- Nhân viên mở liên kết mời trong trình duyệt của mình, đặt thông tin đăng nhập rồi đọc mã xác minh 8 chữ số cho chủ quản trị qua kênh riêng. Chủ đối chiếu rồi duyệt máy. Mỗi máy chỉ dùng trình duyệt, không cài chứng chỉ hay chạy CMD.
- So sánh trên cùng điện thoại. Wi-Fi nhân viên mở được màn hình đăng nhập không có cảnh báo. Tắt Wi-Fi và VPN, dùng 5G sẽ không mở được. Wi-Fi khách cũng phải bị chặn. Thử 5G một mình chưa chứng minh Wi-Fi khách đã được tách. Nếu điện thoại cảnh báo chứng chỉ, không bỏ qua cảnh báo.
- Dùng tài khoản thử nhắn /start, duyệt trong Hộp thư và thử winsvr, /support, ảnh, /endchat. Nếu chưa muốn gửi thật, không kích hoạt chiến dịch. Kiểm tra sản phẩm chưa cập nhật tồn kho không bị hiểu là hết hàng.
- Khởi động lại máy chủ có kế hoạch và thử lại check-office.mjs --live, đăng nhập từ laptop, kiểm tra Telegram và lần sao lưu cuối trong Hệ thống. Nếu máy tắt hoặc Sleep, người dùng sẽ không truy cập được.

## Bảo trì và khôi phục

- Lịch sao lưu lúc 02:00 giờ Việt Nam, chạy bù khi web mở và giữ 14 bản gần nhất gồm cả thủ công. Tệp .sql.gz chưa mã hóa. Giữ bản độc lập ngoài máy, kiểm tra phục hồi vào database khác theo [quy trình khôi phục](VAN-HANH-LAN.md). Không đưa .env, token, bản sao hoặc khóa lên GitHub.
- Tác vụ NhatLinh-Certificate kiểm tra lúc 09:17 giờ Windows mỗi ngày và chạy bù. [Submit-Renewal](https://poshac.me/docs/v4/Functions/Submit-Renewal/) chỉ cấp lại khi đến hạn. Web nạp thay đổi trong khoảng một phút, giữ cặp chứng chỉ hiện tại nếu đọc lỗi. Đối chiếu ngày hết hạn trên trình duyệt và kết quả tác vụ hằng tuần.
- Nếu có lỗi, kiểm tra office.log, Get-ScheduledTaskInfo -TaskName NhatLinh-Certificate và chạy lại kiểm tra --live. Giá trị 0 của LastTaskResult cho biết tác vụ gia hạn hoàn tất. Nếu thay mật khẩu Windows hoặc di chuyển thư mục, dừng tác vụ rồi cài lại với -Replace sau khi kiểm tra đúng hai tác vụ và quy tắc NhatLinh-Office. Không thay tác vụ đang chạy.
- Khi quay lui, tạm dừng bot qua web, đợi hoàn tất, Stop-ScheduledTask -TaskName NhatLinh-Web, kiểm tra cổng đã đóng rồi Disable-ScheduledTask -TaskName NhatLinh-Web. Nếu bỏ máy này, vô hiệu hoá cả NhatLinh-Certificate và Disable-NetFirewallRule -Name NhatLinh-Office. Không chạy hai máy dùng cùng token. Bảo toàn dữ liệu phát sinh và lịch đã gửi trước khi phục hồi.
