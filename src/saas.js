// CloudDesk: two accounts, one flaw per instance. vuln=false is the corrected behaviour
const { randomUUID } = require('node:crypto');
const createLab = require('./lab');
const SEAT = { monthly: 20, annual: 100 }, A = 'owner@lab.test', B = 'mate@lab.test';
const int = n => Number.isInteger(n) && n > 0 && n <= 10;
const space = (id, name, owner) => ({ id, name, owner, plan: 'free', cycle: null, seats: 1, paid: 0, members: [owner], invites: [], reports: [], generated: 0, freeRuns: 0, keys: [], notes: [], trial: false });

module.exports = (key, vuln = true) => {
  const flaw = vuln && key;
  const seed = JSON.stringify({ wallet: { [A]: 200, [B]: 0 }, trialUsers: [], trials: 0, leaked: false, workspaces: [space(1, 'Acme', A)] });
  const lab = createLab(`CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,password TEXT,role TEXT);INSERT INTO users VALUES(1,'${A}','owner123','${A}'),(2,'${B}','mate123','${B}');CREATE TABLE state(j TEXT);INSERT INTO state VALUES('${seed}');`);
  const get = () => JSON.parse(lab.one('SELECT j FROM state').j);
  lab.router.get('/me', (req, res) => {
    const s = get(), me = req.user.role;
    res.json({ me, wallet: s.wallet[me], workspaces: s.workspaces.filter(w => w.owner === me || w.members.includes(me) || w.invites.includes(me)).map(({ keys, ...w }) => w) });
  });
  const post = (path, fn, who = 'owner') => lab.router.post(path, (req, res) => {
    const s = get(), me = req.user.role, w = s.workspaces.find(x => x.id === +req.params.id);
    const allowed = !req.params.id || (w && (w.owner === me || (who === 'member' && w.members.includes(me)) || (who === 'invitee' && w.invites.includes(me))));
    if (!allowed) return lab.fail(res, 404, 'Workspace not found');
    const out = fn(s, w, req.body || {}, me);
    if (typeof out === 'string') return lab.fail(res, 409, out);
    lab.run('UPDATE state SET j=?', JSON.stringify(s));
    res.json(out || { ok: true });
  });
  const charge = (s, me, n) => s.wallet[me] >= n && ((s.wallet[me] -= n), true);
  const W = '/workspaces/:id/';

  post('/workspaces', (s, w, b, me) => { if (s.workspaces.length >= 6) return 'Workspace limit'; s.workspaces.push(space(s.workspaces.length + 1, String(b.name || 'New').slice(0, 30), me)); });
  post(W + 'trial', (s, w, b, me) => {
    if (w.plan !== 'free' || (flaw === 'cd_trial' ? w.trial : s.trialUsers.includes(me))) return 'Trial not available';
    w.plan = 'trial'; w.trial = true; s.trialUsers.push(me); s.trials++;
  });
  post(W + 'subscribe', (s, w, b, me) => {
    if (w.plan === 'team' || !Object.hasOwn(SEAT, b.cycle) || !int(b.seats) || b.seats < w.members.length) return 'Invalid subscription';
    const cost = b.seats * SEAT[b.cycle];
    if (!charge(s, me, cost)) return 'Insufficient funds';
    Object.assign(w, { plan: 'team', cycle: b.cycle, seats: b.seats, paid: cost });
  });
  post(W + 'seats', (s, w, b, me) => {
    if (w.plan !== 'team' || !int(b.add)) return 'Seats need a paid plan';
    const cost = flaw === 'cd_annual' && w.cycle === 'annual' ? 0 : b.add * SEAT[w.cycle]; // "billed at renewal"
    if (!charge(s, me, cost)) return 'Insufficient funds';
    w.seats += b.add; w.paid += cost;
  });
  post(W + 'cancel', (s, w, b, me) => {
    if (w.plan === 'free') return 'Nothing to cancel';
    if (w.members.length > 1) return 'Remove members first';
    if (w.plan === 'team') s.wallet[me] += flaw === 'cd_annual' ? w.seats * SEAT[w.cycle] : w.paid;
    Object.assign(w, { plan: 'free', cycle: null, seats: 1, paid: 0 });
    if (flaw !== 'cd_seats') w.invites = [];
  });
  post(W + 'invite', (s, w, b, me) => {
    if (w.plan === 'free' || ![A, B].includes(b.email) || w.members.includes(b.email) || w.invites.includes(b.email)) return 'Cannot invite';
    if (w.plan === 'team' && w.members.length + w.invites.length >= w.seats) return 'No free seats';
    w.invites.push(b.email);
  });
  post(W + 'accept', (s, w, b, me) => {
    if (!w.invites.includes(me) || (flaw !== 'cd_seats' && w.plan === 'free')) return 'No valid invitation';
    w.invites = w.invites.filter(e => e !== me); w.members.push(me);
  }, 'invitee');
  post(W + 'reports', (s, w) => {
    const used = flaw === 'cd_quota' ? w.reports.length : w.generated;
    if (w.plan === 'free' && used >= 3) return 'Monthly limit reached';
    if (w.plan === 'free') w.freeRuns++;
    w.reports.push(++w.generated);
  }, 'member');
  post(W + 'reports/delete', (s, w, b) => { w.reports = w.reports.filter(n => n !== b.report); }, 'member');
  post(W + 'notes', (s, w, b, me) => { w.notes.push({ by: me, text: String(b.text || '').slice(0, 80), after: !!w.moved }); }, 'member');
  post(W + 'keys', (s, w, b, me) => { const k = randomUUID(); w.keys.push({ k, by: me }); return { key: k }; });
  post(W + 'transfer', (s, w, b, me) => {
    if (![A, B].includes(b.email) || b.email === me) return 'Unknown account';
    w.members = [...new Set([...w.members.filter(e => e !== me), b.email])];
    w.owner = b.email; w.moved = true; w.invites = [];
    if (flaw !== 'cd_handover') w.keys = [];
  });
  post('/export', (s, x, b) => {
    for (const w of s.workspaces) {
      const k = w.keys.find(e => e.k === b.key);
      if (!k) continue;
      if (k.by !== w.owner && w.notes.some(n => n.after && n.by === w.owner)) s.leaked = true;
      return { notes: w.notes };
    }
    return 'Invalid API key';
  });

  lab.solved = () => { const s = get(); return ({
    cd_trial: () => s.trials >= 3,
    cd_seats: () => s.workspaces.some(w => w.plan === 'free' && w.members.length > 1),
    cd_quota: () => s.workspaces.some(w => w.freeRuns > 3),
    cd_annual: () => s.wallet[A] + s.wallet[B] > 200,
    cd_handover: () => s.leaked,
  })[key](); };
  return lab;
};
