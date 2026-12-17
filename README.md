# REMAH: Toko Roti Terdistribusi

Node.js + 3 shard PostgreSQL (Docker Compose). Toko: http://localhost:3000, admin: http://localhost:3000/#admin

## Menjalankan
    docker compose up -d
    npm install
    npm start
Isi data lewat tombol "Isi ulang data awal" di halaman admin, atau `curl -X POST localhost:3000/seed` (menghapus semua data).

## Pemetaan terhadap soal
1. Tiga shard: `docker-compose.yml` (shard1-3).
2. Fragmentasi: `customers`, `accounts`, `orders` di-shard dengan MD5(customer_id) mod 3; `products` direplikasi ke semua shard. Justifikasi ada di laporan bagian 2.
3. Satu shard: `/customers/:id`. Scatter-gather: `/customers`. Agregasi lintas shard: `/total-balance`.
4. Transaksi lintas shard (2PC): `POST /transfer`.
5. Kegagalan node dan CAP/PACELC: lihat bawah dan laporan bagian 4-5.
6. Benchmark: lihat bawah.

## Uji kegagalan
- Node mati: `node uji.js normal`, `docker compose stop shard3`, `node uji.js mati`, `docker compose start shard3`
- Crash koordinator (CMD Windows): `set CRASH=after_prepare` (atau `after_decision`), `npm start`, kirim transfer lintas shard, lalu `set CRASH=` dan `npm start`

## Benchmark
Perbandingan 1, 2, 3 shard (server harus mati dulu; 20 koneksi, 15 detik; hasil di `hasil/bench.json`):

    npm run bench

Perintah manual saat server 3 shard berjalan:

    npx autocannon -c 20 -d 15 http://localhost:3000/customers/7
    npx autocannon -c 20 -d 15 http://localhost:3000/customers
    npx autocannon -c 20 -d 15 http://localhost:3000/products
