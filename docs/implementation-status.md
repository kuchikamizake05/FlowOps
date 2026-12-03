# Status implementasi

Diperbarui 3 Desember 2026 berdasarkan `main` `7d715c8` serta penyelesaian landing page dan dokumentasi MVP-17.

| Area | Status | Bukti dan batasan |
| --- | --- | --- |
| Server API | Tersedia | Express 5 dan TypeScript, `GET /health` untuk liveness dan `GET /ready` untuk kesiapan skema pengguna PostgreSQL, termasuk pemulihan otomatis saat koneksi database terputus. |
| Login owner/operator | Tersedia | Dengan `DATABASE_URL` memakai akun PostgreSQL (Argon2) dan penyetaraan waktu respons login. Tanpa database memakai akun demo memori. |
| Sesi/logout | Tersedia untuk demo | Bearer token 15 menit dalam memori. Restart API menghapus sesi. Rate limit hanya menghitung login gagal (`401`): 10 per email dan 100 per alamat koneksi dalam 15 menit. |
| Penyimpanan | PostgreSQL | Akun, order/event, exception, audit, dan inbox. Model tenant/toko belum ada. |
| CSV/webhook | Tersedia | Validasi, normalisasi UTC/status, transaksi, dan pencegahan replay. Event `accepted` mengevaluasi rules dalam transaksi yang sama. |
| Rules EX-01 sampai EX-05 | Evaluator tersedia | Nama event/status FO-11 diselaraskan. `EX-04` membaca flag dan tenggat yang dipersistensikan oleh CSV/webhook. Evaluasi dilakukan saat event diterima dan secara berkala oleh proses scheduler terpisah (`npm run worker`). |
| Antrean/detail | API tersedia | Filter, pagination, prioritas/tenggat, akses owner/operator, dan timeline. |
| Assignee/status/audit | API tersedia | Claim atomik (`FOR UPDATE`), `expectedVersion`, penugasan owner, status `open`/`in_progress`/`resolved`, dan catatan wajib penyelesaian. |
| Notifikasi | Inbox API tersedia | Exception baru/eskalasi dan perubahan workflow menghasilkan notifikasi persisten yang scoped ke penerima, terdeduplikasi, dan mendukung tanda dibaca. Belum memakai push/WebSocket. |
| Kontrak API FO-22 | Tersedia | [docs/api.md](api.md) mencakup seluruh endpoint workflow, ingestion, notifikasi, dan triage AI. |
| Frontend | Tersedia | Next.js 16.5.0: landing page `/`, login, dashboard metrik nyata, antrean terfilter, detail order dan workflow, panel AI triage dan koreksi manual (`EX-05`), halaman `/notifikasi`, serta `/impor` CSV dan webhook. Lihat [panduan demo](demo-guide.md) dan [checklist rilis](release-checklist.md). |
| AI triage | Adapter dan UI tersedia, rilis otomatis ditahan | Adapter OpenRouter (`deepseek/deepseek-v4-flash-0731`), validasi skema, koreksi manual, audit, dan UI panel triage (`#48`) tersedia. Hasil evaluasi `#46` ([docs/ai-evaluation.md](ai-evaluation.md)) mencatat kategori 6/6 dan urgensi 5/5, tetapi cakupan fakta 88,9% (di bawah ambang 90%) sehingga demo bawaan memakai alur manual. |
| Pengujian dan CI | Tersedia | 96 tes backend (`npm test`), 3 skenario E2E Playwright Chromium (`frontend/e2e/mvp-flow.spec.ts`), dan workflow `.github/workflows/main.yml`. Lihat [laporan uji MVP](mvp-test-report.md). |
| Audit keamanan | Selesai untuk cakupan lokal | 6 temuan diperbaiki dan diuji ulang (`npm audit` 0 temuan di backend dan frontend). Lihat [audit keamanan](security-audit.md). |
| Deployment cloud | Tersedia untuk demo | Konfigurasi Docker Compose dan Caddy (`compose.yaml`, `Caddyfile`) terverifikasi lokal dan pada VM cadangan AWS Sydney (`https://3.24.232.145.sslip.io/login`). Lihat [runbook staging](staging-runbook.md). |

## Verifikasi

Tes PostgreSQL memakai database terpisah dan schema acak. Cakupan pengujian meliputi klaim bersamaan, kontrol akses lintas peran, perubahan versi, rollback, filter, catatan selesai, audit, inbox per penerima, event replay, eskalasi rules, ketahanan putus koneksi database, dan fallback triage AI. Jalankan `npm test` dengan `TEST_DATABASE_URL` dan `DATABASE_URL` yang menunjuk database tes yang sama. Di sisi browser, `cd frontend && npm run test:e2e` menguji alur owner/operator lengkap melalui Playwright.

## Batasan migrasi

Migrasi aman dijalankan ulang. Bila database lama memiliki dua exception aktif untuk kombinasi order dan rule yang sama, indeks unik menolak migrasi agar riwayat tidak dihapus diam-diam. Rekonsiliasi data tersebut terlebih dahulu sebelum menjalankan migrasi ulang. Data contoh lama mungkin memiliki status `in_progress` tanpa assignee exception, sehingga owner perlu menetapkan operator sebelum penanganan dilanjutkan.

## Berikutnya

Lanjutkan verifikasi staging akhir sesuai target penilaian, lengkapi kalibrasi prompt AI jika ingin mengaktifkan saran AI otomatis di masa depan, dan tentukan model multi-tenant sebelum mengklaim dukungan produksi untuk banyak toko.
