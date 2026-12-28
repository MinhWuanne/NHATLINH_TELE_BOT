import test from 'node:test';
import assert from 'node:assert/strict';
import {supervisor} from '../web/supervisor.js';
import {setTimeout as delay} from 'node:timers/promises';
test('Web control starts and stops a real Node child without Telegram',async()=>{
  const bot=supervisor({entry:new URL('../fixtures/bot-stub.js',import.meta.url)});
  async function waitFor(state){
    for(let i=0;i<150;i++){
      if(bot.state().status===state)return;
      await delay(40);
    }
    assert.fail('Timeout '+state);
  }
  try{
    bot.start();bot.start();await waitFor('RUNNING');
    bot.stop();await waitFor('STOPPED');
    assert.equal(bot.state().desired,false);
    bot.start();await waitFor('RUNNING');
  }finally{bot.stop();await waitFor('STOPPED')}
});
