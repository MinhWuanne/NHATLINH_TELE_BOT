import {Markup} from 'telegraf';
import {tr,switchLabel,switchData} from '../services/client-language.js';
import {clientHomeKeyboard} from '../shared/keyboards.js';

export const button=Markup.button.callback;
export const html=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export const homeButton=ctx=>[button(tr(ctx,'« Trang chủ','« Home'),'client:home')];
export const supportButton=ctx=>[button(tr(ctx,'💬 Nhờ nhân viên tìm giúp','💬 Ask staff for help'),'client:support')];
export const switchButton=ctx=>[button(switchLabel(ctx),switchData(ctx))];
export const loginKeyboard=ctx=>Markup.inlineKeyboard([[button(tr(ctx,'🔐 Đăng nhập','🔐 Sign in'),'client:login')],switchButton(ctx)]);
export const homeOptions=ctx=>({...clientHomeKeyboard(ctx),parse_mode:'HTML'});

export function welcome(ctx,name){
  return '<b>NhatLinh AI Support</b> · '+tr(ctx,'Tra cứu sản phẩm','Product finder')+'\n'+
    tr(ctx,'Xin chào, ','Hello, ')+html(name)+'!\n\n'+
    tr(ctx,'Bạn muốn tìm gì? Chọn bên dưới hoặc gõ tên, mã P/N hay thông số.',
      'What do you need? Choose below or type a name, part number or spec.')+
    '\n<code>SSD SAS 1.92T</code>  ·  <code>RAM DDR5 32GB</code>\n\n'+
    tr(ctx,'Nhân viên có thể xem 10 lượt tra cứu gần nhất trong 24 giờ và nhắn ngay tại đây. Khi đang chat, gõ /start để tra cứu lại. Không gửi mật khẩu.',
      'Staff can see your last 10 lookups in 24 hours and reply here. Use /start to return to search during a chat. Never send passwords.');
}

export function help(ctx){
  return tr(ctx,
    '📘 Hướng dẫn tra cứu\n\n/start · Trang chủ\n/language · Đổi ngôn ngữ\n/search · Tìm theo tên, SKU, model hoặc thông số. Gõ winsvr để tìm Windows Server. Dùng dấu phẩy để tìm nhiều lựa chọn, ví dụ 1.92T, 3.84T.\n/categories · Duyệt danh mục. Bấm số dưới danh sách để xem chi tiết, lưu sản phẩm hoặc liên hệ.\n/favorites · Xem sản phẩm đã lưu\n\n🟢 Còn hàng   🔴 Hết hàng   ⚪ Chưa cập nhật\nTồn kho phụ thuộc lần cập nhật gần nhất. Liên hệ nhân viên để hỏi giá.\n\n/support · Nhắn tin hoặc gửi ảnh cho nhân viên\n/endchat · Kết thúc hỗ trợ\n/stop · Ngừng nhận thông báo\n/profile · Tài khoản\n/history · Lịch sử đăng nhập\n/logout · Đăng xuất\n\nKhông chia sẻ mật khẩu hay mã xác thực.',
    '📘 Product finder guide\n\n/start · Home\n/language · Switch language\n/search · Enter a name, SKU, model or specification. Type winsvr for Windows Server. Separate alternatives with commas, e.g. 1.92T, 3.84T.\n/categories · Browse categories. Tap a number below the list for details, saved items and contact options.\n/favorites · Saved products\n\n🟢 In stock   🔴 Out of stock   ⚪ Not updated\nAvailability reflects the last stock update. Contact staff for pricing.\n\n/support · Send staff a message or photo\n/endchat · End live chat\n/stop · Stop announcements\n/profile · Account\n/history · Sign-in history\n/logout · Sign out\n\nNever share passwords or verification codes.');
}

// Names can be 500 characters and SKUs 120. Keep at most five complete rows per message.
export function productList(ctx,{products,title,page,pages,prefix,categoryId,stock=true}){
  const rows=[],lines=[title];
  if(products.length){
    lines.push(tr(ctx,'Chọn số bên dưới để xem chi tiết.','Tap a number below for details.'));
    if(stock)lines.push(tr(ctx,'🟢 Còn hàng   🔴 Hết   ⚪ Chưa cập nhật','🟢 In stock   🔴 Out   ⚪ Unknown'));
    if(products.some(p=>p.approximate))lines.push(tr(ctx,'≈ Gần đúng · Kiểm tra lại mã hàng.','≈ Close match · Check the SKU.'));
    rows.push(products.map((p,i)=>{
      const icon=!stock?'':!p.is_initialized?'⚪ ':Number(p.quantity_available)>0?'🟢 ':'🔴 ';
      const code=p.sku&&!p.name.includes(p.sku)?'\n    SKU · '+p.sku:'';
      lines.push('\n'+(i+1)+'. '+icon+(p.approximate?'≈ ':'')+p.name+code);
      return button(String(i+1),'client:product:'+p.id+':'+prefix.slice(7)+page);
    }));
  }else lines.push(tr(ctx,'Chưa có sản phẩm.','No products yet.'));
  if(pages>1){
    const nav=[];
    if(page>0)nav.push(button(tr(ctx,'‹ Trước','‹ Prev'),prefix+(page-1)));
    nav.push(button((page+1)+' / '+pages,'client:noop'));
    if(page+1<pages)nav.push(button(tr(ctx,'Sau ›','Next ›'),prefix+(page+1)));
    rows.push(nav);
  }
  if(categoryId)rows.push([button(tr(ctx,'🔎 Tìm trong danh mục','🔎 Search this category'),'client:catsearch:'+categoryId)]);
  if(categoryId)rows.push([button(tr(ctx,'« Danh mục gốc','« Original categories'),'client:tree')]);
  rows.push(supportButton(ctx),homeButton(ctx));
  return {text:lines.join('\n'),keyboard:{...Markup.inlineKeyboard(rows),disable_web_page_preview:true}};
}
