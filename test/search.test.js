import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenizeSearchQuery } from '../src/shared/search.js';

test('removes Vietnamese instruction words from natural-language searches', () => {
  assert.deepEqual(tokenizeSearchQuery('Tìm ổ SSD 960G'), ['ssd', '960g']);
});

test('keeps meaningful product terms and numeric model tokens', () => {
  assert.deepEqual(tokenizeSearchQuery('Tìm RAM DDR4 3200MHz'), ['ram', 'ddr4', '3200mhz']);
});

test('normalizes Vietnamese accents and punctuation', () => {
  assert.deepEqual(tokenizeSearchQuery('Tìm kiếm ổ cứng, 1.92T!'), ['cung', '1', '92t']);
});

test('returns no tokens for instruction-only input', () => {
  assert.deepEqual(tokenizeSearchQuery('Tìm sản phẩm cho tôi'), []);
});
