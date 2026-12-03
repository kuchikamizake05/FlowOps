# Panduan Demo dan Aksesibilitas FlowOps

Dokumen ini memandu anggota tim atau penguji untuk menjalankan FlowOps dari nol di komputer lokal maupun melalui Docker Compose, mencoba seluruh alur utama sebagai Owner dan Operator, serta memverifikasi aksesibilitas dan kesesuaian implementasi terhadap rancangan Stitch.

## 1. Menjalankan Backend dan Frontend

Prasyarat: Node.js 22 atau lebih baru, npm, dan PostgreSQL aktif (baik lokal maupun melalui container Docker `flowops-db`). Untuk menjalankan seluruh layanan sekaligus lewat Docker Compose dan Caddy (termasuk panduan deploy VM AWS), lihat [runbook staging](staging-runbook.md).

1. Pastikan PostgreSQL berjalan dan variabel `DATABASE_URL` tersedia di `backend/.env`. Jika memakai Docker container yang sudah ada:
   ```bash
   docker start flowops-db
   ```
2. Jalankan instalasi dependensi, migrasi skema terbaru, dan data contoh:
   ```bash
   npm install
   cd backend
   npm run db:migrate
   npm run db:seed
   cd ..
   ```
3. Jalankan server Backend pada terminal pertama (`http://localhost:3000`):
   ```bash
   npm run dev
   ```
4. Jika ingin menguji evaluasi tenggat berkala tanpa event baru, jalankan proses scheduler worker di terminal terpisah:
   ```bash
   npm run worker
   ```
5. Jalankan aplikasi Frontend pada terminal berikutnya (`http://localhost:3001`):
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
6. Buka `http://localhost:3001` di browser biasa (Chrome, Firefox, atau Edge) untuk melihat landing page, lalu klik **Masuk** ke `/login`. Jangan gunakan Simple Browser bawaan editor karena iframe webview dapat memblokir cookie sesi `httpOnly`.

### Akun Demo Seed

| Peran | Email | Kata Sandi Bawaan | Hak Akses Utama |
| --- | --- | --- | --- |
| Owner | `owner@flowops.local` | `change-this-owner-password` | Impor CSV dan webhook, melihat semua antrean, menugaskan operator, mengubah status, koreksi triage. |
| Operator | `operator@flowops.local` | `change-this-operator-password` | Melihat tugas sendiri dan antrean belum ditugaskan, melakukan claim, menangani hingga selesai, koreksi triage tugas sendiri. |

Batas percobaan login gagal (`401`) adalah 10 kali per email dan 100 kali per alamat koneksi dalam 15 menit. Login yang berhasil tidak dihitung. Jika batas tersebut tercapai saat pengujian lokal, restart terminal Backend agar penghitung memori kembali ke nol.

## 2. Skenario Demo End-to-End

### Skenario A: Data Masuk (CSV dan Webhook) sampai Exception Terbentuk
1. Buka landing page di `/` untuk melihat ringkasan alur kerja, katalog aturan `EX-01` sampai `EX-05`, dan FAQ, lalu klik **Masuk ke FlowOps** menuju `/login`.
2. Login sebagai **Owner** (`owner@flowops.local`), lalu buka menu **Impor & Webhook** (`/impor`).
3. Pada tab **Impor CSV**, klik **Muat Contoh CSV**, lalu klik **Validasi & Preview CSV**. Pastikan jumlah baris valid, tabel pratinjau, kolom label pengiriman, dan tenggat WIB muncul tanpa mengubah database terlebih dahulu.
4. Klik **Konfirmasi & Simpan**. Pastikan hasil menampilkan jumlah `accepted`, lalu klik **Lihat Antrean Exception** untuk memverifikasi exception baru (`EX-01`, `EX-02`, `EX-04`, dan `EX-05`) muncul di `/antrean`.
5. Kembali ke `/impor` dan klik **Konfirmasi & Simpan** sekali lagi dengan isi CSV yang sama. Pastikan sistem melaporkan `duplicates` tanpa membuat exception ganda.
6. Pindah ke tab **Webhook Simulator**, klik preset **Label Belum Siap (EX-04)** atau **Komplain Pembeli (EX-05)**, klik **Preview Validasi**, lalu klik **Kirim & Simpan Webhook**.

### Skenario B: Penugasan, Claim, Konflik Versi (409), dan Penyelesaian
1. Sebagai **Owner**, buka `/antrean`, gunakan filter prioritas, status, aturan, atau tenggat WIB untuk mencari salah satu exception berstatus `Baru`.
2. Klik **Lihat Detail** (`/antrean/[id]`). Pada panel **Tindakan Penanganan**, pilih `operator@flowops.local` lalu klik **Tugaskan Operator**. Pastikan riwayat **Penugasan Operator** tercatat di bagian **Riwayat Tindakan**.
3. Keluar dari akun Owner dan login sebagai **Operator** (`operator@flowops.local`).
4. Untuk menguji **claim bersamaan**, buka satu exception `Baru` yang belum ditugaskan pada dua tab browser sekaligus. Klik **Ambil (Claim) Exception** pada Tab 1 hingga berhasil (`Ditangani`), lalu klik **Ambil (Claim) Exception** pada Tab 2. Pastikan Tab 2 menampilkan banner **Konflik Versi Data (409)** lengkap dengan tombol **Muat Ulang Data Terbaru** tanpa menimpa perubahan Tab 1.
5. Pada detail exception yang sudah berstatus `Ditangani`, coba klik **Selesaikan Exception (Resolved)** dengan catatan kosong untuk memverifikasi validasi wajib. Isi catatan resolusi lalu simpan. Pastikan status berubah menjadi `Selesai` (hijau), tombol mutasi terkunci, dan catatan masuk ke **Riwayat Tindakan**.

### Skenario C: Dashboard dan Inbox Notifikasi
1. Buka `/dashboard`. Pastikan keempat kartu metrik (**Exception Aktif**, **Prioritas Kritis**, **Belum Ditugaskan**, dan **Selesai Ditangani**) menampilkan angka nyata dari database dan mengarah ke filter `/antrean` yang sesuai.
2. Periksa lonceng notifikasi di pojok kanan atas dan panel **Notifikasi Belum Dibaca** di bawah tabel **Butuh Tindakan Segera**.
3. Klik **Tandai dibaca** pada salah satu item hingga habis. Pastikan saat seluruh notifikasi sudah dibaca, panel Dashboard menampilkan pesan *"Tidak ada notifikasi baru."* beserta tautan ke riwayat lengkap di menu **Notifikasi** (`/notifikasi`).

### Skenario D: AI Triage (EX-05), Fallback Provider, dan Koreksi Manual
1. Buka detail exception dengan kode aturan `EX-05` (komplain atau retur).
2. Pastikan panel **Triage Komplain** menampilkan label **Saran** serta tombol **Analisis dengan AI** dan **Isi Manual**.
3. Klik **Analisis dengan AI**. Backend sudah menyediakan adapter OpenRouter (`deepseek/deepseek-v4-flash-0731`), tetapi pada konfigurasi demo bawaan AI berbayar dinonaktifkan sesuai hasil [evaluasi AI triage](ai-evaluation.md). Saat `OPENROUTER_API_KEY` tidak dipasang, sistem mengembalikan `503` dengan pesan error yang jelas dan alur manual tetap terbuka.
4. Klik **Isi Manual**, pilih kategori dan urgensi, isi ringkasan, saran tindakan, dan alasan koreksi, lalu klik **Simpan Koreksi Manual**.
5. Refresh halaman dan pastikan hasil koreksi manual bertahan dengan badge **Koreksi Manual**, serta entri **Koreksi Triage Operator** muncul di **Riwayat Tindakan**.

## 3. Verifikasi Otomatis

Selain uji manual di atas, alur utama juga diverifikasi melalui tes otomatis yang tersedia di repositori:

- Pengujian integrasi dan ketahanan backend: jalankan `npm test` dari akar repo (memerlukan `DATABASE_URL` dan `TEST_DATABASE_URL` pada PostgreSQL uji terisolasi).
- Pemeriksaan tipe, lint, dan build frontend: jalankan `cd frontend && npm run check`.
- Pengujian end-to-end browser Playwright: jalankan `cd frontend && npm run test:e2e`.

Rincian hasil pengujian dan audit terbaru terdokumentasi di [laporan uji MVP](mvp-test-report.md) dan [audit keamanan](security-audit.md).

## 4. Checklist Aksesibilitas dan Responsivitas

- Navigasi keyboard: tautan *Lewati ke konten* aktif saat menekan `Tab`, seluruh tombol, select, tab, dan input memiliki indikator `:focus-visible`, dan drawer menu mobile serta popover notifikasi dapat ditutup dengan tombol `Escape`.
- Semantik dan label: setiap input form memiliki `<label htmlFor>`, tombol ikon memiliki `aria-label`, pesan gagal memakai `role="alert"`, dan notifikasi status memakai `role="status"`.
- Kontras warna: teks utama, label sekunder, merah error kalem (`#9f2d2d` pada `#ffffff`), dan hijau selesai (`#14532d` pada `#dcfce7`) memenuhi kontras WCAG AA.
- Responsivitas mobile dan desktop: tabel panjang dibungkus `overflow-x-auto`, antrean beralih ke tampilan kartu pada layar kecil, dan tombol utama memenuhi tinggi nyaman disentuh (`min-h-10` dan `min-h-11`).
- Keadaan antarmuka: seluruh halaman data menangani kondisi memuat (skeleton), kosong, gagal atau jaringan mati dengan tombol coba lagi, akses ditolak (`403`), tidak ditemukan (`404`), dan sesi habis (`401`).

## 5. Perbedaan Rancangan Stitch dan Implementasi MVP

Rancangan di [docs/stitch-design.md](stitch-design.md) dipakai sebagai referensi awal sistem desain, sementara implementasi MVP disesuaikan dengan cakupan nyata backend:

| Aspek | Rancangan Stitch | Implementasi MVP di Repo |
| --- | --- | --- |
| Landing Page | Halaman pengenalan produk dan CTA masuk | Tersedia di `/` dengan navigasi smooth scroll, alur 3 langkah, katalog `EX-01` sampai `EX-05`, perbandingan peran, dan FAQ yang selaras dengan API nyata. |
| Menu Pengaturan | Tersedia di sidebar | Dihapus dari sidebar karena endpoint pengaturan belum masuk cakupan MVP satu toko. |
| Inbox Notifikasi | Tidak terpisah di sidebar | Ditambahkan halaman khusus `/notifikasi`, lonceng di header, dan panel khusus belum dibaca di `/dashboard`. |
| Panel Bantuan Sidebar | Kotak informasi statis | Diganti kartu ringkasan peran akun yang sedang login agar tidak ada elemen placeholder mati. |
| Panel AI Triage | Belum terinci per status gagal | Dibangun di `/antrean/[id]` khusus `EX-05` dengan status belum dianalisis, confidence rendah, fallback `503`, dan koreksi manual. |
| Palet Status | Merah dan pink kontras tinggi | Disesuaikan ke merah tua kalem (`#9f2d2d`) dan hijau tegas (`#15803d`) agar nyaman dipindai pada tabel operasional. |
