import test from 'node:test';
import assert from 'node:assert/strict';
import {intro,compose} from '../web/intro.js';

test('optional quote lines, ordering and language',()=>{
  const vi=intro(['SSD A'],'vi');
  assert.equal(vi,'Nhật Linh Group trân trọng giới thiệu sản phẩm\n\nSSD A\n\n💕 Sản phẩm sẵn hàng, giá ưu đãi\n✈️ Giao hàng toàn quốc');
  assert.equal(compose(vi,{Team:'  '},'vi'),vi);
  const fields={Team:'NL',Telegram:' @nl ',WeChat:''};
  assert.equal(compose(vi,fields,'vi'),vi+'\n\nLiên hệ nhận báo giá:\nTelegram: @nl\nTeam: NL');
  const en=intro(['SSD A','SSD B'],'en');
  assert.ok(en.includes('SSD A\nSSD B'));
  assert.equal(compose(en,fields,'en'),en+'\n\nContact us for a quote:\nTelegram: @nl\nTeam: NL');
});
