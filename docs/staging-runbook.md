# Runbook staging FlowOps

## Prasyarat

Gunakan satu instance API Node.js 22 dengan PostgreSQL khusus staging dan satu instance Next.js. Sajikan frontend lewat HTTPS. Simpan koneksi DB dan akun uji di penyimpanan rahasia platform. Batasi API ke jaringan privat frontend dan jalankan sesi mode satu instance. API mempertahankan konfigurasi proxy bawaan. Hanya login gagal yang dihitung: 10 per email dan 100 per alamat koneksi dalam 15 menit. Jika API menerima trafik melalui proxy privat, batas per alamat dipakai bersama semua pengguna. Siapa pun yang mengetahui sebuah email dapat sengaja menguncinya selama jendela tersebut; restart API mengosongkan hitungan.

- API berjalan dari `npm ci`, `npm run build`, lalu `npm start`. Atur `NODE_ENV=production`, `PORT`, dan `DATABASE_URL`.
- Scheduler berjalan sebagai proses terpisah dari build yang sama: `npm run start:worker` dengan `DATABASE_URL` yang sama dengan API. Untuk target berbasis cron, jalankan `node backend/dist/worker.js --once`. Pada proses yang berjalan terus, panggil `node backend/dist/worker.js` langsung agar sinyal berhenti diterima tanpa perantara npm. Lihat [panduan](development-guide.md#scheduler-rules-tenggat).
- Frontend dibangun dari folder `frontend` dengan `npm ci` dan `npm run build`. Atur `FLOWOPS_API_BASE_URL` ke alamat privat API sebelum menjalankan `npm start`.
- Sesi hidup 15 menit di memori. Logout mencabut token. Restart API meminta pengguna login kembali. Data PostgreSQL tetap persisten.
- Siapkan akun staging dengan hash Argon2 dan kata sandi unik. Seed SQL repo hanya untuk lingkungan demo lokal dan pengujian yang dapat dibuang.

## Urutan deploy

1. Verifikasi CI dan catat commit serta versi PostgreSQL.
2. Buat backup format custom menggunakan `pg_dump -Fc`. Pulihkan cadangan menggunakan `pg_restore --exit-on-error` di database terpisah. Bandingkan jumlah order/event/audit, lalu uji login serta pembacaan order di database hasil restore.
3. Jalankan `npm run db:migrate` sekali sebagai langkah rilis sebelum mengganti aplikasi. Periksa log migrasi tanpa menyalin URL DB atau password.
4. Jalankan API. `GET /health` menilai proses hidup dan `GET /ready` menguji akses skema pengguna PostgreSQL. Konfigurasikan probe yang sesuai.
5. Jalankan frontend. Uji login/logout owner dan operator, role, impor dan replay, antrean, klaim dan inbox. Restart API sekali dan periksa login ulang serta data dan audit yang tetap tersedia.
6. Catat hasil, URL, commit, dan penanggung jawab. Bila rollback dibutuhkan, gunakan build sebelumnya jika masih kompatibel dengan skema. Untuk perubahan skema tak kompatibel, pulihkan backup ke instance terpisah lalu validasi sebelum mengalihkan trafik.

Pemantauan minimum mencakup kegagalan readiness, status HTTP 5xx, dan latensi API. Pantau log scheduler: beri peringatan bila muncul `scheduler_cycle_failed`, `failed` lebih dari 0, atau tidak ada `scheduler_cycle` selama beberapa interval. Tambahkan probe provider ketika komponen tersedia. URL, biaya/kuota, dan hasil smoke hosted masih menunggu target yang disetujui dan CI #35.

## Bukti lokal

Dengan PostgreSQL terisolasi, cadangan berhasil dipulihkan ke database kedua. Keduanya memuat empat order dan dua entri audit. Smoke mode hosted pada komputer lokal memverifikasi readiness, login, akses order sesudah restart dan restore, penolakan token lama, dan logout. Smoke URL staging dan rollback platform belum dijalankan.
