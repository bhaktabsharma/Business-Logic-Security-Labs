// MAINTAINER REFERENCE SOLUTIONS (spoilers)
const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const store = require('../src/store');

const add = (sku, qty = 1) => ['add', { sku, qty }], go = ['checkout'], pay = (amount, currency = 'INR') => ['pay', { id: 1, amount, currency }];
const one = (path, extra) => [path, { id: 1, ...extra }];
const solve = {
  st_frac: [add('headset', 1.1), go, pay(160)],
  st_ship: [add('console'), add('headset'), ['remove', { line: 0 }], go, pay(100)],
  st_gift: [add('giftcard'), ['coupon', { code: 'SAVE20' }], go, pay(80)],
  st_bundlec: [add('console'), add('book'), ['coupon', { code: 'BOOK50' }], go, pay(505)],
  st_curr: [add('headset'), go, pay(150, 'JPY')],
  st_partial: [add('headset'), go, pay(1)],
  st_over: [add('headset'), go, pay(150), one('refund', { amount: 150 }), one('refund', { amount: 150 })],
  st_skip: [add('headset'), go, one('ship')],
  st_rma: [add('headset'), go, pay(150), one('ship'), one('return')],
  st_domain: [['verify'], ['email', { address: 'me@corp.test' }], add('headset'), go, pay(150)],
  st_bundle: [add('pair'), go, pay(200), one('unbundle')],
};
for (const [key, steps] of Object.entries(solve)) test(key, async t => {
  for (const vuln of [true, false]) {
    const lab = store(key, vuln), server = express().use(express.json(), lab.router).listen(0, '127.0.0.1');
    t.after(() => server.close());
    await new Promise(r => server.once('listening', r));
    let token;
    const call = async (path, body = {}) => (await fetch(`http://127.0.0.1:${server.address().port}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) })).json();
    token = (await call('login', { email: 'user@lab.test', password: 'user123' })).token;
    for (const step of steps) await call(...step);
    assert.strictEqual(lab.solved(), vuln, `vuln=${vuln}`);
    lab.reset();
    assert.strictEqual(lab.solved(), false);
  }
});
