const path = require('node:path');
const express = require('express');
const challenges = require('./challenges');
require('./packs');
const { createShop } = require('./shop');
const createBank = require('./bank'), createWallet = require('./wallet');
const apps = require('./apps');
const saas = require('./saas');
const make = c => c.page === 'store' ? require('./store')(c.flaw) : c.page === 'perks' ? require('./perks')(c.flaw) : c.page === 'saas' ? saas(c.flaw) : c.page === 'console' ? apps[c.flaw](true) : c.page === 'bank' ? createBank(c.flaw) : c.page === 'wallet' ? createWallet() : createShop(c.flaw);
const pub = path.join(__dirname, '..', 'public');

function createApp({ limit = 600 } = {}) {
  const app = express(), labs = new Map(challenges.map(c => [c.id, make(c)]));
  let hits = 0, since = Date.now();
  app.use((req, res, next) => {
    if (Date.now() - since > 10000) { hits = 0; since = Date.now(); }
    if (++hits > limit) return res.status(429).json({ error: 'Rate limit' });
    next();
  });
  app.use(express.json({ limit: '10kb' }));
  app.param('id', (req, res, next, id) => labs.has(id) ? next() : res.sendStatus(404));
  app.get('/api/challenges', (req, res) =>
    res.json(challenges.map(({ flaw, page, ...c }) => ({ ...c, solved: labs.get(c.id).solved() }))));
  app.post('/api/challenges/:id/reset', (req, res) => { labs.get(req.params.id).reset(); res.json({ ok: true }); });
  for (const [id, lab] of labs) {
    app.use(`/labs/${id}/api`, lab.router);
    app.get(`/labs/${id}`, (req, res) => res.sendFile(path.join(pub, `${challenges.find(c => c.id === id).page || 'shop'}.html`)));
  }
  app.use(express.static(pub));
  return app;
}
if (require.main === module) {
  process.on('unhandledRejection', e => console.error(e)); // bad input must not stop the lab
  const host = process.env.HOST || '127.0.0.1', port = process.env.PORT || 3000;
  createApp().listen(port, host, () => console.log(`Lab on http://localhost:${port}`));
}
module.exports = { createApp };
