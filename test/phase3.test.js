// MAINTAINER REFERENCE SOLUTIONS (spoilers)
const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const apps = require('../src/apps');

const solve = {
  sub: async as => { const a = await as('owner'); for (const p of ['/upgrade', '/cancel', '/export']) await a(p); },
  book: async as => { const a = await as('fan'); for (let i = 0; i < 3; i++) await a('/hold'); for (const id of [1, 2, 3]) await a('/confirm', { id }); },
  ref: async as => { const a = await as('member'); for (const n of [1, 2, 3]) await a('/invite', { email: `member+${n}@lab.test` }); },
  exp: async as => { const a = await as('manager'); await a('/submit', { amount: 900, employeeId: 3 }); await a('/approve', { id: 1 }); },
  inv: async as => { const a = await as('clerk'); await a('/reserve', { qty: 5 }); await a('/release', { id: 1 }); await a('/release', { id: 1 }); },
  mkt: async as => { const a = await as('buyer'); const { listings } = await a('/me', undefined, 'GET'); await a('/offer', { amount: listings[0].reserve }); },
  apr: async as => { const s = await as('staff'), m = await as('manager'); await s('/create', { amount: 900 }); await m('/approve', { id: 1 }); await s('/recall', { id: 1 }); await s('/resubmit', { id: 1 }); await m('/approve', { id: 1 }); },
  topup: async as => { const a = await as('shopper'); await a('/topup', { amount: 100 }); await a('/resend', { id: 1 }); },
  receipt: async as => { const a = await as('shopper'); await a('/pay', { id: 1 }); const { receipts: [r] } = await a('/me', undefined, 'GET'); await a('/confirm', { ...r, id: 2 }); },
  surge: async as => { const a = await as('fan'); await a('/buy'); for (let i = 0; i < 5; i++) await a('/hold'); await a('/cancel', { id: 1 }); },
  hotel: async as => { const a = await as('guest'); await a('/book', { nights: 5 }); await a('/modify', { nights: 1 }); await a('/modify', { nights: 5 }); },
};
// the surge chain must fail when only one of its two weaknesses is present
const variants = key => key === 'surge' ? [true, false, { holds: true }, { current: true }] : [true, false];

for (const [key, run] of Object.entries(solve)) for (const vuln of variants(key)) test(`${key} vulnerable=${JSON.stringify(vuln)}`, async t => {
  const lab = apps[key](vuln);
  const server = express().use(express.json(), lab.router).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const as = async name => {
    let token;
    const api = async (path, body, method = 'POST') => (await fetch(base + path, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) })).json();
    token = (await api('/login', { email: `${name}@lab.test`, password: `${name}123` })).token;
    return api;
  };
  await run(as);
  assert.strictEqual(lab.solved(), vuln === true);
  lab.reset();
  assert.strictEqual(lab.solved(), false);
});
