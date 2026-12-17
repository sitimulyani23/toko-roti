const express = require('express'), { Pool } = require('pg'), crypto = require('crypto'), fs = require('fs');
const N = Number(process.env.SHARDS || 3), LOG = __dirname + '/tx.log';
const shards = Array.from({ length: N }, (_, i) => {
  const p = new Pool({ host: 'localhost', port: 5433 + i, user: 'postgres', password: 'secret', database: 'shop',
    connectionTimeoutMillis: 2000, options: '-c lock_timeout=3000' });
  p.on('error', () => {}); // koneksi idle putus saat shard mati
  return p;
});
const shardOf = id => parseInt(crypto.createHash('md5').update(String(id)).digest('hex').slice(0, 8), 16) % N;
const active = new Set();
const fail = (status, msg) => Object.assign(new Error(msg), { status });

function logCommit(gid) { // keputusan harus tahan crash SEBELUM fase 2
  const fd = fs.openSync(LOG, 'a'); fs.writeSync(fd, gid + '\n'); fs.fsyncSync(fd); fs.closeSync(fd);
}
async function twoPC(parts) { // parts: [{shard, work(client)}]
  const gid = 'tx_' + crypto.randomUUID(), open = [];
  active.add(gid);
  try {
    try { // fase 1: prepare
      for (const [n, p] of parts.entries()) {
        const c = await shards[p.shard].connect(), t = { c, shard: p.shard, id: `${gid}_${n}` };
        open.push(t);
        await c.query('BEGIN'); await p.work(c);
        await c.query(`PREPARE TRANSACTION '${t.id}'`); t.prepared = true;
      }
    } catch (e) {
      for (const t of open) await t.c.query(t.prepared ? `ROLLBACK PREPARED '${t.id}'` : 'ROLLBACK').catch(() => {});
      throw e;
    }
    if (process.env.CRASH === 'after_prepare') process.exit(1);
    logCommit(gid);
    if (process.env.CRASH === 'after_decision') process.exit(1);
    let pending = false; // fase 2: commit
    for (const t of open) await t.c.query(`COMMIT PREPARED '${t.id}'`).catch(() => { pending = true; });
    return { gid, status: pending ? 'committed (menunggu recovery)' : 'committed' };
  } finally { open.forEach(t => t.c.release()); active.delete(gid); }
}
async function recover() { // presumed abort
  const done = new Set(fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n') : []);
  for (const db of shards) {
    try {
      const { rows } = await db.query("SELECT gid FROM pg_prepared_xacts WHERE gid LIKE 'tx\\_%' AND database=current_database()");
      for (const { gid } of rows) {
        const base = gid.slice(0, gid.lastIndexOf('_'));
        if (active.has(base)) continue;
        const act = done.has(base) ? 'COMMIT' : 'ROLLBACK';
        await db.query(`${act} PREPARED '${gid}'`); console.log('recovery', act, gid);
      }
    } catch (e) { /* shard mati: coba lagi nanti */ }
  }
}

const app = express(); app.use(express.json()); app.use(express.static(__dirname + '/public'));
const h = f => (req, res) => f(req, res).catch(e =>
  res.status(e.status || (e.code === '23505' ? 409 : e.code?.startsWith('23') ? 400 : 503)).json({ error: e.message }));
const all = sql => Promise.all(shards.map(db => db.query(sql).then(r => r.rows)));
const int = v => { if (!Number.isInteger(v) || v <= 0) throw fail(400, 'harus bilangan bulat positif'); return v; };

app.get('/health', async (req, res) => res.json(await Promise.all(shards.map((db, i) =>
  Promise.race([db.query('SELECT 1').then(() => true, () => false), new Promise(r => setTimeout(r, 2000, false))])
    .then(up => ({ shard: i + 1, up }))))));
app.get('/orders', async (req, res) => { // scatter-gather semua transaksi
  try {
    const all = await Promise.all(shards.map(async (db, i) => (await db.query(
      'SELECT o.id,o.customer_id,p.name,o.qty,p.price*o.qty AS total FROM orders o JOIN products p ON p.id=o.product_id')).rows.map(o => ({ ...o, total: Number(o.total), shard: i + 1 }))));
    res.json(all.flat().sort((a, b) => a.shard - b.shard || b.id - a.id));
  } catch (e) { res.status(503).json({ error: 'Shard tidak dapat diakses (' + (e.code || e.message) + ')' }); }
});
app.post('/seed', h(async (req, res) => {
  for (const db of shards) await db.query(`TRUNCATE orders,accounts,customers,products RESTART IDENTITY;
    INSERT INTO products VALUES (1,'Roti Sourdough',45000),(2,'Croissant Mentega',25000),(3,'Donat Cokelat',12000),(4,'Roti Sobek Keju',32000),(5,'Cinnamon Roll',22000),(6,'Baguette',28000),(7,'Bagel Wijen',18000),(8,'Muffin Blueberry',20000),(9,'Brownies Panggang',35000),(10,'Cheesecake Slice',38000),(11,'Roti Cokelat Lumer',14000),(12,'Pretzel Asin',16000)`);
  for (let i = 1; i <= 100; i++) {
    const db = shards[shardOf(i)];
    await db.query('INSERT INTO customers VALUES ($1,$2,$3)', [i, 'User' + i, i % 2 ? 'Jawa' : 'Sumatera']);
    await db.query('INSERT INTO accounts VALUES ($1,1000)', [i]);
  }
  res.json({ ok: true });
}));
app.get('/customers/:id', h(async (req, res) => {
  const id = int(Number(req.params.id)), s = shardOf(id), db = shards[s];
  const c = (await db.query('SELECT c.*,a.balance FROM customers c JOIN accounts a ON a.customer_id=c.id WHERE c.id=$1', [id])).rows[0];
  if (!c) throw fail(404, 'tidak ada');
  const o = await db.query('SELECT o.id,p.name,o.qty,p.price*o.qty AS total FROM orders o JOIN products p ON p.id=o.product_id WHERE customer_id=$1', [id]);
  res.json({ shard: s + 1, ...c, orders: o.rows });
}));
app.get('/customers', h(async (req, res) =>
  res.json((await all('SELECT c.*,a.balance FROM customers c JOIN accounts a ON a.customer_id=c.id')).flat().sort((a, b) => a.id - b.id))));
app.get('/stats', h(async (req, res) =>
  res.json((await all('SELECT count(*)::int n FROM customers')).map((r, i) => ({ shard: i + 1, customers: r[0].n })))));
app.get('/total-balance', h(async (req, res) => {
  const per = (await all('SELECT COALESCE(SUM(balance),0) s FROM accounts')).map(r => Number(r[0].s));
  res.json({ total: per.reduce((a, b) => a + b, 0), per_shard: per });
}));
app.get('/products', h(async (req, res) => { // failover antarreplika
  for (const db of [...shards].sort(() => Math.random() - 0.5)) {
    try { return res.json((await db.query('SELECT * FROM products ORDER BY id')).rows); } catch (e) {}
  }
  throw fail(503, 'semua replika mati');
}));
app.post('/products', h(async (req, res) => {
  const { id, name, price } = req.body;
  res.status(201).json(await twoPC(shards.map((_, s) => ({ shard: s,
    work: c => c.query('INSERT INTO products VALUES ($1,$2,$3)', [int(id), name, int(price)]) }))));
}));
app.post('/orders', h(async (req, res) => {
  const { customer_id, product_id, qty } = req.body;
  await shards[shardOf(int(customer_id))].query('INSERT INTO orders(customer_id,product_id,qty) VALUES ($1,$2,$3)', [customer_id, int(product_id), int(qty)]);
  res.status(201).json({ shard: shardOf(customer_id) + 1 });
}));
app.post('/transfer', h(async (req, res) => {
  const from = int(req.body.from), to = int(req.body.to), amount = int(req.body.amount);
  if (from === to) throw fail(400, 'akun harus berbeda');
  const move = async (c, id, d) => {
    const r = await c.query('UPDATE accounts SET balance=balance+$1 WHERE customer_id=$2 AND balance+$1>=0', [d, id]);
    if (!r.rowCount) throw fail(409, 'saldo kurang atau akun tidak ada');
  };
  const ops = [[from, -amount], [to, amount]].sort((a, b) => a[0] - b[0]);
  const a = shardOf(from), b = shardOf(to);
  const parts = a === b
    ? [{ shard: a, work: async c => { for (const [id, d] of ops) await move(c, id, d); } }]
    : ops.map(([id, d]) => ({ shard: shardOf(id), work: c => move(c, id, d) }));
  res.json({ from_shard: a + 1, to_shard: b + 1, ...(await twoPC(parts)) });
}));
recover().then(() => { setInterval(recover, 5000); app.listen(3000, () => console.log(`http://localhost:3000 (${N} shard)`)); });
