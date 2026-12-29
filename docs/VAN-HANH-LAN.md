# Vận hành Web Admin nội bộ trên Windows

## Xem trước trên máy hiện tại

Dùng Node.js 22, Git, MySQL 8 hoặc MariaDB tương thích và thư mục riêng cho máy chủ. Chạy từ thư mục dự án. Trong PowerShell:

```powershell
npm.cmd ci
$env:WEB_PORT='4188'
npm.cmd run demo
```

Mở URL có khóa in trong cửa sổ, vào Hệ thống. Demo chỉ dùng loopback, dữ liệu mẫu và chỉ số máy thật. Các thao tác quản trị thật bị khóa. Nhấn Ctrl+C và chạy `Remove-Item Env:WEB_PORT` trong cửa sổ này trước khi chạy bản thật. Không chạy đồng thời hai bản thật dùng cùng token. Máy đã có bản cũ và đủ thư viện có thể bỏ qua npm ci.

## NL-01 · Giới hạn Wi-Fi công ty

Mặc định giữ WEB_BIND=127.0.0.1, WEB_NETWORKS=127.0.0.1/32, WEB_ACCESS=BOTH. Chỉ máy này vào được. Chế độ chỉ IP hoặc chỉ thiết bị đã bị chặn. Telegram vẫn cần Internet đi ra. Không tạo tunnel, proxy, chuyển tiếp cổng hay mở MySQL ra LAN.

Super Admin xem ngay địa chỉ IP và dải mạng từng card mạng trong Hệ thống → Mạng trên máy chủ. Có thể dùng `npm.cmd run network:check` nếu Windows không cho chạy tập lệnh PowerShell. Để so sánh, dùng một máy khác, lần lượt vào hai Wi-Fi và xem IPv4 cùng Subnet Mask bằng `ipconfig`. Không đổi Wi-Fi máy chủ đang chạy bot.

Chạy `powershell.exe -File .\deploy\Check-Network.ps1` trên máy thử lần lượt trong AAA và BBB. So sánh cột Subnet. Script chỉ đọc cấu hình. Nếu cần kiểm tra sau khi bật LAN, thêm `-Server 192.168.1.10 -Port 4179` với địa chỉ và cổng thật. Mục tiêu là TcpTestSucceeded=True từ AAA và False từ BBB. Không cần cài mã nguồn trên máy nhân viên, có thể thử ngay bằng trình duyệt.

1. Kết nối máy chủ và một máy thử vào Wi-Fi AAA. Dùng ipconfig ghi IPv4 và subnet mask. Chuyển máy thử sang BBB và kiểm tra lại. Khác tên Wi-Fi chưa đủ. Nếu cùng subnet, yêu cầu quản trị mạng tách VLAN hoặc bật Guest Wi-Fi chặn truy cập vào LAN. Chặn cả lưu lượng từ BBB tới máy chủ trên router, không NAT BBB thành IP thuộc AAA. Cho phép máy nhân viên trên AAA liên lạc với máy chủ. Đảm bảo máy chủ không tự nối Wi-Fi khác trùng IP.
2. Đặt IP cố định qua DHCP reservation cho máy chủ. Tốt nhất cắm dây vào VLAN của AAA. Tạo mã ghép cho chính Super Admin ngay trước khi đổi địa chỉ vì cookie localhost không theo sang IP mới. Có thể cấp lại từ máy chủ bằng `npm.cmd run web:admin -- pair ID_TELEGRAM`.
3. Nếu dùng tên miền, đặt WEB_HOSTNAME trong .env (ví dụ `admin.example.com`, không kèm giao thức hay cổng). DNS trên máy đồng nghiệp phải trả về đúng WEB_BIND. Dùng chứng chỉ PEM có DNS SAN tương ứng, kèm chuỗi trung gian và khóa riêng trên máy chủ. Có thể xác minh tên miền qua DNS-01 mà không mở cổng Internet. Sau khi khởi động lại, dùng `https://admin.example.com:4179` nếu WEB_PORT=4179. Ghép lại trình duyệt khi đổi địa chỉ. Giới hạn mạng và duyệt thiết bị vẫn áp dụng.

Nếu dùng IP, để trống WEB_HOSTNAME. Nhờ IT cấp chứng chỉ TLS dạng PEM có IP SAN đúng IPv4 máy chủ, khóa riêng PEM giữ trên máy chủ. Trình duyệt cần tin cậy CA nội bộ. Không bỏ qua lỗi chứng chỉ hoặc gửi khóa riêng cho nhân viên. Chỉ khi đã xác nhận AAA độc lập mới thay các dòng sau trong .env. Đây là ví dụ cho subnet /24 (255.255.255.0), không dùng nguyên nếu mạng thực tế khác.

```dotenv
WEB_BIND=192.168.1.10
WEB_NETWORKS=192.168.1.0/24
WEB_PORT=4179
WEB_ACCESS=BOTH
WEB_CERT=C:/NL-private/server.crt
WEB_KEY=C:/NL-private/server.key
```

4. Kiểm tra trước bằng `powershell.exe -File .\deploy\Install-Office.ps1`. Trên máy chủ, sau khi IT xác nhận mạng, mở PowerShell quản trị và chạy `powershell.exe -File .\deploy\Install-Office.ps1 -OfficeFirewall`. Chỉ thêm quy tắc cho node.exe, IP, card mạng và cổng đã chọn trên hồ sơ Private/Domain. Kiểm tra các quy tắc cho phép rộng đã có. Không mở cổng 3306. Nếu dùng MySQL cùng máy, cấu hình bind-address=127.0.0.1 khi không còn ứng dụng cần truy cập từ xa.
5. Khởi động lại Web Admin. Với ví dụ trên vào https://192.168.1.10:4179 trên cả máy chủ và máy AAA. Trên BBB và 4G thử cùng URL, phải không mở được cả màn đăng nhập. Kiểm tra lại với trình duyệt đã ghép. Nếu BBB vào được, ngừng Web Admin, quay về loopback và kiểm tra router. Gỡ quy tắc do script tạo bằng `Remove-NetFirewallRule -Name NhatLinh-Office` nếu cần. Kiểm tra lại khi đổi router.

## NL-02 · Cấp tài khoản

Super Admin vào Hệ thống → Tài khoản Web Admin. Điền ID Telegram dạng số, chọn Nhân viên hoặc Quản lý và bấm Mời thành viên. Sao chép đường dẫn gửi riêng, không gửi vào nhóm. Lời mời mới thay lời mời cũ của ID đó. Người nhận mở trên trình duyệt riêng chưa đăng nhập, đặt mật khẩu ít nhất 12 ký tự và đặt tên máy. Lời mời dùng một lần trong 24 giờ.

Người nhận đọc mã 8 ký tự cho Super Admin qua kênh khác. Trong 15 phút, Super Admin bấm Làm mới, kiểm tra ID, vai trò, IP và tên máy, bấm Duyệt máy rồi nhập mã. Người nhận đăng nhập trên đúng trình duyệt đã gửi yêu cầu. Dùng Hủy lời mời nếu sai thông tin. Cách Tạo trực tiếp và Cấp mã ghép vẫn dùng cho máy mới. Super Admin có thể thu hồi từng máy hoặc khóa tài khoản. Không dùng chung hồ sơ trình duyệt giữa các nhân viên.

## NL-03 · Chạy liên tục

Thiết lập MySQL thành dịch vụ tự chạy cùng Windows riêng. Nếu dùng XAMPP, kiểm tra MySQL đã chạy dưới dạng Windows Service khi chưa đăng nhập. Chống Sleep khi cắm điện, dùng UPS nếu có. Kiểm tra chạy thủ công trước.

Chạy `powershell.exe -File .\deploy\Install-Office.ps1 -AutoStart` dưới tài khoản vận hành có quyền đăng ký Scheduled Task. Tác vụ NhatLinh-Web chạy với quyền hạn chế, kiểu S4U, tại lần khởi động máy tiếp theo. Chọn ổ cục bộ cho ứng dụng, cấu hình và bản sao. Không dùng ổ mạng yêu cầu đăng nhập. Không chạy song song npm run web. Sau khi đã dừng bản thủ công, dùng `Start-ScheduledTask -TaskName NhatLinh-Web`. Kiểm tra bằng `Get-ScheduledTaskInfo -TaskName NhatLinh-Web`. Trình giám sát thử lại khi web thoát sau 30 giây. Xem office.log và office-old.log cho mốc khởi động và thoát. Nếu máy liên tục khởi động lại Web Admin, kiểm tra MySQL và cấu hình bằng cách chạy thủ công sau khi dừng task.

Khi bảo trì, tạm dừng bot trên Web Admin, chờ trạng thái đã dừng và không có bản sao đang ghi. Chạy `Stop-ScheduledTask -TaskName NhatLinh-Web` rồi kiểm tra cổng đã đóng. Gỡ task bằng `Unregister-ScheduledTask -TaskName NhatLinh-Web`. Không đặt hai máy khác nhau cùng chạy bot từ hai bản sao database.

## NL-04 · Sao lưu và khôi phục

**Cách nhanh cho XAMPP trên Windows**. Khi chưa đặt NL_BACKUP_DIR, đăng nhập Super Admin, vào Hệ thống → Sao lưu dữ liệu, kiểm tra đường dẫn và chọn Bật sao lưu tự động. Web Admin tự tìm mysqldump.exe và mysql.exe trong C:/xampp/mysql/bin nếu chưa chỉ định. Bản đầu phải tạo thành công mới ghi lịch chạy hằng ngày. Tắt lịch không xóa bản sao cũ. Dữ liệu và lịch nằm trong thư mục NhatLinh-Backups của tài khoản hệ điều hành chạy Web Admin, chia theo tên cơ sở dữ liệu. Khi đổi tài khoản chạy tác vụ Windows, kiểm tra lại lịch và quyền thư mục. Nếu cần lưu sang ổ D hoặc nơi riêng thì cấu hình như dưới, khi đó lịch do .env quản lý.

Bản sao lưu trên cùng ổ đĩa không bảo vệ khỏi hỏng ổ. Dùng thư mục riêng và sao chép định kỳ sang ổ độc lập có bảo vệ.

Đặt thư mục riêng ngoài mã nguồn, ưu tiên ổ khác được mã hóa và giới hạn quyền cho tài khoản dịch vụ. Ví dụ dưới dùng bộ công cụ XAMPP, đổi sang đường dẫn thực tế và công cụ tương thích phiên bản server.

```dotenv
NL_BACKUP_DIR=D:/NhatLinh-Backups
MYSQL_DUMP=C:/xampp/mysql/bin/mysqldump.exe
MYSQL_CLIENT=C:/xampp/mysql/bin/mysql.exe
```

Khởi động lại rồi xem Hệ thống. Tự sao lưu lúc 02:00 giờ Việt Nam, chạy bù khi mở web nếu thiếu, giữ 14 bản gần nhất kể cả thủ công. Backup chỉ hỗ trợ MySQL cục bộ, tài khoản đủ quyền dump. Bản SQL nén gzip chứa dữ liệu khách và mã xác thực, không mã hóa bởi ứng dụng. Sao chép định kỳ sang nơi an toàn ngoài máy. Không sao lưu .env, chứng chỉ, tài khoản máy chủ MySQL hay mã nguồn. Không đổi cấu trúc bảng khi đang sao lưu.

Chỉ dùng bản sao tin cậy được tạo từ phiên bản này. Khôi phục bằng tài khoản có quyền tạo schema, không ghi đè database đang dùng. Ví dụ:

```powershell
npm.cmd run restore:new -- "D:\NhatLinh-Backups\nhatlinh_tele_bot\TEN_BAN_SAO.sql.gz" nl_restore_test01
```

Nếu lỗi, không chọn schema dở dang. Dùng tên mới để thử lại. Kiểm tra số sản phẩm, ảnh, tồn kho, tài khoản, quyền truy cập và lịch gửi. Chỉ sau khi kiểm tra xong mới đổi DB_NAME và cấp quyền trên schema mới. Phiên đăng nhập, máy đã ghép và lời mời bị xóa trong bản khôi phục. Bot bị tắt, chiến dịch đang chạy tạm dừng, đợt đang xử lý bị hủy để tránh gửi lặp. Cấp mã ghép mới cho Super Admin. Đối chiếu các yêu cầu /stop và lịch đã gửi sau thời điểm sao lưu trước khi bật bot.

## NL-05 · Chuyển máy

Chạy `powershell.exe -File .\deploy\Package.ps1` tại bản Git đã commit. Đối chiếu SHA256 bằng Get-FileHash sau khi chép ZIP sang máy chủ mới. Gói là mã nguồn máy chủ, không gửi cho đồng nghiệp. Gói không chứa .env thật, database, chứng chỉ hay node_modules. Cài Node.js 22, MySQL và các công cụ client. Giải nén, chạy npm.cmd ci. Chuyển .env và bản sao riêng bằng phương thức bảo mật, kiểm tra thông tin máy mới. Dùng loopback trước. Tạm dừng hai bot và ngừng nhập liệu trên máy cũ trước bản sao cuối. Dừng task cũ. Khôi phục theo NL-04 rồi kiểm tra. Không bật máy cũ đồng thời. Nếu quay lại máy cũ, đối chiếu dữ liệu phát sinh trước khi chuyển lại.

## NL-06 · Theo dõi

Quản lý và Super Admin xem CPU, RAM toàn máy, ổ chứa ứng dụng, thời gian chạy, phản hồi MySQL và lần nhận kết quả polling của từng bot trên máy hiện tại. Cập nhật mỗi 10 giây khi tab đang mở. Phần Nguồn chạy cho biết máy nào thực sự giữ quyền. Super Admin có thể khởi động lại hai bot đang chạy tại máy này, sao lưu, kiểm tra phiên bản GitHub và xem nhật ký. Kiểm tra phiên bản chỉ so sánh commit nhánh hiện tại với origin khi máy có Git và quyền đọc, không tự cập nhật. Bản ZIP hiển thị mã bản phát hành. Chưa có cảnh báo độc lập khi cả máy chủ mất điện.

## DuckDNS và HTTPS cho máy chủ Windows

1. Đăng nhập https://www.duckdns.org/ và tạo tên riêng. Đặt current IP bằng IPv4 nội bộ cố định của máy chủ. Không bật trình cập nhật IP công cộng. Tên và IP trong DNS có thể tra cứu công khai. Không chuyển tiếp cổng.
2. Chạy `Resolve-DnsName ten-da-chon.duckdns.org -Type A` trên cả hai máy. Dừng nếu không trả về đúng IPv4 nội bộ. Khi router chặn kết quả IP riêng, nhờ IT đặt bản ghi trong DNS nội bộ. Xác nhận Wi-Fi khách bị cách ly trước khi mở LAN.
3. Trong PowerShell trên máy chủ, dùng tài khoản chạy Web Admin. Đọc điều khoản Let's Encrypt trước khi chạy lệnh có -AcceptTOS. Chỉ nhập token tại lời nhắc ẩn.

```powershell
Install-Module Posh-ACME -Scope CurrentUser -RequiredVersion (Find-Module Posh-ACME -MaximumVersion 4.99.99).Version
Import-Module Posh-ACME -MaximumVersion 4.99.99
Set-PAServer LE_PROD
$sub = Read-Host 'DuckDNS name without .duckdns.org'
$pa = @{ DuckDomain = $sub
         DuckToken = Read-Host 'DuckDNS token' -AsSecureString }
$cert = New-PACertificate "$sub.duckdns.org" -Plugin DuckDNS -PluginArgs $pa -UseSerialValidation -AcceptTOS
$cert | Select-Object FullChainFile, KeyFile, NotAfter
```

4. WEB_HOSTNAME là tên đầy đủ có .duckdns.org. WEB_CERT dùng FullChainFile, WEB_KEY dùng KeyFile. Giữ tệp khóa và thông tin Posh-ACME riêng cho tài khoản máy chủ. Không đưa lên Git. Thực hiện kiểm tra và cấu hình LAN ở phần trên.
5. Đặt lịch chạy `Submit-Renewal` hằng ngày bằng cùng tài khoản và phiên bản module. Kiểm tra kết quả, khởi động lại Web Admin sau khi gia hạn thành công để nạp chứng chỉ mới. Việc cài module chưa tạo lịch gia hạn.

Tham khảo https://poshac.me/docs/v4/Plugins/DuckDNS/ và https://letsencrypt.org/docs/challenge-types/
