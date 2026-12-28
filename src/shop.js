const { DatabaseSync } = require('node:sqlite');
const { randomUUID } = require('node:crypto');
const express = require('express');
const START = 1000;

function seed() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,password TEXT,wallet INTEGER);
  CREATE TABLE sessions(token TEXT PRIMARY KEY,user_id INTEGER);
  CREATE TABLE products(id INTEGER PRIMARY KEY,name TEXT,price INTEGER);
  CREATE TABLE orders(id INTEGER PRIMARY KEY,user_id INTEGER,status TEXT DEFAULT 'cart',coupons TEXT DEFAULT '[]',paid INTEGER DEFAULT 0,intent INTEGER);
  CREATE TABLE items(order_id INTEGER,product_id INTEGER,qty INTEGER);
  INSERT INTO users VALUES(1,'shopper@lab.test','shopper123',${START});
  INSERT INTO products VALUES(1,'Laptop',900),(2,'Headphones',120),(3,'Cable',15);`);
  return db;
}

// flaw selects the single weakness active in this challenge instance
function createShop(flaw) {
  let db = seed();
  const r = express.Router();
  const one = (q, ...a) => db.prepare(q).get(...a);
  const all = (q, ...a) => db.prepare(q).all(...a);
  const run = (q, ...a) => db.prepare(q).run(...a);
  const fail = (res, code, error) => res.status(code).json({ error });

  const view = o => {
    const items = all('SELECT p.name,p.price,i.qty FROM items i JOIN products p ON p.id=i.product_id WHERE order_id=?', o.id);
    const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
    const total = JSON.parse(o.coupons).reduce(t => Math.round(t * 0.8), subtotal);
    return { id: o.id, status: o.status, paid: o.paid, items, subtotal, total };
  };
  const current = uid => {
    const q = "SELECT * FROM orders WHERE user_id=? AND status IN ('cart','pending_payment') ORDER BY id DESC";
    return one(q, uid) || (run('INSERT INTO orders(user_id) VALUES(?)', uid), one(q, uid));
  };

  r.post('/login', (req, res) => {
    const { email, password } = req.body || {};
    const u = one('SELECT id FROM users WHERE email=? AND password=?', String(email), String(password));
    if (!u) return fail(res, 401, 'Invalid credentials');
    const token = randomUUID();
    run('INSERT INTO sessions VALUES(?,?)', token, u.id);
    res.json({ token });
  });
  r.get('/products', (req, res) => res.json(all('SELECT * FROM products')));
  r.use((req, res, next) => {
    const s = one('SELECT user_id FROM sessions WHERE token=?', (req.get('authorization') || '').replace('Bearer ', ''));
    if (!s) return fail(res, 401, 'Sign in first');
    req.uid = s.user_id; next();
  });
  r.get('/me', (req, res) => res.json({
    wallet: one('SELECT wallet FROM users WHERE id=?', req.uid).wallet,
    cart: view(current(req.uid)),
    orders: all("SELECT * FROM orders WHERE user_id=? AND status IN ('paid','refunded')", req.uid).map(view),
  }));
  r.post('/cart/items', (req, res) => {
    const { productId, qty } = req.body || {};
    const o = current(req.uid);
    const locked = flaw === 'state' ? o.status === 'paid' : o.status !== 'cart';
    if (locked) return fail(res, 409, 'Cart is locked for payment');
    const validQty = Number.isInteger(qty) && Math.abs(qty) <= 10 && (flaw === 'qty' ? qty !== 0 : qty > 0);
    if (!validQty || !Number.isInteger(productId) || !one('SELECT 1 FROM products WHERE id=?', productId))
      return fail(res, 400, 'Invalid item');
    run('INSERT INTO items VALUES(?,?,?)', o.id, productId, qty);
    res.json(view(o));
  });
  r.post('/cart/coupon', (req, res) => {
    const code = String(req.body?.code || '');
    const o = current(req.uid);
    if (o.status !== 'cart') return fail(res, 409, 'Cart is locked for payment');
    if (code.toUpperCase() !== 'SAVE20') return fail(res, 400, 'Unknown code');
    const used = JSON.parse(o.coupons);
    const key = flaw === 'coupon' ? code : code.toUpperCase();
    if (used.includes(key)) return fail(res, 409, 'Code already applied');
    run('UPDATE orders SET coupons=? WHERE id=?', JSON.stringify([...used, key]), o.id);
    res.json(view(current(req.uid)));
  });
  r.post('/checkout', (req, res) => {
    const o = current(req.uid), v = view(o);
    if (o.status !== 'cart' || v.total <= 0) return fail(res, 409, 'Nothing to check out');
    run("UPDATE orders SET status='pending_payment',intent=? WHERE id=?", v.total, o.id);
    res.json({ orderId: o.id, amount: v.total });
  });
  r.post('/orders/:id/pay', (req, res) => {
    const o = one("SELECT * FROM orders WHERE id=? AND user_id=? AND status='pending_payment'", Number(req.params.id), req.uid);
    if (!o) return fail(res, 409, 'No pending payment');
    if (!run('UPDATE users SET wallet=wallet-? WHERE id=? AND wallet>=?', o.intent, req.uid, o.intent).changes)
      return fail(res, 402, 'Insufficient wallet balance');
    run("UPDATE orders SET status='paid',paid=intent WHERE id=?", o.id);
    res.json(view(one('SELECT * FROM orders WHERE id=?', o.id)));
  });
  r.post('/orders/:id/refund', async (req, res) => {
    const store = db, id = Number(req.params.id);
    const o = one("SELECT * FROM orders WHERE id=? AND user_id=? AND status='paid'", id, req.uid);
    if (!o) return fail(res, 409, 'Order is not refundable');
    if (flaw !== 'race') run("UPDATE orders SET status='refunding' WHERE id=?", id);
    await new Promise(done => setTimeout(done, 150)); // simulated provider latency
    if (store !== db) return fail(res, 409, 'Lab was reset');
    run('UPDATE users SET wallet=wallet+? WHERE id=?', o.paid, req.uid);
    run("UPDATE orders SET status='refunded' WHERE id=?", id);
    res.json({ refunded: o.paid });
  });

  return {
    router: r,
    reset: () => { db = seed(); },
    solved: () => flaw === 'race'
      ? one('SELECT wallet FROM users WHERE id=1').wallet > START
      : all("SELECT * FROM orders WHERE status='paid'").some(o => {
          const value = view(o).items.reduce((s, i) => s + Math.max(0, i.qty) * i.price, 0);
          return o.paid < value * 0.8;
        }),
  };
}
module.exports = { createShop };
