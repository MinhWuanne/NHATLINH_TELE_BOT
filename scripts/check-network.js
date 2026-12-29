import {networkInterfaces} from 'node:os';
import {officeAddresses} from '../web/office.js';

const rows=officeAddresses(networkInterfaces());
if(rows.length)console.table(rows);
else console.log('Không tìm thấy mạng IPv4 riêng đang hoạt động.');
console.log('Chỉ đọc cấu hình. Hãy so sánh subnet với Wi-Fi cần chặn trên máy thử.');
