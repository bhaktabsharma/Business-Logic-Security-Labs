// PerkClub: two accounts, one challenge per instance. vuln=false is the corrected behaviour
const createLab = require('./lab');
const A = 'member@lab.test', B = 'friend@lab.test';
const account = points => ({ cash: 100, points, welcome: 0, welcomeIn: 0, vouchers: 0, refBonus: 0, referrer: null, refPaid: false, joined: false, everJoined: false, orders: [] });

module.exports = (key, vuln = true) => {
  const f = vuln === true ? { [key]: true, rejoin: key === 'pk_rebirth', gift: key === 'pk_rebirth' } : vuln || {};
  const seed = JSON.stringify({ leak: 0, acc: { [A]: account(100), [B]: account(0) } });
  const lab = createLab(`CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,password TEXT,role TEXT);INSERT INTO users VALUES(1,'${A}','member123','${A}'),(2,'${B}','friend123','${B}');CREATE TABLE state(j TEXT);INSERT INTO state VALUES('${seed}');`);
  const get = () => JSON.parse(lab.one('SELECT j FROM state').j);
  const save = s => lab.run('UPDATE state SET j=?', JSON.stringify(s));
  lab.router.get('/me', (req, res) => res.json({ me: req.user.role, account: get().acc[req.user.role] }));
  // a returned function is a delayed settlement
  const post = (path, fn) => lab.router.post(path, async (req, res) => {
    const s = get(), me = req.user.role, other = me === A ? B : A, db = lab.db;
    const out = fn(s, s.acc[me], req.body || {}, me, other);
    if (typeof out === 'string') return lab.fail(res, 409, out);
    save(s);
    if (out) {
      await new Promise(r => setTimeout(r, 100));
      if (db !== lab.db) return lab.fail(res, 409, 'Lab was reset');
      const t = get(); out(t); save(t);
    }
    res.json({ ok: true });
  });
  const settle = (s, commit) => f.pk_race ? commit : void commit(s);

  post('/buy', (s, a) => {
    if (a.cash < 100) return 'Not enough cash';
    const first = !a.orders.some(o => o.status === 'paid');
    a.cash -= 100; a.points += 100;
    a.orders.push({ id: a.orders.length + 1, status: 'paid' });
    if (a.referrer && (f.pk_refer ? first : !a.refPaid)) {
      const r = s.acc[a.referrer];
      r.points += 50; r.refBonus += 50; a.refPaid = true;
    }
  });
  post('/refund', (s, a, b) => {
    const o = a.orders.find(x => x.id === b.order && x.status === 'paid');
    if (!o) return 'Not refundable';
    if (!f.pk_refund && a.points < 100) return 'The points from this order are already spent';
    const recovered = Math.min(a.points, 100);
    s.leak += 100 - recovered; a.points -= recovered; a.cash += 100; o.status = 'refunded';
    if (!f.pk_refer && a.refPaid && !a.orders.some(x => x.status === 'paid')) {
      const r = s.acc[a.referrer];
      r.points -= Math.min(r.points, 50); r.refBonus -= 50; a.refPaid = false;
    }
  });
  post('/redeem', (s, a, b, me) => {
    if (a.points + a.welcome < 100) return 'Not enough points';
    return settle(s, t => { const x = t.acc[me], w = Math.min(x.welcome, 100); x.welcome -= w; x.points -= 100 - w; x.vouchers++; });
  });
  post('/gift', (s, a, b, me, other) => {
    const n = b.amount;
    if (!Number.isInteger(n) || n <= 0) return 'Invalid amount';
    const own = Math.min(Math.max(a.points, 0), n), bonus = n - own;
    if (bonus > (f.gift ? a.welcome : 0)) return 'Not enough giftable points';
    return settle(s, t => { const x = t.acc[me], y = t.acc[other]; x.points -= own; x.welcome -= bonus; y.points += n; y.welcomeIn += bonus; });
  });
  post('/refer', (s, a, b, me) => {
    if (me === A || a.referrer || a.orders.length || b.code !== 'MEMBER') return 'Code not accepted';
    a.referrer = A;
  });
  post('/join', (s, a) => {
    if (a.joined) return 'Already a member';
    if (!a.everJoined || f.rejoin) a.welcome += 50;
    a.joined = a.everJoined = true;
  });
  post('/leave', (s, a) => { if (!a.joined) return 'Not a member'; a.welcome = 0; a.joined = false; });

  lab.solved = () => { const s = get(); return ({
    pk_refer: () => s.acc[A].refBonus >= 150,
    pk_refund: () => s.leak > 0,
    pk_race: () => Object.values(s.acc).some(a => a.points < 0),
    pk_rebirth: () => s.acc[A].welcomeIn >= 100,
  })[key](); };
  return lab;
};
