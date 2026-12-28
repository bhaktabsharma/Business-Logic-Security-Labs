// Three services with separate databases; payments consumes events asynchronously
const { DatabaseSync } = require('node:sqlite');
const createLab = require('./lab');
const PRICE = { cable: 15, headphones: 120, laptop: 900 };
const open = sql => { const db = new DatabaseSync(':memory:'); db.exec(sql); return db; };

module.exports = (v = true) => {
  const flaws = v === true ? { optimistic: true, loose: true } : v || {};
  const lab = createLab("CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,password TEXT,role TEXT);INSERT INTO users VALUES(1,'buyer@lab.test','buyer123','buyer');CREATE TABLE orders(id INTEGER PRIMARY KEY,item TEXT,total INTEGER,status TEXT);");
  let payments, warehouse;
  const resetOrders = lab.reset;
  lab.reset = () => {
    resetOrders();
    payments = open('CREATE TABLE wallet(balance INTEGER);INSERT INTO wallet VALUES(100);CREATE TABLE ledger(orderId INTEGER,amount INTEGER,result TEXT);');
    warehouse = open('CREATE TABLE shipments(orderId INTEGER UNIQUE,item TEXT);');
  };
  lab.reset();

  const order = id => lab.one('SELECT * FROM orders WHERE id=?', Number(id));
  const status = (id, s) => lab.run('UPDATE orders SET status=? WHERE id=?', s, id);
  const captured = id => payments.prepare("SELECT COALESCE(SUM(amount),0) n FROM ledger WHERE orderId=? AND result='captured'").get(id).n;
  const requestCharge = (id, amount) => {
    const run = lab.db;
    setTimeout(() => {
      if (run !== lab.db) return; // lab was reset
      const ok = payments.prepare('UPDATE wallet SET balance=balance-? WHERE balance>=?').run(amount, amount).changes;
      payments.prepare('INSERT INTO ledger VALUES(?,?,?)').run(id, amount, ok ? 'captured' : 'failed');
      if (order(id).status === 'pending_payment' && captured(id) >= order(id).total) status(id, 'paid');
    }, 150);
  };

  const r = lab.router;
  r.get('/me', (req, res) => res.json({
    name: 'Depot orders',
    actions: [['order', 'Place order', ['item']], ['amend', 'Change item', ['id', 'item']], ['ship', 'Request dispatch', ['id']]].map(([p, label, fields]) => ({ path: '/' + p, label, fields })),
    catalogue: [PRICE], wallet: payments.prepare('SELECT * FROM wallet').all(), orders: lab.all('SELECT * FROM orders'),
    ledger: payments.prepare('SELECT * FROM ledger').all(), shipments: warehouse.prepare('SELECT * FROM shipments').all(),
  }));
  r.post('/order', (req, res) => {
    const item = String(req.body?.item);
    if (!Object.hasOwn(PRICE, item)) return lab.fail(res, 400, 'Unknown item');
    const id = Number(lab.run("INSERT INTO orders(item,total,status) VALUES(?,?,'pending_payment')", item, PRICE[item]).lastInsertRowid);
    requestCharge(id, PRICE[item]);
    res.json({ id });
  });
  r.post('/amend', (req, res) => {
    const o = order(req.body?.id), item = String(req.body?.item);
    if (!o || o.status !== 'paid' || !Object.hasOwn(PRICE, item) || PRICE[item] <= o.total) return lab.fail(res, 409, 'Only paid orders can be upgraded');
    lab.run('UPDATE orders SET item=?,total=?,status=? WHERE id=?', item, PRICE[item], flaws.optimistic ? 'paid' : 'pending_payment', o.id);
    requestCharge(o.id, PRICE[item] - o.total);
    res.json({ ok: true });
  });
  r.post('/ship', (req, res) => {
    const o = order(req.body?.id);
    const funded = o && (flaws.loose ? captured(o.id) > 0 : captured(o.id) >= o.total);
    if (!o || o.status !== 'paid' || !funded) return lab.fail(res, 409, 'Not ready for dispatch');
    warehouse.prepare('INSERT INTO shipments VALUES(?,?)').run(o.id, o.item);
    status(o.id, 'shipped');
    res.json({ ok: true });
  });
  lab.solved = () => warehouse.prepare('SELECT * FROM shipments').all().some(s => PRICE[s.item] > captured(s.orderId));
  return lab;
};
