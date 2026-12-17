// node uji.js <label> : uji semua endpoint saat kondisi shard saat ini
const crypto = require('crypto');
const sh = i => parseInt(crypto.createHash('md5').update(String(i)).digest('hex').slice(0, 8), 16) % 3;
const ids = [...Array(100)].map((_, i) => i + 1), on = s => ids.filter(i => sh(i) === s);
const [a, b] = on(0), c = on(1)[0], d = on(2)[0];
const tests = [['GET', `/customers/${a}`], ['GET', `/customers/${d}`], ['GET', '/customers'], ['GET', '/total-balance'], ['GET', '/products'],
  ['POST', '/products', { id: 1000 + Math.floor(Math.random() * 1e6), name: 'Uji', price: 1 }],
  ['POST', '/transfer', { from: a, to: b, amount: 1 }], ['POST', '/transfer', { from: a, to: c, amount: 1 }], ['POST', '/transfer', { from: a, to: d, amount: 1 }]];
(async () => {
  const out = [];
  for (const [method, path, body] of tests) {
    const t = Date.now(), r = await fetch('http://localhost:3000' + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    await r.text();
    const name = path === '/transfer' ? `transfer shard1→shard${sh(body.to) + 1}` : `${method} ${path}`;
    out.push([name, r.status, Date.now() - t]);
  }
  console.table(out);
  require('fs').writeFileSync(`hasil/uji-${process.argv[2] || 'x'}.json`, JSON.stringify(out));
})();
