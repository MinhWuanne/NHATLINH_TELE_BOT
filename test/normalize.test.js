import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBrandName } from '../src/shared/normalize.js';

test('normalizeBrandName removes Vietnamese accents and normalizes đ', () => {
  assert.equal(normalizeBrandName('ĐẠI HỌC BÁCH KHOA'), 'dai hoc bach khoa');
});

test('normalizeBrandName trims and collapses whitespace', () => {
  assert.equal(normalizeBrandName('  Yonex   Việt   Nam  '), 'yonex viet nam');
});

test('normalizeBrandName handles nullish and non-string input', () => {
  assert.equal(normalizeBrandName(null), '');
  assert.equal(normalizeBrandName(123), '123');
});

test('normalizeBrandName keeps distinct words while normalizing case', () => {
  assert.equal(normalizeBrandName('Li-Ning'), 'li-ning');
});
