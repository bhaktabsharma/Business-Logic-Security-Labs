const createLab = require('./lab');
const SCHEMA = `CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,password TEXT,role TEXT);
INSERT INTO users VALUES(1,'customer@lab.test','customer123','customer'),(2,'approver@lab.test','approver123','approver'),(3,'payee@lab.test','payee123','customer');
CREATE TABLE accounts(id INTEGER PRIMARY KEY,owner INTEGER,name TEXT,balance INTEGER);
INSERT INTO accounts VALUES(101,1,'Savings',1000),(102,1,'Current',200),(201,3,'Payee',500);
CREATE TABLE transfers(id INTEGER PRIMARY KEY,owner INTEGER,src INTEGER,dst INTEGER,amount INTEGER,status TEXT,approved INTEGER);`;
const valid = n => Number.isInteger(n) && n > 0 && n <= 5000;
const route = n => n > 500 ? ['pending_approval', null] : ['approved', n];

module.exports = flaw => {
  const lab = createLab(SCHEMA);
  const { router: r, one, all, run, fail } = lab;
  const balance = id => one('SELECT balance FROM accounts WHERE id=?', id).balance;
  const find = req => one('SELECT * FROM transfers WHERE id=? AND owner=?', Number(req.params.id), req.user.id);
  const status = (id, s) => run('UPDATE transfers SET status=? WHERE id=?', s, id);

  r.get('/me', (req, res) => res.json({
    role: req.user.role,
    accounts: all('SELECT * FROM accounts WHERE owner=?', req.user.id),
    transfers: req.user.role === 'approver' ? all('SELECT * FROM transfers') : all('SELECT * FROM transfers WHERE owner=?', req.user.id),
  }));
  r.post('/transfers', (req, res) => {
    const { from, to, amount } = req.body || {};
    const own = Number.isInteger(from) && one('SELECT 1 FROM accounts WHERE id=? AND owner=?', from, req.user.id);
    const dest = Number.isInteger(to) && one('SELECT 1 FROM accounts WHERE id=?', to);
    if (!own || !dest || !valid(amount) || (flaw !== 'self' && from === to)) return fail(res, 400, 'Invalid transfer');
    run('INSERT INTO transfers(owner,src,dst,amount,status,approved) VALUES(?,?,?,?,?,?)', req.user.id, from, to, amount, ...route(amount));
    res.json(one('SELECT * FROM transfers ORDER BY id DESC'));
  });
  r.patch('/transfers/:id', (req, res) => {
    const t = find(req), amount = req.body?.amount;
    if (!t || !['approved', 'pending_approval'].includes(t.status) || !valid(amount)) return fail(res, 409, 'Transfer cannot be edited');
    const [s, approved] = flaw === 'edit' && t.status === 'approved' ? [t.status, t.approved] : route(amount);
    run('UPDATE transfers SET amount=?,status=?,approved=? WHERE id=?', amount, s, approved, t.id);
    res.json(find(req));
  });
  r.post('/transfers/:id/approve', (req, res) => {
    if (req.user.role !== 'approver') return fail(res, 403, 'Approver role required');
    const done = run("UPDATE transfers SET status='approved',approved=amount WHERE id=? AND status='pending_approval'", Number(req.params.id));
    return done.changes ? res.json({ ok: true }) : fail(res, 409, 'Nothing to approve');
  });
  r.post('/transfers/:id/execute', async (req, res) => {
    const t = find(req), store = lab.db;
    if (!t || t.status !== 'approved') return fail(res, 409, 'Transfer is not approved');
    if (balance(t.src) < t.amount) return fail(res, 402, 'Insufficient funds');
    if (flaw !== 'race') status(t.id, 'processing');
    await new Promise(done => setTimeout(done, 150)); // simulated fraud screening
    if (store !== lab.db) return fail(res, 409, 'Lab was reset');
    if (flaw !== 'race' && balance(t.src) < t.amount) { status(t.id, 'approved'); return fail(res, 402, 'Insufficient funds'); }
    const a = balance(t.src), b = balance(t.dst);
    run('UPDATE accounts SET balance=? WHERE id=?', a - t.amount, t.src);
    run('UPDATE accounts SET balance=? WHERE id=?', b + t.amount, t.dst);
    status(t.id, 'executed');
    res.json({ ok: true });
  });

  lab.solved = () => !!({
    self: () => one('SELECT SUM(balance) s FROM accounts').s > 1700,
    edit: () => one("SELECT 1 FROM transfers WHERE status='executed' AND amount>500 AND approved IS NOT amount"),
    race: () => one('SELECT 1 FROM accounts WHERE balance<0'),
  })[flaw]();
  return lab;
};
