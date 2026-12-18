export function stockLabel(product) {
  if (!product?.is_initialized) return '⚪ Chưa cập nhật tồn kho';
  const available = Number(product.quantity_available ?? 0);
  if (available <= 0) return '🔴 Hết hàng';
  return `🟢 Còn hàng: ${available.toLocaleString('vi-VN')}`;
}

export function productListLine(product, index) {
  const brand = product.brand_name ? ` · ${product.brand_name}` : '';
  const code = product.sku ? `\nMã: ${product.sku}` : '';
  return `${index}. **${product.name}**${brand}${code}\n${stockLabel(product)}`;
}
