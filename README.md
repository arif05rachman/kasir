# AKA — Kasir rumah makan

Aplikasi web untuk tablet Android dengan database SQLite terpusat. Menu, transaksi, stok menu jadi, pembayaran manual, antrean cetak, kas harian, dan hak akses dikelola dari satu server.

## Menjalankan

Prasyarat: **Node.js 24**. Aplikasi menggunakan modul bawaan Node dan tidak memerlukan database terpisah atau paket npm tambahan.

```sh
npm start
```

Buka `http://localhost:3000` pada komputer server. Pada penggunaan pertama, buat akun pemilik/superadmin melalui layar penyiapan. Tidak ada kata sandi bawaan. Simpan kata sandi pemilik dengan aman.

Untuk akses tablet dalam jaringan lokal:

```sh
HOST=0.0.0.0 PORT=3000 npm start
```

Buka alamat IP komputer server pada tablet, misalnya `http://192.168.1.10:3000`. Tablet dan komputer harus dapat saling terhubung; firewall harus mengizinkan port yang dipakai. Jangan meneruskan port ini langsung ke internet. Untuk penggunaan operasional, sediakan domain internal dan HTTPS melalui reverse proxy, koneksi jaringan stabil, serta komputer server yang tetap menyala. HTTPS melindungi kredensial dan cookie selama perjalanan di jaringan. Konfigurasi `HOST`, `PORT`, dan `DB_PATH` tersedia melalui environment server.

## Penyiapan superadmin

1. Atur identitas usaha, zona waktu, awal hari operasional, pajak, biaya layanan, pembulatan, dan kebijakan penutupan kas.
2. Buat atau sesuaikan printer kasir dan dapur. Data awal adalah konfigurasi contoh yang harus diperiksa.
3. Atur tenan, prefix antrean, tujuan printer dapur, kategori, menu, serta pelacakan stok.
4. Atur pilihan kuah dan level pedas Seblak. Menu Seblak harus memakai harga manual dan mewajibkan kedua pilihan tersebut.
5. Buat role beserta izin, lalu akun kasir yang terhubung ke tepat satu tenan beserta printer struknya. Gunakan satu akun per kasir; beberapa kasir boleh berbagi tenan. Akun pencetak (izin `print`) boleh memiliki beberapa tenan, dikonfigurasi melalui API. Tempat duduk diisi bebas oleh kasir saat memesan.
6. Catat stok masuk. Sesi kas terbuka otomatis (modal Rp0) saat kasir membuat pesanan pertama; buka kas manual bila ingin mencatat modal awal, dan ubah modal lewat **Ubah modal**. Sesi yang lewat hari ditutup otomatis dan uang fisiknya dihitung kemudian lewat tombol **Hitung**.

Kasir hanya dapat mengelola transaksi sendiri dan menu yang diizinkan. Satu transaksi berisi menu dari satu tenan. Bacirat dan Seblak menggunakan tenan dan prefix yang sama. Pembayaran cash, QRIS, dan transfer dikonfirmasi manual; aplikasi tidak terhubung dengan penyedia pembayaran.

## Cetak dari Android

Mode **browser** membuka dokumen struk/tiket untuk dicetak melalui dialog sistem. Android tetap memerlukan layanan cetak/driver yang mendukung printer tersebut. Membuka dokumen atau mengirim pekerjaan bukan bukti kertas sudah tercetak. Cetak browser juga tidak dapat memilih lima printer secara otomatis tanpa dukungan perangkat/perantara.

Mode **bridge** menyediakan antrean untuk penghubung printer. Penghubung opsional `tools/print-worker.mjs` mengambil pekerjaan dari server lalu mengirim format ESC/POS sederhana ke printer LAN melalui port TCP (umumnya 9100). Jalankan pada komputer yang dapat menjangkau printer:

```sh
AKA_URL=http://127.0.0.1:3000 \
AKA_PRINT_USERNAME=akun-pencetak \
AKA_PRINT_PASSWORD='kata-sandi-akun' \
AKA_PRINTER_ROUTES='{"id-printer":{"host":"192.168.1.50","port":9100}}' \
node tools/print-worker.mjs
```

Atur koneksi printer ke `bridge` dan alamat IP privat beserta port melalui **Manajemen → Printer**, misalnya `192.168.1.50:9100`. Variabel `AKA_PRINTER_ROUTES` opsional: hapus baris tersebut agar penghubung mengikuti alamat dari superadmin. Jika digunakan, route environment mengesampingkan alamat aplikasi berdasarkan ID printer. Alamat dari aplikasi dibatasi ke IPv4 jaringan privat; konfigurasi environment harus dikelola operator server.

Jangan menyimpan kredensial di source control. Buat akun khusus dengan role berizin `print` dan cakupan tenan yang diperlukan; akun ini dapat membaca antrean cetak lintas kasir untuk pengiriman printer. Jangan gunakan akun kasir biasa untuk spooler terpusat. Jalankan satu penghubung untuk satu kumpulan printer, agar pekerjaan tidak terkirim ganda. Encoding sederhana dapat mengganti karakter non-ASCII dengan `?`.

**Belum diverifikasi dengan printer fisik.** Uji model printer, Android, layanan cetak, lebar kertas, pemotong kertas, jaringan, dan tiket tambahan/batal sebelum dipakai operasional. Status `sent` berarti telah dikirim, bukan konfirmasi cetak fisik. Jika koneksi terputus setelah sebagian data terkirim, periksa kertas sebelum mencoba ulang. Cetak ulang diberi penanda agar dapur tidak memasak ulang.

## Data dan backup

Default database berada di `data/aka.sqlite`. Database berisi data usaha dan hash kata sandi; perlakukan sebagai data sensitif. Jangan menyalin database aktif secara sembarang karena transaksi dapat berada dalam file WAL.

Backup online yang konsisten dapat dibuat saat server aktif:

```sh
node tools/backup.mjs
# atau tujuan tertentu
node tools/backup.mjs backups/aka-harian.sqlite
```

Script memakai API backup SQLite, memeriksa integritas, memberi izin file `600`, dan menolak menimpa file tujuan yang sudah ada. `DB_PATH` menentukan database sumber bila memakai lokasi khusus. Backup tetap memuat hash autentikasi dan data sensitif; simpan terenkripsi dengan akses terbatas. Penjadwalan dan rotasi backup dilakukan pada host.

Untuk memulihkan backup: hentikan server dan penghubung printer; pindahkan database lama beserta file `-wal`/`-shm` ke lokasi terpisah, lalu salin backup ke lokasi `DB_PATH`. Jangan mencampur backup dengan WAL lama. Jalankan server dan verifikasi login, transaksi, stok, serta kas sebelum mengaktifkan spooler.

Alternatif backup saat server berhenti:

1. Hentikan penghubung printer dan hentikan server secara normal.
2. Salin seluruh direktori `data/`, termasuk file SQLite, WAL, dan SHM jika masih ada, ke penyimpanan backup yang terlindungi.
3. Jalankan kembali server, kemudian penghubung printer.
4. Uji pemulihan pada direktori/port terpisah secara berkala. Untuk pemulihan, hentikan server dan pulihkan direktori data sebelum menjalankannya kembali.

Backup tidak otomatis mengirim ulang kertas yang telah dicetak. Setelah pemulihan, periksa antrean dan kondisi fisik sebelum mengaktifkan penghubung.

## Pemeriksaan

```sh
npm test
```

Tes integrasi menjalankan server di port sementara dengan database sementara, tanpa menyentuh data operasional. Cakupan meliputi setup, pembatasan akses, Seblak, stok, idempotensi pesanan/pembayaran, tambahan, pembatalan/refund, kas, dokumen cetak, CSV, dan penolakan origin asing.

## Batas operasional

Aplikasi memerlukan koneksi ke server dan tidak menyediakan mode offline/PWA. Integrasi pembayaran otomatis, stok topping/bahan baku, laporan laba berbasis modal bahan, dan konfirmasi printer fisik berada di luar versi ini. Deployment internet, sertifikat HTTPS, backup terjadwal, monitoring server, serta pembelian printer harus disiapkan sebelum peluncuran produksi. Catatan implementasi ada di `docs/IMPLEMENTATION.md`.
