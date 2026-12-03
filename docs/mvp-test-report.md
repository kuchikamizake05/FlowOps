# Laporan uji alur MVP (#44)

Dijalankan lokal pada 3 Desember 2026 dari salinan bersih, basis `main` `3b4600f` (sudah memuat layar triage #48) ditambah perubahan #44, dengan Node.js 24 dan PostgreSQL 15. Cara menjalankan ada di [panduan](development-guide.md#alur-mvp-integrasi-dan-e2e).

## Hasil

| Pemeriksaan | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| `npm test` (backend, termasuk 5 tes alur MVP) | 87 | 0 | 0 |
| `npm run test:e2e` (Chromium) | 3 | 0 | 0 |
| Typecheck dan build backend; typecheck, lint, dan build frontend | lulus | - | - |

Belum dijalankan: job `e2e` di GitHub Actions, CI dengan Node.js 22 untuk perubahan ini, browser selain Chromium, tampilan layar kecil, dan staging.

## Cakupan

| Skenario | Integrasi HTTP (`mvp-flow.test.ts`) | Browser (`mvp-flow.spec.ts`) |
| --- | --- | --- |
| Login owner/operator | ya | ya |
| CSV dan webhook, rules, antrean | ya | ya |
| Claim, penugasan, resolved, audit, inbox | ya | ya |
| 401 / 403 / 409 | ya | login gagal, akses ditolak, konflik claim |
| Dua claim bersamaan | ya, dengan kunci baris yang ditahan | dua halaman pada versi lama (berurutan) |
| Replay dan event terlambat | ya | replay webhook saja |
| Tenggat tanpa event baru | ya, jam scheduler dimajukan | tidak |
| AI gagal dan koreksi manual | ya, provider palsu yang gagal | analisis ditolak karena provider tidak dikonfigurasi, lalu koreksi manual |

Belum ada provider AI sungguhan. Hasil AI yang berhasil di layar tidak diuji, dan kualitas AI tidak diuji di sini (#46).

## Bukti tes mendeteksi regresi

Kode `postgres-workflow.ts` dirusak sementara lalu dikembalikan. Uji ini dijalankan pada basis `aa522a4`; berkas tersebut tidak berubah di `3b4600f`.

| Perubahan | Hasil |
| --- | --- |
| Pemeriksaan akses operator lain dimatikan | `npm test` dan E2E gagal |
| Pemeriksaan versi dan status claim dimatikan | `npm test` dan E2E gagal |
| Kunci `FOR UPDATE` dihapus | awalnya lolos; setelah tes kunci baris ditambahkan, `mvp-flow.test.ts` gagal 5 dari 5 kali |
