# Panduan menjalankan dan mengembangkan

## Prasyarat

- Node.js versi 22 atau lebih baru.
- npm yang disertakan bersama Node.js.

## Menjalankan secara lokal

```bash
npm install
npm run dev
```

Semua perintah di halaman ini dijalankan dari akar repo. Skrip akar meneruskan perintah ke workspace `backend/`. Server mendengarkan pada `http://localhost:3000` secara bawaan. Kunjungi `http://localhost:3000/health` untuk memastikan API siap; responsnya `{"status":"ok"}`.

Untuk menjalankan hasil kompilasi:

```bash
npm run build
npm start
```

## Konfigurasi

| Variabel | Bawaan | Fungsi |
| --- | --- | --- |
| `PORT` | `3000` | Port HTTP server. |
| `DEMO_OWNER_PASSWORD` | `change-this-owner-password` | Kata sandi akun demo owner. |
| `DEMO_OPERATOR_PASSWORD` | `change-this-operator-password` | Kata sandi akun demo operator. |

Contoh untuk PowerShell:

```powershell
$env:PORT = '3000'
$env:DEMO_OWNER_PASSWORD = 'kata-sandi-owner-anda'
$env:DEMO_OPERATOR_PASSWORD = 'kata-sandi-operator-anda'
npm run dev
```

Contoh untuk shell Unix:

```bash
PORT=3000 DEMO_OWNER_PASSWORD='kata-sandi-owner-anda' DEMO_OPERATOR_PASSWORD='kata-sandi-operator-anda' npm run dev
```

Aplikasi membaca variabel lingkungan dari proses. Berkas `.env` tidak dimuat otomatis. Nilai bawaan kata sandi hanya sesuai untuk percobaan lokal; tetapkan nilai sendiri sebelum server dapat diakses dari jaringan lain.

## Scheduler rules tenggat

Proses terpisah dari API yang mengevaluasi tenggat tanpa menunggu event baru. Jalankan setelah migrasi; `DATABASE_URL` wajib.

```bash
npm run worker              # berkala sampai SIGTERM/SIGINT
npm run worker -- --once    # satu putaran lalu keluar, untuk cron
npm run build && npm run start:worker   # hasil kompilasi
```

| Variabel | Bawaan | Fungsi |
| --- | --- | --- |
| `SCHEDULER_INTERVAL_MS` | `60000` | Jeda setelah satu putaran selesai (1000–3600000). |
| `SCHEDULER_BATCH_SIZE` | `100` | Jumlah order yang dibaca per batch (1–1000). |

Satu putaran memproses order yang bukan `completed`/`cancelled` dan salah satu tenggatnya sudah lewat atau tersisa paling lama 120 menit. Tiap order memakai transaksi sendiri. Order yang sedang dikunci proses lain dilewati, sehingga beberapa worker aman berjalan bersamaan. Order yang gagal di-rollback dan dicoba lagi pada putaran berikutnya.

Log berupa satu baris JSON per putaran: `scanned`, `evaluated`, `skipped`, `failed`, `errorCodes`, `durationMs`. Pesan error, payload, dan nomor order tidak dicetak. Mode `--once` keluar dengan kode 1 bila ada order yang gagal atau putaran tidak bisa berjalan.

Exception yang sudah diselesaikan tidak dibuka ulang selama belum ada event baru, termasuk bila tenggatnya kemudian terlewat.

## AI triage

Belum ada provider AI sungguhan, jadi `POST /api/exceptions/:id/triage` membalas 503 di server; koreksi manual tetap berjalan. Tes memakai `FakeTriageProvider` (offline, tanpa API key). Kontrak ada di [api.md](api.md). Jalankan `npm run db:migrate` untuk membuat tabel `exception_triage`.

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `AI_TIMEOUT_MS` | `15000` | Batas waktu per percobaan (100–60000). |
| `AI_MAX_ATTEMPTS` | `2` | Total percobaan per analisis (1–3). |
| `AI_DAILY_LIMIT` | `200` | Batas analisis per 24 jam. Perkiraan: percobaan ulang dihitung satu, dan jawaban yang dibuang tidak dihitung. |

## Data demo

| Akun | Peran | Pesanan yang ditugaskan |
| --- | --- | --- |
| `owner@flowops.local` | owner | `ord-002`; dapat membaca semua pesanan contoh. |
| `operator@flowops.local` | operator | `ord-001` saja. |

Pesanan contoh memiliki ID `ord-001` dan `ord-002`. Pengguna, pesanan, serta sesi tidak disimpan secara permanen; semuanya kembali ke nilai awal ketika server dimulai ulang.

## Pemeriksaan

```bash
npm run typecheck
npm test
npm run build
```

Tes PostgreSQL membutuhkan `DATABASE_URL` dan `TEST_DATABASE_URL` yang menunjuk database tes yang sama. Tanpa keduanya, tes tersebut dilewati. Gunakan database yang boleh dibuang karena tes menjalankan migrasi dan seed. Contoh dengan Docker:

```bash
docker run -d --rm --name flowops-test-pg -e POSTGRES_PASSWORD=test-only -e POSTGRES_DB=flowops_test -p 127.0.0.1:5499:5432 postgres:15-alpine
export DATABASE_URL=postgres://postgres:test-only@127.0.0.1:5499/flowops_test
export TEST_DATABASE_URL=$DATABASE_URL
npm test
docker stop flowops-test-pg
```

Frontend diperiksa dari folder `frontend/`, yang memiliki lockfile sendiri:

```bash
npm ci
npm run typecheck
npm run lint
npm run build
```

### Alur MVP: integrasi dan E2E

`backend/test/mvp-flow.test.ts` menguji alur bisnis lewat HTTP dan ikut `npm test`. E2E browser ada di `frontend/e2e/` dan memakai Playwright dengan database khusus. Nama database wajib berakhiran `_e2e` karena isinya dikosongkan setiap run. Port 3100 dan 3101 harus kosong.

Dari akar repo, dengan container `flowops-test-pg` di atas masih berjalan:

```bash
docker exec flowops-test-pg createdb -U postgres flowops_e2e
export E2E_DATABASE_URL=postgres://postgres:test-only@127.0.0.1:5499/flowops_e2e
npm ci && npm run build
cd frontend
npm ci && npm run build
npx playwright install chromium
npm run test:e2e
```

Akun uji dibuat oleh `backend/test/e2e/reset-db.ts` dengan kata sandi acak per run. Bila gagal, screenshot dan trace tersimpan di `frontend/test-results/`; buka trace dengan `npx playwright show-trace <berkas>`. Cakupan dan batasnya dicatat di [laporan uji](mvp-test-report.md).

### CI

Workflow `.github/workflows/main.yml` berjalan pada pull request dan push ke `main` dengan Node.js 22:

- `validate-docs`: memeriksa berkas GitHub Pages.
- `backend`: `npm ci`, migrasi, seed, typecheck, test, dan build dengan PostgreSQL 15 sementara. Job gagal bila ada tes yang dilewati.
- `frontend`: `npm ci`, typecheck, lint, dan build.
- `e2e`: build keduanya, lalu Playwright pada PostgreSQL sementara. Screenshot dan trace diunggah bila gagal.

Log pemeriksaan diunggah sebagai artifact bila job gagal. CI tidak memakai rahasia atau database di luar runner.

## Struktur kode

- `backend/src/server.ts`: inisialisasi data demo dan server HTTP.
- `backend/src/app.ts`: rute, middleware, validasi input, dan respons kesalahan.
- `backend/src/worker.ts` dan `backend/src/scheduler/`: proses scheduler rules tenggat.
- `backend/src/auth/`: pengguna serta sesi dalam memori.
- `backend/src/orders/`: pesanan contoh dalam memori.
- `backend/test/`: pengujian API berbasis Node Test Runner dan Supertest.
- `backend/database/`: skema PostgreSQL awal; belum terhubung ke API.
- `frontend/`: tempat aplikasi web; belum ada aplikasi yang dapat dijalankan.

Lihat [referensi API](api.md) untuk mencoba endpoint dan [status implementasi](implementation-status.md) untuk batas kemampuan versi ini.
