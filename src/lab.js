// Shared core: isolated database, login, auth and reset
const { DatabaseSync } = require('node:sqlite');
const { randomUUID } = require('node:crypto');
const express = require('express');

module.exports = schema => {
  const lab = { router: express.Router() };
  lab.reset = () => { lab.db = new DatabaseSync(':memory:'); lab.db.exec('CREATE TABLE sessions(token TEXT PRIMARY KEY,uid INTEGER);' + schema); };
  lab.one = (q, ...a) => lab.db.prepare(q).get(...a);
  lab.all = (q, ...a) => lab.db.prepare(q).all(...a);
  lab.run = (q, ...a) => lab.db.prepare(q).run(...a);
  lab.fail = (res, code, error) => res.status(code).json({ error });
  lab.reset();
  lab.router.post('/login', (req, res) => {
    const u = lab.one('SELECT id FROM users WHERE email=? AND password=?', String(req.body?.email), String(req.body?.password));
    if (!u) return lab.fail(res, 401, 'Invalid credentials');
    const token = randomUUID();
    lab.run('INSERT INTO sessions VALUES(?,?)', token, u.id);
    res.json({ token });
  });
  lab.router.use((req, res, next) => {
    req.user = lab.one('SELECT u.id,u.role FROM sessions s JOIN users u ON u.id=s.uid WHERE token=?', (req.get('authorization') || '').replace('Bearer ', ''));
    return req.user ? next() : lab.fail(res, 401, 'Sign in first');
  });
  return lab;
};
