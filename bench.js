const { spawn } = require('child_process'), autocannon = require('autocannon'), fs = require('fs');
(async () => {
  const out = [];
  for (const n of [1, 2, 3]) {
    const s = spawn('node', ['server.js'], { env: { ...process.env, SHARDS: n }, stdio: 'ignore' });
    await new Promise(r => setTimeout(r, 1500));
    await fetch('http://localhost:3000/seed', { method: 'POST' });
    for (const path of ['/customers/7', '/customers', '/products']) {
      const r = await autocannon({ url: 'http://localhost:3000' + path, connections: 20, duration: 15 });
      out.push({ n, path, rps: r.requests.average, avg: r.latency.average, p99: r.latency.p99, err: r.non2xx + r.errors });
      console.log(out.at(-1));
    }
    s.kill(); await new Promise(r => s.on('exit', r));
  }
  fs.writeFileSync('hasil/bench.json', JSON.stringify(out));
})();
