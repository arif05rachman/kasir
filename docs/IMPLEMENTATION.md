# Catatan implementasi

## Ruang lingkup

Implementasi menggunakan Node.js 24, HTTP server bawaan, SQLite, serta HTML/CSS/JavaScript tanpa dependensi runtime tambahan. Data disimpan di server sehingga tablet kasir berbagi stok dan transaksi terpusat.

Penyimpanan versi awal memakai satu dokumen state JSON di satu baris SQLite, dengan transaksi `BEGIN IMMEDIATE`. Ini memberikan commit atomik pada satu server, tetapi belum berupa skema tabel relasional ternormalisasi. Setiap operasi membaca/menulis state lengkap; riwayat, sesi, dan kunci idempotensi bertambah seiring penggunaan. Jalankan satu instance server, pantau ukuran database dan waktu respons, lalu migrasikan ke tabel terindeks/retensi sebelum volume besar atau banyak cabang. Belum dilakukan uji beban atau klaim kapasitas produksi.

Fitur ditujukan untuk satu rumah makan dengan tenan yang dapat dikonfigurasi. Role, izin tindakan, cakupan kategori/tenan, prefix antrean, pengaturan cetak per tenan, pengguna, menu, pilihan Seblak, pajak/layanan, dan hari operasional dikelola superadmin. Transaksi tetap milik kasir pembuatnya.

## Penerimaan operasional

Sebelum pemakaian nyata, jalankan skenario berikut dengan tiga akun kasir dan perangkat yang akan dipakai:

- Pesanan masing-masing tenan menghasilkan nomor antrean dan pengaturan cetak (lebar kertas, pemotong) yang benar.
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

Setiap tenan memiliki satu printer thermal Bluetooth di tablet kasir untuk tiket dapur dan struk. Server menyusun byte ESC/POS (`server/escpos.mjs`, 32 kolom untuk 58 mm, 48 kolom untuk 80 mm, ASCII saja, pemotong GS V 66 0 bila aktif) dan tablet membukanya lewat tautan `rawbt:base64,...` ke aplikasi RawBT. Mode alternatif membuka dokumen HTML dan dialog cetak browser. Tidak ada bridge LAN atau printer dapur terpisah. Pembukaan tautan eksternal di Chrome memerlukan interaksi pengguna yang baru, sehingga tombol cetak manual selalu tersedia. Status terkirim berarti perintah diserahkan ke RawBT, bukan kertas sudah tercetak; belum diuji dengan printer fisik.

## Deployment

Belum ada deployment hosted yang dikonfigurasi. SQLite lokal membutuhkan runtime Node yang menetap; jangan mengunggah aplikasi ini sebagai situs statis. Untuk hosting jarak jauh, jalankan server Node dengan koneksi yang aman. Pemantauan, HTTPS, rotasi backup, dan uji perangkat tetap diperlukan.

## Pemeriksaan otomatis

Tiga tes Node mencakup alur operasional lengkap, isolasi kasir, penolakan cakupan akses kosong, harga Seblak, pembulatan dan snapshot tarif, diskon nominal, stok terakhir bersamaan, pengaturan cetak tenan, ESC/POS (tiket dapur tanpa harga, lebar 58 mm, pemotong), struk otomatis saat lunas, penolakan akses cetak lintas kasir, pembukaan ulang kas, koreksi transaksi selesai, backup SQLite saat WAL aktif. Pengujian ESC/POS memeriksa byte keluaran dan tidak menggantikan pengujian printer fisik. Dockerfile disediakan tetapi build Docker belum diuji.

## Pemeriksaan antarmuka

Browser diuji menggunakan database sementara yang terpisah dari data usaha: setup pemilik, buka kas, isi tempat duduk (teks bebas) dan pelanggan, Seblak harga manual/kuah/pedas/catatan, kirim pesanan, pembayaran tunai, serta penyelesaian transaksi. Identitas pesanan tetap tersimpan ketika menu ditambahkan. Laporan diperiksa pada viewport HP 390 × 844 tanpa overflow horizontal halaman; POS dan rincian transaksi diperiksa pada tablet 1024 × 768. Bukti transaksi uji tersedia di `transaksi-uji.jpg`. Ini merupakan simulasi browser, bukan pengujian perangkat Android fisik.

Pencetakan fisik lewat RawBT dan pemulihan setelah gangguan jaringan tetap memerlukan uji perangkat.
