# Catatan implementasi

## Ruang lingkup

Implementasi menggunakan Node.js 24, HTTP server bawaan, SQLite, serta HTML/CSS/JavaScript tanpa dependensi runtime tambahan. Data disimpan di server sehingga tablet kasir berbagi stok dan transaksi terpusat.

Penyimpanan versi awal memakai satu dokumen state JSON di satu baris SQLite, dengan transaksi `BEGIN IMMEDIATE`. Ini memberikan commit atomik pada satu server, tetapi belum berupa skema tabel relasional ternormalisasi. Setiap operasi membaca/menulis state lengkap; riwayat, sesi, dan kunci idempotensi bertambah seiring penggunaan. Jalankan satu instance server, pantau ukuran database dan waktu respons, lalu migrasikan ke tabel terindeks/retensi sebelum volume besar atau banyak cabang. Belum dilakukan uji beban atau klaim kapasitas produksi.

Fitur ditujukan untuk satu rumah makan dengan tenan yang dapat dikonfigurasi. Role, izin tindakan, cakupan kategori/tenan, prefix antrean, tujuan printer, pengguna, menu, pilihan Seblak, pajak/layanan, dan hari operasional dikelola superadmin. Transaksi tetap milik kasir pembuatnya.

## Penerimaan operasional

Sebelum pemakaian nyata, jalankan skenario berikut dengan tiga akun kasir dan perangkat yang akan dipakai:

- Pesanan masing-masing tenan menghasilkan nomor antrean dan tujuan printer yang benar.
- Kasir tidak dapat membuka transaksi milik kasir lain atau membuat pesanan untuk tenan di luar akunnya; setiap kasir terhubung ke satu tenan.
- Seblak mencatat harga per porsi, kuah, dan level pedas, termasuk dua porsi dengan pilihan berbeda.
- Pembayaran awal dan tambahan menghasilkan sisa tagihan yang tepat; tiket tambahan hanya memuat item baru.
- Pembatalan/refund dilakukan role berwenang dan stok hanya kembali bila dipilih.
- Dua perangkat memesan stok terakhir bersamaan tanpa membuat stok negatif.
- Pengiriman berulang tidak membuat transaksi, pembayaran, atau stok ganda.
- Cetak gagal, cetak ulang, dan tiket batal dapat dibedakan secara fisik.
- Modal, kas masuk/keluar, cash, QRIS/transfer, refund, dan uang aktual cocok pada penutupan. Sesi kas terbuka otomatis saat pesanan pertama, dan sesi lintas hari ditutup otomatis lalu dihitung kemudian.
- Hari operasional dan reset antrean berjalan melewati batas waktu yang dikonfigurasi.
- Backup dapat dipulihkan pada server terpisah.

## Integrasi printer

Antrean dan dokumen cetak merupakan bagian aplikasi. Dialog cetak browser bergantung pada Android dan driver. Penghubung LAN opsional mengirim ESC/POS melalui TCP; dukungan model printer belum diuji. Status terkirim tidak berarti dapur menerima kertas. Tidak ada klaim dukungan Bluetooth/USB otomatis dari browser.

## Deployment

Belum ada deployment hosted yang dikonfigurasi. SQLite lokal dan penghubung TCP membutuhkan runtime Node yang menetap serta akses jaringan printer; jangan mengunggah aplikasi ini sebagai situs statis. Untuk hosting jarak jauh, jalankan server Node dan penghubung printer lokal dengan koneksi yang aman. Pemantauan, HTTPS, rotasi backup, dan uji perangkat tetap diperlukan.

## Pemeriksaan otomatis

Tiga tes Node mencakup alur operasional lengkap, isolasi kasir, penolakan cakupan akses kosong, harga Seblak, pembulatan dan snapshot tarif, diskon nominal, stok terakhir bersamaan, cetak lintas kasir lewat role printer yang dibatasi tenan, pembukaan ulang kas, koreksi transaksi selesai, backup SQLite saat WAL aktif, dan pengiriman ESC/POS ke printer TCP simulasi. Pengujian printer simulasi tidak menggantikan pengujian perangkat fisik. Dockerfile disediakan tetapi build Docker belum diuji.

## Pemeriksaan antarmuka

Browser diuji menggunakan database sementara yang terpisah dari data usaha: setup pemilik, buka kas, isi tempat duduk (teks bebas) dan pelanggan, Seblak harga manual/kuah/pedas/catatan, kirim pesanan, pembayaran tunai, serta penyelesaian transaksi. Identitas pesanan tetap tersimpan ketika menu ditambahkan. Laporan diperiksa pada viewport HP 390 × 844 tanpa overflow horizontal halaman; POS dan rincian transaksi diperiksa pada tablet 1024 × 768. Bukti transaksi uji tersedia di `transaksi-uji.jpg`. Ini merupakan simulasi browser, bukan pengujian perangkat Android fisik.

Alamat IPv4 privat printer dapat diatur superadmin pada Manajemen → Printer dan dibaca penghubung lokal. Route environment opsional dapat mengesampingkan pengaturan tersebut. Pencetakan fisik dan pemulihan setelah gangguan jaringan tetap memerlukan uji perangkat.
