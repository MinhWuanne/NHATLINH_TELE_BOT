// Extra columns for catalogue searches. Keep them out of imports and stock locks.
// The enclosing query must alias products as p.
export const productSearchFields = `
  (SELECT GROUP_CONCAT(pi.identifier_value SEPARATOR ' ')
   FROM product_identifiers pi WHERE pi.product_id = p.id) AS identifiers,
  (SELECT GROUP_CONCAT(COALESCE(pav.value_text, CAST(pav.value_number AS CHAR)) SEPARATOR ' ')
   FROM product_attribute_values pav WHERE pav.product_id = p.id) AS searchable_specs`;
