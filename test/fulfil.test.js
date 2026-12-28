// MAINTAINER REFERENCE SOLUTION (spoilers)
const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const create = require('../src/fulfil');
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('dispatch chain needs both weaknesses', async t => {
  for (const v of [true, false, { optimistic: true }, { loose: true }]) {
    const lab = create(v), server = express().use(express.json(), lab.router).listen(0, '127.0.0.1');
    t.after(() => server.close());
    await new Promise(r => server.once('listening', r));
    let token;
    const call = async (path, body) => (await fetch(`http://127.0.0.1:${server.address().port}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) })).json();
    token = (await call('login', { email: 'buyer@lab.test', password: 'buyer123' })).token;
    await call('order', { item: 'cable' }); await sleep(250);
    await call('amend', { id: 1, item: 'laptop' }); await call('ship', { id: 1 });
    await sleep(250);
    assert.strictEqual(lab.solved(), v === true, JSON.stringify(v));
    lab.reset();
    assert.strictEqual(lab.solved(), false);
  }
});
