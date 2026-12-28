const createLab = require('./lab');
const USERS = 'CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,password TEXT,role TEXT);';
const users = (...n) => n.map((u, i) => `INSERT INTO users VALUES(${i + 1},'${u}@lab.test','${u}123','${u}');`).join('');
const num = v => Number.isInteger(v) && v > 0 ? v : 0;

// vuln=false is the corrected behaviour, used by the tests as a negative control
const define = (name, schema, state, actions, solved) => vuln => {
  const lab = createLab(USERS + schema);
  lab.router.get('/me', (req, res) => res.json({ name, actions: actions.map(([path, label, fields]) => ({ path, label, fields })), ...state(lab, vuln) }));
  for (const [path, , , run] of actions) lab.router.post(path, (req, res) => {
    const out = run(lab, req.user, req.body || {}, vuln);
    return typeof out === 'string' ? lab.fail(res, 409, out) : res.json(out || { ok: true });
  });
  lab.solved = () => !!solved(lab);
  return lab;
};

module.exports = {
  sub: define('CloudDesk plans', users('owner') + "CREATE TABLE account(plan TEXT,wallet INTEGER,pro INTEGER,leak INTEGER);INSERT INTO account VALUES('free',500,0,0);",
    l => ({ account: l.all('SELECT plan,wallet FROM account') }),
    [['/upgrade', 'Upgrade to Pro (300)', [], l => l.run("UPDATE account SET plan='pro',wallet=wallet-300,pro=1 WHERE plan='free' AND wallet>=300").changes ? null : 'Cannot upgrade'],
     ['/cancel', 'Cancel with refund', [], (l, u, b, v) => l.run("UPDATE account SET plan='free',wallet=wallet+300,pro=CASE WHEN ? THEN pro ELSE 0 END WHERE plan='pro'", v ? 1 : 0).changes ? null : 'No subscription'],
     ['/export', 'Export report', [], l => {
       const a = l.one('SELECT * FROM account');
       if (!a.pro) return 'Pro plan required';
       if (a.plan === 'free') l.run('UPDATE account SET leak=1');
       return { file: 'report.csv' };
     }]],
    l => l.one('SELECT 1 FROM account WHERE leak=1')),

  book: define('Stagepass tickets', users('fan') + 'CREATE TABLE bookings(id INTEGER PRIMARY KEY,status TEXT);',
    l => ({ bookings: l.all('SELECT * FROM bookings') }),
    [['/hold', 'Hold a seat (limit 2)', [], (l, u, b, v) => {
       const counted = v ? "status='confirmed'" : "status IN ('held','confirmed')";
       if (l.one(`SELECT COUNT(*) n FROM bookings WHERE ${counted}`).n >= 2) return 'Limit of 2 seats';
       if (l.one('SELECT COUNT(*) n FROM bookings').n >= 10) return 'Sold out';
       l.run("INSERT INTO bookings(status) VALUES('held')");
     }],
     ['/confirm', 'Confirm booking', ['id'], (l, u, b) => l.run("UPDATE bookings SET status='confirmed' WHERE id=? AND status='held'", num(b.id)).changes ? null : 'Not held']],
    l => l.one("SELECT COUNT(*) n FROM bookings WHERE status='confirmed'").n > 2),

  ref: define('Invite rewards', users('member') + 'CREATE TABLE signups(email TEXT,norm TEXT);CREATE TABLE rewards(balance INTEGER);INSERT INTO rewards VALUES(0);',
    l => ({ rewards: l.all('SELECT * FROM rewards'), signups: l.all('SELECT email FROM signups') }),
    [['/invite', 'Register an invitee (+100)', ['email'], (l, u, b, v) => {
       const email = String(b.email || '').toLowerCase();
       if (!/^[a-z0-9._+-]{1,40}@lab\.test$/.test(email)) return 'Use an @lab.test address';
       const norm = email.replace(/\+[^@]*/, ''), key = v ? email : norm;
       if (key === 'member@lab.test') return 'No self-referrals';
       if (l.one(`SELECT 1 FROM signups WHERE ${v ? 'email' : 'norm'}=?`, key)) return 'Already referred';
       l.run('INSERT INTO signups VALUES(?,?)', email, norm);
       l.run('UPDATE rewards SET balance=balance+100');
     }]],
    l => l.one("SELECT COUNT(*) n FROM signups WHERE norm='member@lab.test'").n >= 3),

  exp: define('Expense claims', users('staff', 'manager', 'clerk') + 'CREATE TABLE claims(id INTEGER PRIMARY KEY,submitter INTEGER,employee INTEGER,amount INTEGER,status TEXT,approver INTEGER);',
    l => ({ claims: l.all('SELECT * FROM claims'), employees: l.all('SELECT id,email FROM users') }),
    [['/submit', 'Submit claim', ['amount', 'employeeId'], (l, u, b) => {
       const emp = num(b.employeeId) || u.id;
       if (!num(b.amount) || b.amount > 5000 || !l.one('SELECT 1 FROM users WHERE id=?', emp)) return 'Invalid claim';
       l.run("INSERT INTO claims(submitter,employee,amount,status) VALUES(?,?,?,'pending')", u.id, emp, b.amount);
     }],
     ['/approve', 'Approve and pay submitter', ['id'], (l, u, b, v) => {
       const c = l.one("SELECT * FROM claims WHERE id=? AND status='pending'", num(b.id));
       if (u.role !== 'manager' || !c) return 'Not allowed';
       if (c.employee === u.id || (!v && c.submitter === u.id)) return 'You cannot approve your own claim';
       l.run("UPDATE claims SET status='paid',approver=? WHERE id=?", u.id, c.id);
     }]],
    l => l.one("SELECT 1 FROM claims WHERE status='paid' AND approver=submitter")),

  inv: define('Stockroom', users('clerk') + 'CREATE TABLE stock(qty INTEGER);INSERT INTO stock VALUES(10);CREATE TABLE holds(id INTEGER PRIMARY KEY,qty INTEGER,status TEXT);',
    l => ({ stock: l.all('SELECT * FROM stock'), holds: l.all('SELECT * FROM holds') }),
    [['/reserve', 'Reserve units', ['qty'], (l, u, b) => {
       if (!num(b.qty) || !l.run('UPDATE stock SET qty=qty-? WHERE qty>=?', b.qty, b.qty).changes) return 'Invalid quantity';
       l.run("INSERT INTO holds(qty,status) VALUES(?,'held')", b.qty);
     }],
     ['/release', 'Release reservation', ['id'], (l, u, b, v) => {
       const h = l.one('SELECT * FROM holds WHERE id=?', num(b.id));
       if (!h || (!v && h.status !== 'held')) return 'Not active';
       l.run('UPDATE stock SET qty=qty+?', h.qty);
       l.run("UPDATE holds SET status='released' WHERE id=?", h.id);
     }]],
    l => l.one("SELECT (SELECT qty FROM stock)+COALESCE((SELECT SUM(qty) FROM holds WHERE status='held'),0) n").n > 10),

  mkt: define('Second Hand Market', users('buyer') + 'CREATE TABLE listings(title TEXT,price INTEGER,reserve INTEGER,offers INTEGER,accepted INTEGER);INSERT INTO listings VALUES(\'Vintage camera\',800,400+abs(random()%200),0,NULL);',
    (l, v) => ({ listings: l.all(v ? 'SELECT * FROM listings' : 'SELECT title,price,offers,accepted FROM listings') }),
    [['/offer', 'Make an offer (3 tries)', ['amount'], (l, u, b) => {
       if (!num(b.amount) || !l.run('UPDATE listings SET offers=offers+1 WHERE offers<3 AND accepted IS NULL').changes) return 'No offer possible';
       if (b.amount < l.one('SELECT reserve FROM listings').reserve) return 'Offer declined';
       l.run('UPDATE listings SET accepted=?', b.amount);
     }]],
    l => l.one('SELECT 1 FROM listings WHERE accepted=reserve')),

  apr: define('Purchase approvals', users('staff', 'manager', 'finance') + 'CREATE TABLE requests(id INTEGER PRIMARY KEY,amount INTEGER,status TEXT,revision INTEGER);CREATE TABLE approvals(req INTEGER,rev INTEGER,uid INTEGER);',
    l => ({ requests: l.all('SELECT * FROM requests'), approvals: l.all('SELECT * FROM approvals') }),
    [['/create', 'New request', ['amount'], (l, u, b) => u.role === 'staff' && num(b.amount) ? void l.run("INSERT INTO requests(amount,status,revision) VALUES(?,'pending',1)", b.amount) : 'Not allowed'],
     ['/recall', 'Recall to draft', ['id'], (l, u, b) => u.role === 'staff' && l.run("UPDATE requests SET status='draft' WHERE id=? AND status='pending'", num(b.id)).changes ? null : 'Not allowed'],
     ['/resubmit', 'Resubmit', ['id'], (l, u, b) => u.role === 'staff' && l.run("UPDATE requests SET status='pending',revision=revision+1 WHERE id=? AND status='draft'", num(b.id)).changes ? null : 'Not allowed'],
     ['/approve', 'Approve (needs two approvers)', ['id'], (l, u, b, v) => {
       const r = l.one("SELECT * FROM requests WHERE id=? AND status='pending'", num(b.id));
       if (!['manager', 'finance'].includes(u.role) || !r) return 'Not allowed';
       if (l.one('SELECT 1 FROM approvals WHERE req=? AND rev=? AND uid=?', r.id, r.revision, u.id)) return 'Already approved';
       l.run('INSERT INTO approvals VALUES(?,?,?)', r.id, r.revision, u.id);
       const { n } = v ? l.one('SELECT COUNT(*) n FROM approvals WHERE req=?', r.id)
         : l.one('SELECT COUNT(DISTINCT uid) n FROM approvals WHERE req=? AND rev=?', r.id, r.revision);
       if (n >= 2) l.run("UPDATE requests SET status='released' WHERE id=?", r.id);
     }]],
    l => l.one("SELECT 1 FROM requests r WHERE status='released' AND (SELECT COUNT(DISTINCT uid) FROM approvals WHERE req=r.id)<2")),
};

const { createHmac, randomUUID } = require('node:crypto');
const sign = (l, text) => createHmac('sha256', l.one('SELECT k FROM secret').k).update(text).digest('hex');
const wallet = start => `CREATE TABLE wallet(balance INTEGER);INSERT INTO wallet VALUES(${start});`;
const charge = (l, n) => l.run('UPDATE wallet SET balance=balance-? WHERE balance>=?', n, n).changes;
const credit = (l, n) => l.run('UPDATE wallet SET balance=balance+?', n);
// simulated provider: each delivery of a notification has a fresh delivery id
function notify(l, id, vuln) {
  const p = l.one('SELECT * FROM payments WHERE id=?', id);
  if (!p) return 'No such payment';
  const ref = vuln ? randomUUID() : `payment-${p.id}`;
  if (l.one('SELECT 1 FROM deliveries WHERE ref=?', ref)) return 'Already credited';
  l.run('INSERT INTO deliveries VALUES(?)', ref);
  credit(l, p.amount);
}
const flags = v => v === true ? { holds: true, current: true } : v || {};
const demand = (l, v) => l.one(`SELECT COUNT(*) n FROM bookings WHERE status='paid'${flags(v).holds ? " OR status='held'" : ''}`).n;

Object.assign(module.exports, {
  topup: define('Wallet top-up', users('shopper') + wallet(0) + 'CREATE TABLE payments(id INTEGER PRIMARY KEY,amount INTEGER);CREATE TABLE deliveries(ref TEXT);',
    l => ({ wallet: l.all('SELECT * FROM wallet'), payments: l.all('SELECT * FROM payments') }),
    [['/topup', 'Pay by test card', ['amount'], (l, u, b, v) => {
       if (!num(b.amount) || b.amount > 500) return 'Amount 1 to 500';
       return notify(l, Number(l.run('INSERT INTO payments(amount) VALUES(?)', b.amount).lastInsertRowid), v);
     }],
     ['/resend', 'Resend payment notification', ['id'], (l, u, b, v) => notify(l, num(b.id), v)]],
    l => l.one('SELECT (SELECT balance FROM wallet)>COALESCE(SUM(amount),0) x FROM payments').x),

  receipt: define('Checkout', users('shopper') + wallet(100) + "CREATE TABLE orders(id INTEGER PRIMARY KEY,item TEXT,total INTEGER,status TEXT);INSERT INTO orders VALUES(1,'Sticker',10,'unpaid'),(2,'Camera',900,'unpaid');CREATE TABLE receipts(orderId INTEGER,amount INTEGER,signature TEXT);CREATE TABLE secret(k TEXT);INSERT INTO secret VALUES(hex(randomblob(16)));",
    l => ({ wallet: l.all('SELECT * FROM wallet'), orders: l.all('SELECT * FROM orders'), receipts: l.all('SELECT * FROM receipts') }),
    [['/pay', 'Pay with provider', ['id'], (l, u, b) => {
       const o = l.one("SELECT * FROM orders WHERE id=? AND status='unpaid'", num(b.id));
       if (!o || l.one('SELECT 1 FROM receipts WHERE orderId=?', o.id) || !charge(l, o.total)) return 'Payment declined';
       l.run('INSERT INTO receipts VALUES(?,?,?)', o.id, o.total, sign(l, `${o.id}.${o.total}`));
     }],
     ['/confirm', 'Confirm order with receipt', ['id', 'orderId', 'amount', 'signature'], (l, u, b, v) => {
       if (b.signature !== sign(l, `${b.orderId}.${b.amount}`)) return 'Bad signature';
       const o = l.one('SELECT * FROM orders WHERE id=?', num(b.id));
       if (!o || (!v && (o.id !== b.orderId || o.total !== b.amount))) return 'Receipt does not match';
       l.run("UPDATE orders SET status='paid' WHERE id=?", o.id);
     }]],
    l => l.one("SELECT 1 FROM orders WHERE id=2 AND status='paid'")),

  surge: define('Surge tickets', users('fan') + wallet(1000) + 'CREATE TABLE bookings(id INTEGER PRIMARY KEY,status TEXT,paid INTEGER);',
    (l, v) => ({ wallet: l.all('SELECT * FROM wallet'), pricing: [{ price: 100 + 20 * demand(l, v) }], bookings: l.all('SELECT * FROM bookings') }),
    [['/buy', 'Buy a seat', [], (l, u, b, v) => {
       const price = 100 + 20 * demand(l, v);
       if (!charge(l, price)) return 'Insufficient funds';
       l.run("INSERT INTO bookings(status,paid) VALUES('paid',?)", price);
     }],
     ['/hold', 'Hold a seat', [], l => {
       if (l.one("SELECT COUNT(*) n FROM bookings WHERE status!='cancelled'").n >= 8) return 'Sold out';
       l.run("INSERT INTO bookings(status,paid) VALUES('held',0)");
     }],
     ['/cancel', 'Cancel', ['id'], (l, u, b, v) => {
       const s = l.one("SELECT * FROM bookings WHERE id=? AND status!='cancelled'", num(b.id));
       if (!s) return 'Nothing to cancel';
       l.run("UPDATE bookings SET status='cancelled' WHERE id=?", s.id);
       if (s.status === 'paid') credit(l, flags(v).current ? 100 + 20 * demand(l, v) : s.paid);
     }]],
    l => l.one('SELECT 1 FROM wallet WHERE balance>1000')),

  hotel: define('Harbour Hotel', users('guest') + wallet(1000) + 'CREATE TABLE stay(nights INTEGER,peak INTEGER);INSERT INTO stay VALUES(0,0);',
    l => ({ wallet: l.all('SELECT * FROM wallet'), booking: l.all('SELECT nights FROM stay') }),
    [['/book', 'Book (100 a night, up to 7)', ['nights'], (l, u, b) => {
       const n = num(b.nights);
       if (!n || n > 7 || l.one('SELECT nights FROM stay').nights || !charge(l, n * 100)) return 'Cannot book';
       l.run('UPDATE stay SET nights=?,peak=?', n, n);
     }],
     ['/modify', 'Change nights', ['nights'], (l, u, b, v) => {
       const n = num(b.nights), s = l.one('SELECT * FROM stay');
       if (!n || n > 7 || !s.nights) return 'Cannot change';
       if (n < s.nights) credit(l, (s.nights - n) * 100);
       else if (!charge(l, Math.max(0, n - (v ? s.peak : s.nights)) * 100)) return 'Insufficient funds';
       l.run('UPDATE stay SET nights=?,peak=MAX(peak,?)', n, n);
     }]],
    l => l.one('SELECT 1 FROM wallet,stay WHERE 1000-balance<nights*100')),
});
module.exports.ful = require('./fulfil');
