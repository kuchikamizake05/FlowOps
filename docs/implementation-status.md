# Status implementasi

Diperbarui 2 Desember 2026 berdasarkan main `2cdcf7e` dan perubahan lokal MVP-01, MVP-04, serta MVP-07.

| Area | Status | Bukti dan batasan |
| --- | --- | --- |
| Server API | Tersedia | Express/TypeScript, GET /health untuk liveness dan GET /ready untuk kesiapan skema pengguna PostgreSQL. |
| Login owner/operator | Tersedia | Dengan DATABASE_URL memakai akun PostgreSQL; tanpa database memakai akun demo memori. |
| Sesi/logout | Tersedia untuk demo | Bearer token 15 menit dalam memori; restart menghapus sesi. |
| Penyimpanan | PostgreSQL | Akun, order/event, exception, audit, dan inbox. Model tenant/toko belum ada. |
| CSV/webhook | Tersedia | Validasi, normalisasi UTC/status, transaksi dan pencegahan replay. Event accepted mengevaluasi rules dalam transaksi yang sama. |
| Rules EX-01–EX-05 | Evaluator tersedia | Nama event/status FO-11 diselaraskan. EX-04 membaca flag dan tenggat yang dipersistensikan oleh CSV/webhook. Evaluasi dilakukan saat event diterima dan secara berkala oleh proses scheduler terpisah (`npm run worker`). Scheduler harus dijalankan sendiri; API tidak menyalakannya. |
| Antrean/detail | API tersedia | Filter, pagination, prioritas/tenggat, akses owner/operator, dan timeline. |
| Assignee/status/audit | API tersedia | Claim atomik, expectedVersion, penugasan owner, status open/in_progress/resolved, dan catatan wajib penyelesaian. |
| Notifikasi | Inbox API tersedia | Exception baru/eskalasi dan perubahan workflow menghasilkan notifikasi persisten; scoped ke penerima, deduplikasi, read acknowledgment. Belum push/WebSocket. |
| Kontrak API FO-22 | Tersedia | docs/api.md mencakup fitur tersedia dan triage AI. Disusun Faaid sesuai arahan; adopsi frontend Rafif masih dilanjutkan. |
| Frontend | Fondasi tersedia | Login, antrean, detail, workflow, impor, dashboard, dan inbox memakai API. Lihat [checklist rilis](release-checklist.md) untuk verifikasi penerimaan. |
| AI | Backend tersedia, provider belum | Triage EX-05, validasi, koreksi manual dan audit teruji dengan provider palsu. Provider sungguhan, UI (#48) dan evaluasi (#46) belum ada. |
| Deployment cloud | Belum tersedia | FO-18 setelah integrasi dan pengujian alur lengkap. |

## Verifikasi

Tes PostgreSQL memakai database terpisah dan schema acak. Cakupan pengujian meliputi klaim bersamaan, akses, perubahan versi, rollback, filter, catatan selesai, audit, inbox per penerima, event replay, serta eskalasi rules. Jalankan npm test dengan TEST_DATABASE_URL dan DATABASE_URL yang menunjuk database tes yang sama; tanpa konfigurasi tersebut tes PostgreSQL dilewati. Pemeriksaan tipe dan build backend juga tersedia dari skrip akar.

## Batasan migrasi

Migrasi aman dijalankan ulang. Bila database lama memiliki dua exception aktif untuk kombinasi order/rule yang sama, indeks unik menolak migrasi agar riwayat tidak dihapus diam-diam; rekonsiliasi data tersebut terlebih dahulu. Data contoh lama mungkin memiliki status in_progress tanpa assignee exception; owner dapat menetapkan operator sebelum melanjutkan penanganan.

## Berikutnya

Selesaikan CI dan AI, lanjutkan uji alur menyeluruh, lalu deploy staging dan demo setelah kriteria rilis terpenuhi. Tentukan model tenant sebelum mengklaim dukungan produksi untuk banyak toko.
