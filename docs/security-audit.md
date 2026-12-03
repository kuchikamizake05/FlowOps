# Audit otorisasi, ketahanan dan regresi rilis (MVP-14, #47)

Tanggal audit: 3 Desember 2026. Baseline: `main` `ecdc824`. Retest akhir: commit `aca488f`.

## Ringkasan

Enam temuan diperbaiki, termasuk satu kritis: proses API mati ketika PostgreSQL di-restart. Pada cakupan yang diuji secara lokal, tidak ada blocker keamanan atau kehilangan data yang belum dimitigasi. Lingkungan staging, HTTPS, proxy dan provider AI nyata **belum diuji**. Laporan ini berlaku untuk demo satu toko dan bukan pernyataan siap produksi.

## Lingkungan uji

Satu komputer lokal (12 CPU, RAM 29 GiB), Node.js 24.21.0, PostgreSQL 15.19 dalam kontainer sekali pakai. CI memakai Node.js 22. Tidak ada `OPENROUTER_API_KEY`, sehingga tidak ada panggilan ke provider AI.

## Temuan, perbaikan dan retest

| ID | Tingkat | Temuan | Perbaikan | Commit | Retest |
| --- | --- | --- | --- | --- | --- |
| F1 | Kritis | Koneksi yang diputus PostgreSQL menjatuhkan proses API (`Unhandled 'error' event`). Sesi di memori ikut hilang. | Penangan error pada pool dan setiap koneksi, berlaku untuk API dan worker. | `c02de08`, `c6a5a88`, `75ee068` | passed |
| F2 | Tinggi | Batas login 10 per 15 menit dipakai bersama per alamat, termasuk login berhasil. Owner dengan sandi benar ikut ditolak. | Hanya 401 dihitung: 10 per email, 100 per alamat. | `c6a5a88`, `75ee068`, `4dd9196` | passed |
| F3 | Tinggi | Dependensi rentan menurut `npm audit`. | Upgrade, termasuk `next` 16.3.8 ke 16.5.0. | `29c8b50` | passed |
| F4 | Sedang | Lama respons login membocorkan email terdaftar (sekitar 43 ms dibanding 2 ms). | Email tidak terdaftar diverifikasi terhadap hash pengganti. | `7e909d2` | passed |
| F5 | Sedang | Error 500 tidak dicatat sama sekali. | Log `request_error`: method, pola route, kode error. | `aca488f` | passed |
| F6 | Rendah | Karakter NUL (6 kasus) serta charset atau encoding tak dikenal (2 kasus) menghasilkan 500. | Dijawab 400 atau 415. Preview CSV menandai baris berisi NUL. | `aca488f` | passed |

### Cara reproduksi dan hasil

| ID | Reproduksi | Sebelum | Sesudah |
| --- | --- | --- | --- |
| F1 | Jalankan API, restart PostgreSQL | proses keluar, exit 1 | tetap hidup; `/ready` 503 saat DB mati; pulih sendiri |
| F2 | Gagal login berulang untuk satu operator, lalu login owner dengan sandi benar | owner 429 | owner 200 |
| F3 | `npm audit` | backend: 1 kritis, 2 tinggi, 2 sedang. Frontend: 2 kritis, 1 tinggi, 7 sedang | 0 temuan di keduanya |
| F4 | Bandingkan median 9 login gagal | sekitar 43 ms dan 2 ms | 43 ms dan 43 ms |
| F5 | Matikan DB, panggil `GET /api/exceptions` | tidak ada log | satu baris log |
| F6 | `GET /api/orders/%00`; header `charset` tak dikenal | 500 | 400; 415 |

F3 dibuktikan hanya dengan `npm audit`; eksploitasi advisory tidak direproduksi.

### Contoh respons

```text
GET /api/orders/%00                      -> 400 {"error":"Input memuat karakter yang tidak valid."}
POST /api/auth/login (charset tak dikenal) -> 415 {"error":"Format atau encoding input tidak didukung."}
GET /api/exceptions/:id (operator lain)   -> 403 {"error":"Access denied.","fields":[]}
```

```json
{"event":"request_error","method":"GET","route":"/api/exceptions","errorCode":"ECONNREFUSED"}
{"event":"db_pool_error","errorCode":"57P01"}
```

## Hasil audit per area

| Area | Hasil | Bukti |
| --- | --- | --- |
| Otorisasi | Operator B ditolak pada detail, riwayat aksi, status, triage, order dan notifikasi milik operator A. Operator ditolak pada fungsi owner. | probe lokal, tes yang ada |
| Sesi | Tanpa token, token palsu dan token setelah logout: 401. Kedaluwarsa dicakup tes. | probe lokal, tes yang ada |
| SQL dan validasi input | Percobaan injeksi pada ID dan filter tidak tembus. JSON rusak 400. | probe lokal |
| Ukuran input | JSON di atas 32 KiB dan CSV di atas 256 KiB: 413. Batas 1000 baris CSV dicakup tes. | probe lokal, tes yang ada |
| Audit log | Claim, assignment, perubahan status dan triage tercatat di `action_logs`. | tes yang ada, pembacaan kode |
| Payload AI | Hanya teks komplain terbaru (maksimal 4000 karakter) dan instruksi sistem yang dikirim. Output divalidasi ketat, error provider diringkas menjadi kode. | pembacaan kode, tes dengan provider palsu |
| Gangguan provider | Timeout, tidak tersedia dan output tidak valid tidak menghalangi alur manual. | tes dengan provider palsu |
| Race condition | 100 claim bersamaan atas 50 exception: tepat 50 berhasil, 50 mendapat 409, tanpa claim ganda. | probe lokal |
| Rollback | Batch event bentrok, kegagalan notifikasi dan kegagalan satu order di scheduler di-rollback. Koneksi putus di tengah transaksi tidak menjatuhkan proses. | tes otomatis |

## Uji beban demo terbatas

| Uji | Jumlah | Hasil |
| --- | --- | --- |
| Impor CSV | 1000 baris (102.887 byte), menghasilkan 2000 exception | 200, 3,9 detik |
| Webhook saat impor berjalan | 1 request | 200, tertahan 3,6 detik |
| Daftar exception, 20 bersamaan | 200 request | semua 200, p95 31 ms |
| Daftar exception, 50 bersamaan | 500 request | semua 200, p95 42 ms |
| Claim bersamaan | 100 request | p95 73 ms |
| Scheduler `--once`, dua kali | 1001 order | sekitar 2 detik per siklus, 0 gagal, tanpa duplikasi |
| Koneksi database | puncak selama seluruh uji | 11 (API dan worker) |

Angka berasal dari satu putaran di komputer lokal tanpa jaringan antar-layanan, memakai skrip sekali pakai yang tidak disimpan di repo. Angka ini bukan kapasitas staging.

## Verifikasi pada `aca488f`

| Perintah | Hasil |
| --- | --- |
| `npm ci`, `npm run db:migrate`, `npm run db:seed` | passed |
| `npm run typecheck`, `npm run build` (backend) | passed |
| `npm test` (backend) | passed: 96 lulus, 0 gagal, 0 dilewati |
| `npm audit` (backend dan frontend) | passed: 0 temuan |
| `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build` (frontend) | passed |
| `npm run test:e2e` | passed: 3/3 |
| CI GitHub Actions | belum diuji: menunggu PR |

## Batas demo

- **Satu toko.** Tidak ada pemisahan data antar-toko. Operator melihat antrean exception yang belum diambil siapa pun.
- **Sesi.** Berlaku 15 menit tanpa perpanjangan, disimpan di memori satu instance API. Restart mengeluarkan semua pengguna. Perubahan role berlaku pada login berikutnya. Entri kedaluwarsa baru dihapus ketika tokennya dipakai lagi.
- **Polling.** Dashboard dan lonceng notifikasi menyegarkan data tiap 60 detik. Tidak ada push atau WebSocket.
- **Scheduler.** Berjalan sebagai proses worker terpisah, bawaan tiap 60 detik.
- **Penulisan impor diantrekan.** Webhook menunggu selama impor CSV besar berjalan. Frontend memberi batas waktu 10 detik per request, sehingga impor besar perlu diuji ulang di staging.
- **Batas login.** Orang yang mengetahui sebuah email dapat sengaja menguncinya 15 menit. Batas 100 per alamat dipakai bersama semua pengguna di belakang server frontend. Restart API mengosongkan hitungan.
- **Rate limit lain.** Hanya login yang dibatasi. Analisis AI punya batas harian bersama (bawaan 200), jadi satu pengguna dapat menghabiskannya.
- **Log keamanan.** Login, login gagal dan logout tidak dicatat.

## Belum diuji

- Staging: HTTPS, cookie `Secure`, perilaku di balik proxy dan rollback platform (menunggu #43; diteruskan ke #51).
- Provider AI nyata, termasuk retensi data. Teks komplain pembeli dikirim ke OpenRouter tanpa pengaturan pembatasan data pada request; jangan memakai data pribadi nyata sebelum pemilik memutuskan.
- Uji beban berdurasi panjang, jumlah pengguna besar dan kehabisan memori.
- Penetration test oleh pihak independen.
