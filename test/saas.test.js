// MAINTAINER REFERENCE SOLUTIONS (spoilers)
const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const saas = require('../src/saas');

const w = (id, path) => `/workspaces/${id}/${path}`;
const solve = {
  cd_trial: async a => { await a('/workspaces', {}); await a('/workspaces', {}); for (const i of [1, 2, 3]) await a(w(i, 'trial')); },
  cd_seats: async (a, b) => { await a(w(1, 'subscribe'), { cycle: 'monthly', seats: 2 }); await a(w(1, 'invite'), { email: 'mate@lab.test' }); await a(w(1, 'cancel')); await b(w(1, 'accept')); },
  cd_quota: async a => { for (let i = 0; i < 3; i++) await a(w(1, 'reports')); await a(w(1, 'reports/delete'), { report: 1 }); await a(w(1, 'reports')); },
  cd_annual: async a => { await a(w(1, 'subscribe'), { cycle: 'annual', seats: 1 }); await a(w(1, 'seats'), { add: 5 }); await a(w(1, 'cancel')); },
  cd_handover: async (a, b) => { const { key } = await a(w(1, 'keys')); await a(w(1, 'transfer'), { email: 'mate@lab.test' }); await b(w(1, 'notes'), { text: 'private' }); await a('/export', { key }); },
};
for (const [key, run] of Object.entries(solve)) test(key, async t => {
  for (const vuln of [true, false]) {
    const lab = saas(key, vuln), server = express().use(express.json(), lab.router).listen(0, '127.0.0.1');
    t.after(() => server.close());
    await new Promise(r => server.once('listening', r));
    const as = async name => {
      let token;
      const call = async (path, body = {}) => (await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) })).json();
      token = (await call('/login', { email: `${name}@lab.test`, password: `${name}123` })).token;
      return call;
    };
    await run(await as('owner'), await as('mate'));
    assert.strictEqual(lab.solved(), vuln, `vuln=${vuln}`);
    lab.reset();
    assert.strictEqual(lab.solved(), false);
  }
});
