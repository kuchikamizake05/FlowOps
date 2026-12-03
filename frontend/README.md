# Frontend FlowOps

Aplikasi web FlowOps dibangun dengan Next.js 16.5.0 (App Router), React 19, TypeScript, dan Tailwind CSS 4. Token warna, tipografi, dan jarak mengikuti dasar sistem desain di `src/app/globals.css` yang disesuaikan untuk kebutuhan layar operasional.

## Prasyarat

- Node.js 22 atau lebih baru.
- Backend FlowOps berjalan di `http://localhost:3000` (lihat [README akar](../README.md)). Browser tidak memanggil backend secara langsung, melainkan lewat Server Component dan Server Actions Next.js.
- PostgreSQL aktif dengan `DATABASE_URL` terpasang pada backend, lalu jalankan migrasi (`npm run db:migrate`) dan seed (`npm run db:seed`) di folder `backend/`. Tanpa database, endpoint antrean, detail, impor, dan notifikasi akan mengembalikan `503`.

## Menjalankan Kedua Aplikasi

```bash
# Terminal 1: siapkan database dan jalankan backend di http://localhost:3000
cd backend
npm run db:migrate
npm run db:seed
cd ..
npm run dev

# Terminal 2: jalankan frontend di http://localhost:3001
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Buka `http://localhost:3001` di browser biasa (hindari iframe webview karena dapat memblokir cookie sesi `SameSite=Lax`). Masuk menggunakan akun seed:

- Owner: `owner@flowops.local` dengan kata sandi `change-this-owner-password`
- Operator: `operator@flowops.local` dengan kata sandi `change-this-operator-password`

## Konfigurasi

| Variabel | Bawaan | Fungsi |
| --- | --- | --- |
| `FLOWOPS_API_BASE_URL` | `http://localhost:3000` | Alamat server backend. Hanya dibaca di sisi server Next.js. |

File `.env.local` tidak di-commit. Jangan pernah menyimpan API key atau rahasia di repositori.

## Skrip

| Perintah | Kegunaan |
| --- | --- |
| `npm run dev` | Menjalankan server pengembangan di port 3001. |
| `npm run build` | Membangun bundle produksi Next.js. |
| `npm start` | Menjalankan hasil build produksi. |
| `npm run lint` | Menjalankan ESLint. |
| `npm run typecheck` | Menjalankan `next typegen` dan `tsc --noEmit`. |
| `npm run check` | Menjalankan `typecheck`, `lint`, lalu `build`. |
| `npm run test:e2e` | Menjalankan pengujian E2E browser Playwright (Chromium). |

## Halaman yang Tersedia

| Rute | Akses | Fungsi |
| --- | --- | --- |
| `/` | Publik | Landing page pengenalan FlowOps, alur kerja 3 langkah, katalog aturan `EX-01` sampai `EX-05`, dan CTA ke `/login` atau `/dashboard`. |
| `/login` | Publik | Login owner atau operator melalui Server Action dan cookie `httpOnly`. |
| `/dashboard` | Owner, Operator | Metrik nyata seluruh halaman, 5 pesanan butuh tindakan segera, dan notifikasi belum dibaca. |
| `/antrean` | Owner, Operator | Antrean exception terfilter (status, prioritas, aturan, penanggung jawab, tenggat WIB) dan pagination. |
| `/antrean/[id]` | Owner, Operator | Detail exception, panel triage AI dan koreksi manual (`EX-05`), timeline event pesanan, riwayat tindakan, serta aksi claim, assignment, dan perubahan status dengan `expectedVersion`. |
| `/notifikasi` | Owner, Operator | Inbox riwayat notifikasi lengkap dengan filter belum dibaca dan aksi tandai dibaca. |
| `/impor` | Khusus Owner | Impor CSV (preview validasi dan simpan `text/csv`) serta Webhook Simulator termasuk `EX-04`. |

Halaman `/pengaturan` belum masuk cakupan MVP satu toko sehingga tidak ditampilkan di menu navigasi.

## Panduan Demo dan Aksesibilitas

Langkah skenario demo end-to-end, pembagian alur owner dan operator, checklist aksesibilitas, serta perbedaan terhadap rancangan Stitch tersedia lengkap di [docs/demo-guide.md](../docs/demo-guide.md).
