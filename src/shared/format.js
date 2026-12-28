export function stockLabel(product,lang='vi') {
  const en=lang==='en';
  if (!product?.is_initialized) return en?'⚪ Stock not updated':'⚪ Chưa cập nhật tồn kho';
  const available = Number(product.quantity_available ?? 0);
  if (available <= 0) return en?'🔴 Out of stock':'🔴 Hết hàng';
  if(en)return '🟢 In stock · '+available.toLocaleString('en-US');
  return `🟢 Còn hàng: ${available.toLocaleString('vi-VN')}`;
}

export function productListLine(product, index) {
  const brand = product.brand_name ? ` · ${product.brand_name}` : '';
  const code = product.sku ? `\nMã: ${product.sku}` : '';
  return `${index}. **${product.name}**${brand}${code}\n${stockLabel(product)}`;
}
