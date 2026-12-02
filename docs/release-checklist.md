# Checklist rilis demo FlowOps

Baseline audit main `2cdcf7e`. Cakupan satu toko mencakup owner/operator, CSV dan webhook simulator, EX-01–05, penugasan dan status, audit, inbox, serta saran AI dengan persetujuan operator. Integrasi marketplace produksi, aksi otomatis, push, dan multitenant di luar cakupan demo.

| Kebutuhan | Endpoint | Layar | Tes | PIC |
| --- | --- | --- | --- | --- |
| Login dan hak akses | /api/auth/login, /me, /logout; /api/orders/:id | Login | auth-access dan runtime-config | Backend |
| Impor dan preview | /api/ingestion/csv, /webhook dan /preview | Impor | ingestion, ingestion-storage | Backend dan frontend |
| Antrean EX-01–05 | /api/exceptions | Dashboard dan Antrean | rules-engine, rules-workflow | Backend dan frontend |
| Detail, claim, penugasan dan perubahan status | /api/exceptions/:id dan subrute | Detail Exception | workflow-api, workflow | Backend dan frontend |
| Inbox | /api/notifications | Notifikasi | workflow-api, rules-workflow | Backend dan frontend |
| Saran AI | Menunggu #41 | Menunggu integrasi | Evaluasi #46 | AI dan pengujian |

Kontrak endpoint, otorisasi, pagination, dan expectedVersion ada di [referensi API](api.md). Waktu masuk menerima zona waktu dan event dinormalisasi ke UTC. Kasus gagal mencakup 401 untuk sesi invalid, 403 untuk peran yang ditolak, 404 untuk resource yang tidak tersedia, 409 untuk versi atau identitas event bentrok, 422 untuk transisi invalid, dan 503 untuk database atau layanan yang tidak siap.

Dataset [release-rules.csv](../backend/examples/release-rules.csv) dievaluasi pada 2 Desember 2026 pukul 10.00 UTC. Hasilnya satu finding prioritas high per rule untuk lima pesanan. Untuk demo langsung, geser seluruh timestamp dengan selisih yang sama terhadap waktu demo. Tes PostgreSQL mencakup replay serta event label yang datang terlambat. Tes workflow memakai dua operator sintetis untuk kasus klaim bersamaan.

- [ ] Konfirmasi kontrak bersama penanggung jawab frontend dan backend.
- [ ] CI PostgreSQL hijau pada commit kandidat dan smoke alur owner/operator lulus.
- [ ] Evaluasi AI dan fallback lulus sesuai ambang yang ditetapkan.
- [ ] Staging HTTPS, readiness, backup/restore, dan rollback teruji.
- [ ] URL dan commit demo final tercatat. Tiga anggota menyetujui kandidat rilis.
