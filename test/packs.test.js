// MAINTAINER REFERENCE SOLUTIONS (spoilers). ";" = next call, "|" = concurrent
const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const apps = require('../src/apps');
require('../src/packs');

const solve = {
 fx:'toUsd inr=41;toInr usd=1',
 void:'pay;void;refund', reopen:'open;resolve;reopen;resolve',
 rgift:'redeem|redeem', rcash:'withdraw|withdraw', rstock:'buy|buy', retqty:'return qty=5', delegate:'delegate to=me;approve', splitpo:'order amount=900;order amount=900',
 rolebody:'approve role=manager', preview:'preview;redeem code={code}', seatchain:'buy;buy;upgrade;remove;remove', };
for (const [key, script] of Object.entries(solve)) test(key, async t => {
  for (const vuln of [true, false]) {
    const lab = apps[key](vuln), server = express().use(express.json(), lab.router).listen(0, '127.0.0.1');
    t.after(() => server.close());
    await new Promise(r => server.once('listening', r));
    let token;
    const call = async line => {
      if (line.includes('{code}')) {
        const me = await (await fetch(`http://127.0.0.1:${server.address().port}/me`, { headers: { authorization: `Bearer ${token}` } })).json();
        line = line.replace('{code}', me.state[0].preview.code);
      }
      const [path, ...pairs] = line.split(/ (?=\w+=)| /);
      const res = await fetch(`http://127.0.0.1:${server.address().port}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(Object.fromEntries(pairs.map(p => p.split('=')))) });
      return res.json();
    };
    token = (await call('login email=user@lab.test password=user123')).token;
    for (const step of script.split(';')) await Promise.all(step.split('|').map(call));
    assert.strictEqual(lab.solved(), vuln, `vuln=${vuln}`);
    lab.reset();
    assert.strictEqual(lab.solved(), false);
  }
});
