const SEARCH_STOP_WORDS = new Set([
  'tim', 'kiem', 'o', 'san', 'pham', 'cho', 'toi', 'minh',
  'giup', 'can', 'muon', 'hay', 'loai', 'hang'
]);

export function tokenizeSearchQuery(value) {
  const normalized = String(value ?? '')
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  return normalized.split(/\\s+/).filter(token => token && !SEARCH_STOP_WORDS.has(token));
}
