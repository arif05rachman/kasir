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
2. Periksa pengaturan cetak tiap tenan (lebar kertas, cara cetak, pemotong, struk otomatis) pada Manajemen → Tenan. Data awal adalah konfigurasi contoh.
3. Atur tenan, prefix antrean, kategori, menu, serta pelacakan stok.
4. Atur pilihan kuah dan level pedas Seblak. Menu Seblak harus memakai harga manual dan mewajibkan kedua pilihan tersebut.
5. Buat role beserta izin, lalu akun kasir yang terhubung ke tepat satu tenan. Gunakan satu akun per kasir; beberapa kasir boleh berbagi tenan. Tempat duduk diisi bebas oleh kasir saat memesan.
6. Catat stok masuk. Sesi kas terbuka otomatis (modal Rp0) saat kasir membuat pesanan pertama; buka kas manual bila ingin mencatat modal awal, dan ubah modal lewat **Ubah modal**. Sesi yang lewat hari ditutup otomatis dan uang fisiknya dihitung kemudian lewat tombol **Hitung**.

Kasir hanya dapat mengelola transaksi sendiri dan menu yang diizinkan. Satu transaksi berisi menu dari satu tenan. Bacirat dan Seblak menggunakan tenan dan prefix yang sama. Pembayaran cash, QRIS, dan transfer dikonfirmasi manual; aplikasi tidak terhubung dengan penyedia pembayaran.

## Cetak dari Android (RawBT)

Setiap tenan memakai **satu printer thermal Bluetooth** di tablet kasirnya. Printer yang sama mencetak tiket dapur (dibawa ke dapur) dan struk pelanggan. Pencetakan berjalan lewat aplikasi **RawBT** di Android: aplikasi mengirim data ESC/POS dengan membuka tautan `rawbt:base64,...`, lalu RawBT meneruskannya ke printer.

Langkah penyiapan pada tiap tablet kasir:

1. Instal **RawBT** dari Play Store.
2. Pasangkan printer Bluetooth pada pengaturan Bluetooth Android.
3. Buka RawBT dan pilih printer tersebut sebagai printer bawaan.
4. Pada **Manajemen → Tenan** di AKA, atur lebar kertas (58 mm = 32 karakter, 80 mm = 48 karakter), pemotong otomatis, dan cetak struk otomatis setelah lunas. Cara cetak: **RawBT (Bluetooth)** atau **Dialog cetak browser** (membuka dokumen HTML dan dialog cetak sistem).
5. Buat satu pesanan uji dan periksa tiket dapur serta struk yang tercetak.

Alur: setelah **Simpan & kirim ke dapur** (juga tambahan dan pembatalan item) tiket dapur otomatis dikirim ke printer; setelah pesanan lunas dan **Cetak struk otomatis** aktif, struk dikirim otomatis. Tombol **Cetak struk** / **Cetak tiket dapur** pada rincian pesanan dan **Cetak** / **Cetak ulang** pada halaman Pencetakan tetap tersedia, terutama bila Android tidak membuka RawBT otomatis (Chrome membutuhkan interaksi pengguna yang baru). Cetak ulang ditandai **CETAK ULANG** agar dapur tidak memasak ulang. Jika RawBT belum terpasang, tidak ada yang terjadi. Karakter non-ASCII diganti/ditransliterasi.

**Belum diverifikasi dengan printer fisik.** Uji model printer, Android, RawBT, lebar kertas, pemotong kertas, serta tiket tambahan/batal sebelum dipakai operasional. Status `sent` berarti perintah sudah dikirim ke RawBT/dialog cetak, bukan konfirmasi kertas tercetak.

## Data dan backup

Default database berada di `data/aka.sqlite`. Database berisi data usaha dan hash kata sandi; perlakukan sebagai data sensitif. Jangan menyalin database aktif secara sembarang karena transaksi dapat berada dalam file WAL.

Backup online yang konsisten dapat dibuat saat server aktif:

```sh
node tools/backup.mjs
# atau tujuan tertentu
node tools/backup.mjs backups/aka-harian.sqlite
```

Script memakai API backup SQLite, memeriksa integritas, memberi izin file `600`, dan menolak menimpa file tujuan yang sudah ada. `DB_PATH` menentukan database sumber bila memakai lokasi khusus. Backup tetap memuat hash autentikasi dan data sensitif; simpan terenkripsi dengan akses terbatas. Penjadwalan dan rotasi backup dilakukan pada host.

Untuk memulihkan backup: hentikan server; pindahkan database lama beserta file `-wal`/`-shm` ke lokasi terpisah, lalu salin backup ke lokasi `DB_PATH`. Jangan mencampur backup dengan WAL lama. Jalankan server dan verifikasi login, transaksi, stok, serta kas sebelum dipakai kembali.

Alternatif backup saat server berhenti:

1. Hentikan server secara normal.
2. Salin seluruh direktori `data/`, termasuk file SQLite, WAL, dan SHM jika masih ada, ke penyimpanan backup yang terlindungi.
3. Jalankan kembali server.
4. Uji pemulihan pada direktori/port terpisah secara berkala. Untuk pemulihan, hentikan server dan pulihkan direktori data sebelum menjalankannya kembali.

Backup tidak otomatis mengirim ulang kertas yang telah dicetak. Setelah pemulihan, periksa antrean dan kondisi fisik printer sebelum dipakai kembali.

## Pemeriksaan

```sh
npm test
```

Tes integrasi menjalankan server di port sementara dengan database sementara, tanpa menyentuh data operasional. Cakupan meliputi setup, pembatasan akses, Seblak, stok, idempotensi pesanan/pembayaran, tambahan, pembatalan/refund, kas, dokumen cetak, CSV, dan penolakan origin asing.

## Batas operasional

Aplikasi memerlukan koneksi ke server dan tidak menyediakan mode offline/PWA. Integrasi pembayaran otomatis, stok topping/bahan baku, laporan laba berbasis modal bahan, dan konfirmasi printer fisik berada di luar versi ini. Deployment internet, sertifikat HTTPS, backup terjadwal, monitoring server, serta pembelian printer harus disiapkan sebelum peluncuran produksi. Catatan implementasi ada di `docs/IMPLEMENTATION.md`.
