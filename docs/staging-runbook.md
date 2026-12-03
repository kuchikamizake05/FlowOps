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

## Demo Senpro pada satu VM Azure DTETI

Gunakan resource group kelompok dan satu VM Ubuntu Server LTS bernama reguler-kelompok-N atau iup-kelompok-N (ganti N). Pilih Standard_B2ls_v2 (2 vCPU, RAM 4 GiB), satu OS disk Standard SSD LRS maksimal 32 GiB, satu Standard public IP, dan NSG. Izinkan TCP 80/443 ke proxy, serta SSH hanya dari alamat pengelola. API, worker, PostgreSQL dan frontend berkomunikasi melalui jaringan Compose. Semua volume memakai OS disk yang sama. Jadwalkan penggunaan mulai H-1 sampai penilaian. Asisten akan mematikan VM setelah penilaian.

Pasang Docker Engine dan Compose v2 pada Ubuntu. Arahkan hostname publik ke IP VM (label DNS public IP Azure dapat digunakan jika tersedia). Caddy memerlukan DNS yang sudah aktif dan akses masuk 80/443 untuk sertifikat publik. Di checkout dengan commit kandidat yang sudah ditinjau:

~~~bash
umask 077
# Hanya untuk instalasi baru; pertahankan password database pada deploy berikutnya.
test ! -e .env && printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 32)" > .env
# Tambahkan ke .env: FLOWOPS_HOST=<hostname publik>, FLOWOPS_BIND=0.0.0.0
# Untuk lokal: FLOWOPS_HOST=localhost, bind default 127.0.0.1.
export FLOWOPS_TAG="$(git rev-parse --short HEAD)"
docker compose config --quiet
docker compose build api
docker compose build web
docker compose up -d --no-build
docker compose ps -a
docker compose logs --tail 50 migrate worker proxy
~~~

Build secara bergantian untuk mengurangi beban RAM. Jika build lokal VM tidak muat, build image Linux amd64 dari commit yang sama di komputer pengembang lalu transfer dengan docker save/load. Pantau ruang dengan df -h dan docker system df. AI berbayar dinonaktifkan pada konfigurasi demo ini sesuai hasil evaluasi #46.

Untuk membuat akun demo pertama, jalankan dari shell Bash VM. Ulangi dengan role operator dan email yang berbeda. Simpan password melalui kanal privat kelompok.

~~~bash
read -rp 'Email demo: ' DEMO_EMAIL
read -rp 'Role (owner/operator): ' DEMO_ROLE
read -rsp 'Password unik: ' DEMO_PASS; echo
printf %s "$DEMO_PASS" | docker compose exec -T -e DEMO_EMAIL="$DEMO_EMAIL" -e DEMO_ROLE="$DEMO_ROLE" api node --input-type=module -e '
import argon2 from "argon2"; import pg from "pg"; import fs from "node:fs";
const pass=fs.readFileSync(0,"utf8"); if(pass.length<12) throw Error("Minimal 12 karakter");
const db=new pg.Client({connectionString:process.env.DATABASE_URL}); await db.connect();
try { await db.query("INSERT INTO users(id,email,role,password_hash) VALUES($1,$2,$3,$4)",[crypto.randomUUID(),process.env.DEMO_EMAIL.trim().toLowerCase(),process.env.DEMO_ROLE,await argon2.hash(pass)]); } finally {await db.end();}'
unset DEMO_PASS
~~~

Login dari URL HTTPS dengan kedua role, impor CSV sintetis dari layar impor, cek antrean dan audit. Restart API meminta login kembali. Periksa kembali data serta audit setelah restart.

### Backup dan restore di Linux

~~~bash
umask 077
docker compose exec -T db pg_dump -U flowops -d flowops -Fc > flowops.dump
docker compose exec -T db createdb -U flowops flowops_restore
docker compose exec -T db pg_restore -U flowops --exit-on-error --single-transaction -d flowops_restore < flowops.dump
for db in flowops flowops_restore; do
  docker compose exec -T db psql -U flowops -d "$db" -c 'SELECT (SELECT count(*) FROM users) AS users,(SELECT count(*) FROM orders) AS orders,(SELECT count(*) FROM order_events) AS events,(SELECT count(*) FROM action_logs) AS audit;'
done
~~~

Gunakan nama database pemulihan baru setiap latihan. Salin backup ke lokasi privat di luar VM sebelum penilaian berakhir. Untuk rollback aplikasi, checkout commit sebelumnya dan pakai tag image pasangannya setelah memeriksa kompatibilitas skema. Untuk migrasi yang tidak kompatibel, hentikan penulisan dahulu dan validasi hasil restore terpisah sebelum pengalihan.

### Hasil uji Compose lokal, 3 Desember 2026

Branch 539398, basis main ecdc824, dengan konfigurasi Compose di perubahan ini. Kedua image Linux berhasil dibangun. Migrasi berjalan ulang, API memberi HTTP 200 di /ready dan worker kembali mengevaluasi order setelah database direstart. Chrome headless berhasil login sebagai owner dan operator melalui https://localhost:18443 hingga halaman dashboard. Browser uji mengizinkan CA lokal Caddy khusus untuk pengujian ini.

Backup pg_dump format custom dari database contoh lokal dipulihkan dengan pg_restore --exit-on-error --single-transaction ke flowops_restore. Sumber dan hasil restore masing-masing memiliki 2 pengguna, 4 order, 4 event, dan 2 entri audit. Checksum isi seluruh baris order dan audit identik di kedua database. Setelah restart API dan database, sumber tetap menampilkan 4 order dan 2 audit. Seed bawaan hanya digunakan di database lokal terisolasi.

Kuota VM 4 GiB, DNS publik, sertifikat publik, restore dari salinan di luar VM, dan akses dari jaringan penilai masih perlu diverifikasi saat deploy DTETI.

### Deploy cadangan AWS Sydney

3 Desember 2026: login CLI Azure DTETI ditolak kebijakan akses akun kampus. Demo dialihkan ke EC2 c7i-flex.large Ubuntu 24.04 dengan 32 GiB gp3 terenkripsi, instance i-0a09b35b90425dc34. Basis ecdc824 dan konfigurasi Compose lokal branch 539398. Frontend HTTPS publik di https://3.24.232.145.sslip.io/login. Chrome menguji login owner dan operator sampai dashboard dengan validasi sertifikat aktif. Deployment memakai alamat IPv4 publik instance, yang dapat berubah setelah stop/start.

Uji lanjutan AWS: owner mengimpor empat order sintetis dan menugaskan DEMO-002. Operator ditolak di halaman impor, berhasil klaim dan menyelesaikan DEMO-001, serta melihat notifikasi penugasan. Owner melihat catatan penyelesaian di audit. DEMO-002–004 tersedia untuk presentasi. Backup 20261203091931 dipulihkan pada VM ke database terpisah. Kedua database cocok pada 2 pengguna, 4 order, 4 event, 4 exception, 11 notifikasi dan 3 audit, termasuk checksum isi order dan audit. Salinan lokal dump diverifikasi dengan SHA-256.
