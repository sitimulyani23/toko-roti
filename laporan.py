import json
from reportlab.platypus import *
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib import colors
from reportlab.lib.units import cm
S=getSampleStyleSheet(); st=[]
H=lambda t:st.append(Paragraph(t,S['Heading2']))
P=lambda t:st.append(Paragraph(t,S['BodyText']))
def T(rows,w):
    t=Table([[Paragraph(str(c),S['BodyText']) for c in r] for r in rows],colWidths=[x*cm for x in w],repeatRows=1)
    t.setStyle(TableStyle([('GRID',(0,0),(-1,-1),.5,colors.grey),('BACKGROUND',(0,0),(-1,0),colors.lightgrey),('VALIGN',(0,0),(-1,-1),'TOP')])); st.extend([t,Spacer(1,8)])
L=lambda f:json.load(open('hasil/'+f))
st.append(Paragraph('Proyek Akhir DDBMS: REMAH, Toko Roti Terdistribusi',S['Title']))
P('Nama: ____________ &nbsp; NIM: ____________<br/>Repositori: ____________<br/>Video YouTube: ____________')
H('1. Tujuan dan arsitektur')
P('Membangun aplikasi e-commerce (pelanggan, saldo, pesanan, produk) di atas 3 shard PostgreSQL 16. Alur: browser → API Express (query router, koordinator 2PC, global catalog berupa fungsi hash) → shard1, shard2, shard3 (DBMS lokal, port 5433-5435).')
P('<b>Lingkungan uji:</b> benchmark (bagian 6) dijalankan di laptop Windows dengan PostgreSQL dari Docker Compose. Uji transaksi, crash, dan node mati (bagian 4-5) dijalankan pada 3 cluster PostgreSQL native di satu mesin Linux (1 CPU, RAM 3 GB), bukan kontainer.')
H('2. Fragmentasi dan alokasi')
T([['Tabel','Strategi','Justifikasi'],['customers','Hash pada id','Kunci akses utama, sebaran merata'],['accounts, orders','Co-located pada customer_id','JOIN dan transaksi pesanan cukup lokal'],['products','Replikasi penuh','Kecil, sering dibaca dan di-JOIN, jarang ditulis']],[3.5,4.5,8])
P('Shard = 32 bit pertama MD5(id) mod N. Sebaran 100 pelanggan: 36 / 34 / 30. Completeness, disjointness, dan reconstruction dijaga oleh router (satu id selalu ke satu shard; gabungan semua shard membentuk tabel utuh).')
H('3. Query terdistribusi')
P('GET /customers/:id menyentuh satu shard. GET /customers melakukan scatter-gather lalu pengurutan di aplikasi. GET /total-balance adalah agregasi: SUM di tiap shard (map), dijumlahkan di aplikasi (reduce). Hasil: 100000 (36000 + 34000 + 30000). Agregasi ini bukan snapshot global, sehingga dapat membaca keadaan di tengah transfer.')
H('4. Transaksi 2PC dan penanganan kegagalan')
P('Fase 1: tiap partisipan BEGIN, UPDATE, PREPARE TRANSACTION. Jika ada yang gagal, semua di-ROLLBACK. Keputusan COMMIT ditulis ke tx.log dengan fsync sebelum fase 2. Recovery (saat start dan tiap 5 detik) melakukan COMMIT bila gid tercatat, selain itu ROLLBACK (presumed abort). lock_timeout 3 detik mencegah permintaan menunggu tanpa batas.')
T([['Skenario (transfer 250, pelanggan 3 ke 2)','Prepared tersisa saat crash','Saldo setelah recovery','Total'],['Crash setelah prepare','shard1 dan shard3','1000 / 1000 (batal)','100000'],['Crash setelah keputusan','shard1 dan shard3','750 / 1250 (commit)','100000'],['Transfer 5000 (saldo kurang)','tidak ada','tidak berubah: 750 / 1250','100000']],[5.5,4,4.5,2])
H('5. Kegagalan node (shard3 dimatikan)')
n,m,r=L('uji-normal.json'),L('uji-mati.json'),L('uji-pulih.json')
cls=['PC/EC','PC/EC','PC/EC','PC/EC','PA/EL (AP)','PC/EC','PC/EC','PC/EC','PC/EC']
T([['Operasi','Normal','Mati','Pulih','PACELC']]+[[a[0],f'{a[1]}, {a[2]} ms',f'{b[1]}, {b[2]} ms',f'{c[1]}, {c[2]} ms',k] for a,b,c,k in zip(n,m,r,cls)],[6,2.6,2.6,2.6,2.2])
P('<b>Analisis.</b> Data yang di-shard tidak bereplika: operasi yang membutuhkan shard3 menjawab 503, memilih konsistensi daripada jawaban parsial. Operasi pada shard yang hidup tetap berjalan. GET /products tetap tersedia lewat failover (AP). Penulisan produk harus sukses di semua replika (CP), sehingga replika tidak menyimpang akibat node mati; namun selama fase commit atau in-doubt, pembacaan antarreplika dapat berbeda sesaat. Dalam kondisi normal, penulisan membayar latensi 2PC demi konsistensi (EC), pembacaan produk memilih satu replika (EL). Sistem pulih tanpa restart API.')
st.append(PageBreak()); H('6. Benchmark (autocannon, 20 koneksi, 15 detik)')
b=L('bench.json')
T([['Shard','Endpoint','Req/detik','Latensi rata-rata (ms)','p99 (ms)','Galat']]+[[x['n'],x['path'],f"{x['rps']:.0f}",x['avg'],x['p99'],x['err']] for x in b],[1.5,4,2.5,3.5,2,2])
P('<b>Analisis.</b> /customers turun dari sekitar 713 (1 shard) menjadi 536 (2) dan 443 req/detik (3), sesuai dengan pola scatter-gather: tiap permintaan dikirim ke semua shard lalu digabung dan diurutkan. /customers/7 (676, 479, 520) juga turun walaupun hanya menyentuh satu shard; penyebabnya tidak diukur. /products naik dari 1067 menjadi 1121 dan 1252 req/detik (sekitar 17%), kemungkinan karena beban baca terbagi ke replika. Semua komponen berbagi satu laptop dan tiap skenario hanya dijalankan sekali, sehingga selisih kecil dapat berupa variasi pengukuran.')
H('7. Jawaban singkat, keterbatasan, dan kesimpulan')
P('2PC bersifat blocking: partisipan yang sudah prepare menahan lock sampai keputusan diterima. Keterbatasan: koordinator dan tx.log merupakan titik kegagalan tunggal (hanya boleh satu instance API); shard belum bereplika; hash mod N membuat penambahan shard memindahkan banyak data; endpoint /seed tanpa autentikasi (khusus praktikum).')
P('<b>Kesimpulan.</b> Hash sharding menyebar data cukup merata, 2PC dengan log keputusan menjaga total saldo pada dua titik crash yang diuji, dan replikasi membuat katalog tetap terbaca saat satu node mati. Biayanya terlihat pada scatter-gather dan pada ketersediaan penulisan.')
SimpleDocTemplate('Laporan_Proyek_DDBMS.pdf',topMargin=1.5*cm,bottomMargin=1.5*cm,leftMargin=2*cm,rightMargin=2*cm).build(st)
