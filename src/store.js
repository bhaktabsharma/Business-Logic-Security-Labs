// Voltkart storefront: one flaw per instance. vuln=false is the corrected behaviour
const createLab = require('./lab');
const U = { headset: 100, book: 10, console: 500, giftcard: 100, pair: 75 }, RATE = { INR: 1, JPY: 0.5 };
const sum = lines => lines.reduce((t, l) => t + l.cost, 0);
const pos = n => Number.isFinite(n) && n > 0;

module.exports = (key, vuln = true) => {
  const f = vuln && key;
  const seed = JSON.stringify({ cash: 1000, credit: 0, email: 'me@lab.test', verified: false, free: false, coupon: null, cart: [], orders: [] });
  const lab = createLab(`CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,password TEXT,role TEXT);INSERT INTO users VALUES(1,'user@lab.test','user123','user');CREATE TABLE state(j TEXT);INSERT INTO state VALUES('${seed}');`);
  const get = () => JSON.parse(lab.one('SELECT j FROM state').j);
  lab.router.get('/me', (req, res) => res.json(get()));
  const post = (path, fn) => lab.router.post('/' + path, (req, res) => {
    const s = get(), b = req.body || {}, out = fn(s, b, s.orders.find(o => o.id === b.id));
    if (out) return lab.fail(res, 409, out);
    lab.run('UPDATE state SET j=?', JSON.stringify(s));
    res.json({ ok: true });
  });
  post('add', (s, b) => {
    const ok = pos(b.qty) && b.qty <= 10 && (f === 'st_frac' || Number.isInteger(b.qty));
    if (!ok || !Object.hasOwn(U, b.sku)) return 'Invalid item';
    const pack = b.sku === 'pair' ? 2 : 1;
    s.cart.push({ sku: b.sku, units: Math.ceil(b.qty) * pack, cost: Math.round(U[b.sku] * pack * b.qty) });
    if (sum(s.cart) >= 500) s.free = true;
  });
  post('remove', (s, b) => { if (!s.cart[b.line]) return 'No such line'; s.cart.splice(b.line, 1); });
  post('coupon', (s, b) => { if (!['SAVE20', 'BOOK50'].includes(b.code)) return 'Unknown code'; s.coupon = b.code; });
  post('email', (s, b) => { s.email = String(b.address).slice(0, 40); if (f !== 'st_domain') s.verified = false; });
  post('verify', s => { if (s.email !== 'me@lab.test') return 'You cannot open that mailbox'; s.verified = true; });
  post('checkout', s => {
    if (!s.cart.length) return 'Cart is empty';
    const subtotal = sum(s.cart), staff = s.verified && s.email.endsWith('@corp.test');
    const books = sum(s.cart.filter(l => l.sku === 'book')), goods = sum(s.cart.filter(l => l.sku !== 'giftcard'));
    let discount = 0;
    if (staff) discount = subtotal / 2;
    else if (s.coupon === 'BOOK50' && books) discount = (f === 'st_bundlec' ? subtotal : books) / 2;
    else if (s.coupon === 'SAVE20') discount = (f === 'st_gift' ? subtotal : goods) * 0.2;
    const fee = goods && !(f === 'st_ship' ? s.free : subtotal >= 500) ? 50 : 0;
    s.orders.push({ id: s.orders.length + 1, lines: s.cart, subtotal, discount, fee, total: subtotal - discount + fee, value: 0, refunded: 0, staff, status: 'due' });
    Object.assign(s, { cart: [], coupon: null, free: false });
  });
  post('pay', (s, b, o) => {
    if (o?.status !== 'due' || !pos(b.amount)) return 'Nothing to pay';
    if (!Object.hasOwn(RATE, b.currency) || (f !== 'st_curr' && b.currency !== 'INR')) return 'Currency not accepted';
    if (f !== 'st_partial' && b.amount < o.total) return 'Amount too low';
    const value = b.amount * RATE[b.currency];
    if (value > s.cash) return 'Insufficient funds';
    s.cash -= value; o.value = value; o.status = 'paid';
    s.credit += o.lines.filter(l => l.sku === 'giftcard').reduce((t, l) => t + l.units * 100, 0);
  });
  post('ship', (s, b, o) => {
    const ready = o && (o.status === 'paid' || (f === 'st_skip' && o.status === 'due'));
    if (!ready || o.refunded) return 'Cannot ship';
    o.status = 'shipped';
  });
  post('refund', (s, b, o) => {
    if (o?.status !== 'paid' || !pos(b.amount) || o.lines.some(l => l.sku === 'giftcard')) return 'Not refundable';
    if (b.amount > (f === 'st_over' ? o.value : o.value - o.refunded)) return 'Amount too high';
    o.refunded += b.amount; s.cash += b.amount;
  });
  post('return', (s, b, o) => {
    if (o?.status !== 'shipped') return 'Not returnable';
    o.status = 'returning';
    if (f === 'st_rma') { o.refunded = o.value; s.cash += o.value; }
  });
  post('unbundle', (s, b, o) => {
    const line = o?.lines.find(l => l.sku === 'pair' && l.units === 2);
    if (!line || o.status !== 'paid' || o.refunded) return 'No bundle to split';
    const back = f === 'st_bundle' ? 100 : 50;
    line.units = 1; o.refunded = back; s.cash += back;
  });

  lab.solved = () => {
    const s = get(), some = test => s.orders.some(o => o.status !== 'due' && test(o));
    const has = (o, sku) => o.lines.some(l => l.sku === sku);
    return ({
      st_frac: () => some(o => o.lines.some(l => l.units * U[l.sku] > l.cost)),
      st_ship: () => some(o => !o.fee && o.subtotal < 500 && o.lines.some(l => l.sku !== 'giftcard')),
      st_gift: () => s.cash + s.credit > 1000,
      st_bundlec: () => some(o => has(o, 'console') && !o.staff && o.discount > o.subtotal * 0.2),
      st_curr: () => some(o => o.value < o.total),
      st_partial: () => some(o => o.value < o.total),
      st_over: () => some(o => o.refunded > o.value),
      st_skip: () => some(o => o.status === 'shipped' && o.value < o.total),
      st_rma: () => some(o => o.status === 'returning' && o.refunded > 0),
      st_domain: () => some(o => o.staff),
      st_bundle: () => some(o => o.lines.some(l => l.sku === 'pair' && l.units === 1) && o.value - o.refunded - o.fee < 100),
    })[key]();
  };
  return lab;
};
