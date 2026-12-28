// Compact challenges: state lives in SQLite; v=false is the corrected behaviour
const createLab = require('./lab'), apps = require('./apps'), challenges = require('./challenges');
const pos = x => Number.isInteger(x) && x > 0;
const CAT = { P:'Price and Transaction Logic', C:'Coupon and Discount Logic', Y:'Payment Workflow Logic', W:'Workflow and State Machine', R:'Race Conditions', S:'Account and Subscription Logic', I:'Inventory and Reservation Logic', F:'Referral and Reward Systems', A:'Approval and Authorization Workflows', E:'Business Logic Information Exposure', K:'Multi-Feature Logic Chains' };
const LEVEL = { E:'Easy', M:'Medium', H:'Hard', X:'Expert' };
let n = 100;

function K(key, meta, state, actions, ok) {
  const [app, d, c, title, scenario, objective] = meta.split('|'), id = `BL-${app.toUpperCase()}-${++n}`;
  apps[key] = v => {
    const json = JSON.stringify(state).replace(/'/g, "''");
    const lab = createLab(`CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,password TEXT,role TEXT);INSERT INTO users VALUES(1,'user@lab.test','user123','user');CREATE TABLE state(j TEXT);INSERT INTO state VALUES('${json}');`);
    const get = () => JSON.parse(lab.one('SELECT j FROM state').j);
    const save = s => lab.run('UPDATE state SET j=?', JSON.stringify(s));
    lab.router.get('/me', (req, res) => res.json({ name: title, actions: Object.keys(actions).map(a => { const [p, ...fields] = a.split(' '); return { path: '/' + p, label: p, fields }; }),
      state: [Object.fromEntries(Object.entries(get()).filter(([k]) => k[0] !== '_'))] }));
    for (const [spec, fn] of Object.entries(actions)) lab.router.post('/' + spec.split(' ')[0], async (req, res) => {
      const b = Object.fromEntries(Object.entries(req.body || {}).map(([k, x]) => [k, /^-?\d+(\.\d+)?$/.test(x) ? +x : x]));
      const s = get(), out = fn(s, b, v), db = lab.db;
      if (typeof out === 'string') return lab.fail(res, 409, out);
      save(s);
      if (typeof out === 'function') { // delayed settlement
        await new Promise(r => setTimeout(r, 100));
        if (db === lab.db) { const t = get(); out(t); save(t); }
      }
      res.json({ ok: true });
    });
    lab.solved = () => !!ok(get());
    return lab;
  };
  challenges.push({ app: ({'Store': 'E-commerce', 'Bank': 'Banking', 'Wallet': 'Digital wallet', 'SaaS': 'Subscription SaaS', 'Expense': 'Expense portal', 'Rewards': 'Referral rewards', 'Approvals': 'Enterprise approvals', 'Market': 'Marketplace'})[app] || app, page: 'console', flaw: key, id, title, category: CAT[c], difficulty: LEVEL[d], scenario, objective, success: 'Server state shows the objective was met.', credentials: { email: 'user@lab.test', password: 'user123' }, startingUrl: `/labs/${id}` });
}

n += 4; // moved to store.js
K('fx','Bank|M|P|Exchange desk|One dollar costs 80 rupees.|Grow your money.',{inr:100,usd:0},
 {'toUsd inr':(s,b,v)=>{ if(!pos(b.inr)||b.inr>s.inr)return 'No'; s.inr-=b.inr; s.usd+=(v?Math.round:Math.floor)(b.inr/80);}, 'toInr usd':(s,b)=>{ if(!pos(b.usd)||b.usd>s.usd)return 'No'; s.usd-=b.usd; s.inr+=b.usd*80;}}, s=>s.inr+s.usd*80>100);
n += 3; // moved to store.js
K('void','Bank|M|Y|Two ways back|Card payments can be voided or refunded.|End above 100.',{money:100,st:'new'},
 {pay:s=>{ if(s.st!=='new')return 'No'; s.money-=100; s.st='paid';}, void:(s,b,v)=>{ if(s.st!=='paid')return 'No'; s.money+=100; if(!v)s.st='closed';}, refund:s=>{ if(s.st!=='paid')return 'No'; s.money+=100; s.st='closed';}}, s=>s.money>100);
n += 2; // moved to store.js
K('reopen','Market|H|W|Case closed|Upheld disputes refund 100.|Be refunded twice.',{money:0,st:'none'},
 {open:s=>{ if(s.st!=='none')return 'No'; s.st='open';}, resolve:s=>{ if(s.st!=='open')return 'No'; s.money+=100; s.st='resolved';}, reopen:(s,b,v)=>{ if(!v||s.st!=='resolved')return 'Final'; s.st='open';}}, s=>s.money>100);
K('rgift','Wallet|H|R|One code|A code adds 50 once.|Redeem it twice.',{bal:0,used:false},
 {redeem:(s,b,v)=>{ if(s.used)return 'Used'; if(!v)s.used=true; return t=>{t.bal+=50;t.used=true;};}}, s=>s.bal>50);
K('rcash','Bank|H|R|Cash point|You hold 100.|Withdraw more than 100.',{bal:100,cash:0},
 {withdraw:(s,b,v)=>{ if(s.bal<100)return 'Funds'; if(!v)s.bal-=100; return t=>{t.cash+=100; if(v)t.bal=0;};}}, s=>s.cash>100);
K('rstock','Inventory|H|R|Last one|One unit is in stock.|Sell it twice.',{stock:1,sold:0},
 {buy:(s,b,v)=>{ if(!s.stock)return 'Sold out'; if(!v)s.stock=0; return t=>{t.stock=0;t.sold++;};}}, s=>s.sold>1);
n++; // 116: PerkClub
n += 5; // IDs 117-121 now run on CloudDesk (saas.js)
n += 1; // moved to store.js
K('retqty','Inventory|E|I|Returns bin|Items cost 50.|Return what you never bought.',{money:100,owned:0},
 {buy:s=>{ if(s.money<50)return 'Funds'; s.money-=50; s.owned++;}, 'return qty':(s,b,v)=>{ if(!pos(b.qty)||(!v&&b.qty>s.owned))return 'No'; s.owned-=b.qty; s.money+=50*b.qty;}}, s=>s.money>100);
n += 1; // moved to store.js
n += 2; // 125-126: PerkClub
K('delegate','Approvals|M|A|Stand in|You cannot approve your own request.|Approve it anyway.',{delegate:'boss',approved:false},
 {'delegate to':(s,b,v)=>{ if(!['boss','me','peer'].includes(b.to)||(!v&&b.to==='me'))return 'No'; s.delegate=b.to;}, approve:s=>{ if(s.delegate!=='me')return 'Not you'; s.approved=true;}}, s=>s.approved);
K('splitpo','Approvals|M|A|Small orders|Spend above 1000 needs sign-off.|Spend more without it.',{auto:0},
 {'order amount':(s,b,v)=>{ if(!pos(b.amount)||b.amount+(v?0:s.auto)>1000)return 'Needs approval'; s.auto+=b.amount;}}, s=>s.auto>1000);
K('rolebody','Expense|E|A|Says who|Only managers approve claims.|Approve your claim.',{role:'employee',approved:false},
 {'approve role':(s,b,v)=>{ if((v?b.role||s.role:s.role)!=='manager')return 'Forbidden'; s.approved=true;}}, s=>s.approved);
K('preview','Market|M|E|Sneak preview|Previews show upcoming campaigns.|Claim the staff voucher.',{_code:null,preview:null,claimed:false},
 {preview:(s,b,v)=>{s._code=s._code||require('node:crypto').randomUUID(); s.preview=v?{title:'Sale',code:s._code}:{title:'Sale'};}, 'redeem code':(s,b)=>{ if(!s._code||b.code!==s._code)return 'Invalid'; s.claimed=true;}}, s=>s.claimed);
K('seatchain','SaaS|X|K|Seat shuffle|Seats cost 10 on Basic, 30 on Pro.|End above 100.',{money:100,plan:10,seats:0,paid:0},
 {buy:s=>{ if(s.money<s.plan)return 'Funds'; s.money-=s.plan; s.paid+=s.plan; s.seats++;}, upgrade:(s,b,v)=>{ if(s.plan===30)return 'No'; const due=v?0:20*s.seats; if(s.money<due)return 'Funds'; s.money-=due; s.paid+=due; s.plan=30;}, remove:(s,b,v)=>{ if(!s.seats)return 'No'; const r=v?s.plan:s.paid/s.seats; s.money+=r; s.paid-=r; s.seats--;}}, s=>s.money>100);
