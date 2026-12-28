// MAINTAINER REFERENCE SOLUTIONS (spoilers)
const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const perks = require('../src/perks');

const solve = {
  pk_refer: async (a, b) => { await b('refer', { code: 'MEMBER' }); await b('buy'); for (const order of [1, 2]) { await b('refund', { order }); await b('buy'); } },
  pk_refund: async a => { await a('buy'); await a('gift', { amount: 200 }); await a('refund', { order: 1 }); },
  pk_race: async a => { await Promise.all([a('redeem'), a('gift', { amount: 100 })]); },
  pk_rebirth: async (a, b) => { for (let i = 0; i < 2; i++) { await b('join'); await b('gift', { amount: 50 }); await b('leave'); } },
};
for (const [key, run] of Object.entries(solve)) test(key, async t => {
  // the rebirth chain must also fail when only one of its two weaknesses is present
  for (const v of key === 'pk_rebirth' ? [true, false, { rejoin: true }, { gift: true }] : [true, false]) {
    const lab = perks(key, v), server = express().use(express.json(), lab.router).listen(0, '127.0.0.1');
    t.after(() => server.close());
    await new Promise(r => server.once('listening', r));
    const as = async name => {
      let token;
      const call = async (path, body = {}) => (await fetch(`http://127.0.0.1:${server.address().port}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) })).json();
      token = (await call('login', { email: `${name}@lab.test`, password: `${name}123` })).token;
      return call;
    };
    await run(await as('member'), await as('friend'));
    assert.strictEqual(lab.solved(), v === true, JSON.stringify(v));
    lab.reset();
    assert.strictEqual(lab.solved(), false);
  }
});
