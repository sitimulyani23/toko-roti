# Naskah video (±10 menit)
1. 0:00 Perkenalan (nama, NIM) dan tujuan: toko online dengan database terdistribusi.
2. 1:00 Arsitektur: Express sebagai router dan koordinator, 3 shard PostgreSQL. Tunjukkan `docker compose ps`.
3. 2:00 Desain data: customers/accounts/orders di-shard per ID pelanggan, products direplikasi. Klik "Isi data awal" dan "Sebaran".
4. 3:00 Query satu shard (cari pelanggan 3) vs scatter-gather (semua pelanggan, total saldo).
5. 4:30 Transfer 250 dari 3 ke 2 (beda shard); total saldo tetap 100000. Coba 5000 untuk menunjukkan penolakan.
6. 5:30 Crash: `CRASH=after_decision npm start`, transfer, tunjukkan `pg_prepared_xacts`, lalu `npm start` dan log recovery.
7. 7:00 `docker compose stop shard3`, jalankan `node uji.js mati`, jelaskan CAP/PACELC, lalu start lagi.
8. 8:30 Tampilkan tabel benchmark dan jelaskan mengapa /customers melambat.
9. 9:30 Keterbatasan dan kesimpulan.
