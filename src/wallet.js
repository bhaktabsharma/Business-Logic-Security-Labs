const createLab = require('./lab');
const SCHEMA = `CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,password TEXT,role TEXT);
INSERT INTO users VALUES(1,'member@lab.test','member123','customer');
CREATE TABLE wallet(balance INTEGER,lifetime INTEGER);
INSERT INTO wallet VALUES(1000,0);
CREATE TABLE payments(id INTEGER PRIMARY KEY,amount INTEGER,cashback INTEGER,status TEXT);`;

// Two weaknesses, switchable so tests can prove that neither is enough alone
module.exports = ({ keepSpend = true, flatClawback = true } = {}) => {
  const lab = createLab(SCHEMA);
  const { router: r, one, all, run, fail } = lab;
  const wallet = () => one('SELECT * FROM wallet');
  const gold = () => wallet().lifetime >= 5000;

  r.get('/me', (req, res) => res.json({ ...wallet(), tier: gold() ? 'Gold' : 'Standard', payments: all('SELECT * FROM payments ORDER BY id DESC LIMIT 10') }));
  r.post('/pay', (req, res) => {
    const amount = req.body?.amount;
    if (!Number.isInteger(amount) || amount < 10 || amount > 500 || amount > wallet().balance) return fail(res, 400, 'Pay 10 to 500, within your balance');
    const cashback = Math.floor(amount * (gold() ? 10 : 1) / 100);
    run('UPDATE wallet SET balance=balance-?,lifetime=lifetime+?', amount - cashback, amount);
    const p = run("INSERT INTO payments(amount,cashback,status) VALUES(?,?,'paid')", amount, cashback);
    res.json({ id: Number(p.lastInsertRowid), cashback });
  });
  r.post('/payments/:id/refund', (req, res) => {
    const p = one("SELECT * FROM payments WHERE id=? AND status='paid'", Number(req.params.id));
    if (!p) return fail(res, 409, 'Payment is not refundable');
    const clawback = flatClawback ? Math.floor(p.amount / 100) : p.cashback;
    run('UPDATE wallet SET balance=balance+?,lifetime=lifetime-?', p.amount - clawback, keepSpend ? 0 : p.amount);
    run("UPDATE payments SET status='refunded' WHERE id=?", p.id);
    res.json({ refunded: p.amount - clawback });
  });
  lab.solved = () => wallet().balance > 1000;
  return lab;
};
