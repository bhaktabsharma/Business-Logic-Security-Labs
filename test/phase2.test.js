// MAINTAINER REFERENCE SOLUTIONS (spoilers)
const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const { createApp } = require('../src/server');
const createWallet = require('../src/wallet');

async function start(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise(r => server.once('listening', r));
  return `http://127.0.0.1:${server.address().port}`;
}
async function client(base, email, password) {
  let token;
  const api = async (path, body, method = 'POST') => (await fetch(base + path, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) })).json();
  token = (await api('/login', { email, password })).token;
  return api;
}
const send = (api, t) => api(`/transfers/${t.id}/execute`, {});
const solve = {
  'BL-BANK-001': async api => send(api, await api('/transfers', { from: 101, to: 101, amount: 100 })),
  'BL-BANK-002': async api => { const t = await api('/transfers', { from: 101, to: 201, amount: 100 }); await api(`/transfers/${t.id}`, { amount: 900 }, 'PATCH'); await send(api, t); },
  'BL-BANK-003': async api => { const t = await api('/transfers', { from: 102, to: 201, amount: 200 }); await Promise.all([1,2,3].map(() => send(api, t))); },
};
const loyalty = async api => {
  for (let i = 0; i < 11; i++) { const p = await api('/pay', { amount: 500 }); await api(`/payments/${p.id}/refund`, {}); }
};

test('bank exploits stay isolated and reset restores', async t => {
  const root = await start(t, createApp({ limit: 10000 }));
  const solved = async id => (await (await fetch(`${root}/api/challenges`)).json()).find(c => c.id === id).solved;
  const reset = id => fetch(`${root}/api/challenges/${id}/reset`, { method: 'POST' });
  for (const [exploit, run] of Object.entries(solve)) for (const id of Object.keys(solve)) await t.test(`${exploit} on ${id}`, async () => {
    await reset(id);
    await run(await client(`${root}/labs/${id}/api`, 'customer@lab.test', 'customer123'));
    assert.strictEqual(await solved(id), id === exploit);
    await reset(id);
    assert.strictEqual(await solved(id), false);
  });
});
test('wallet chain needs both weaknesses', async t => {
  for (const [keepSpend, flatClawback] of [[true, true], [true, false], [false, true], [false, false]]) await t.test(`${keepSpend}/${flatClawback}`, async t => {
    const lab = createWallet({ keepSpend, flatClawback });
    const base = await start(t, express().use(express.json(), lab.router));
    await loyalty(await client(base, 'member@lab.test', 'member123'));
    assert.strictEqual(lab.solved(), keepSpend && flatClawback);
    lab.reset();
    assert.strictEqual(lab.solved(), false);
  });
});
