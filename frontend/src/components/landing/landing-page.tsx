"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type MouseEvent } from "react";
import landingWarehouseImg from "../../../public/images/landing-warehouse.jpg";
import {
  AlarmClock,
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

interface LandingPageProps {
  isAuthenticated: boolean;
}

const problems = [
  {
    title: "Batas kirim dan serah kurir mudah terlewat",
    detail:
      "Tenggat proses dan handoff kurir sering tenggelam di antara ratusan baris pesanan reguler, memicu penalti keterlambatan dan pembatalan otomatis.",
    rules: "Terdeteksi otomatis oleh EX-01 dan EX-02",
  },
  {
    title: "Label belum siap dan pembatalan tertunda",
    detail:
      "Pesanan berstatus siap kirim tanpa label pengiriman atau pengajuan batal dari pembeli sering tertahan tanpa tindak lanjut yang jelas.",
    rules: "Terdeteksi otomatis oleh EX-03 dan EX-04",
  },
  {
    title: "Komplain menumpuk tanpa pembagian tugas",
    detail:
      "Tanpa antrean terpusat, dua operator bisa menangani pesanan yang sama sementara keluhan pembeli yang mendesak malah terlewat.",
    rules: "Terdeteksi oleh EX-05 dengan opsi triage dan koreksi manual",
  },
];

const workflowSteps = [
  {
    step: "1",
    title: "Masukkan data pesanan",
    description:
      "Unggah file CSV sesuai template FlowOps atau kirim event melalui webhook simulator. Sistem otomatis menolak duplikasi event.",
    meta: "Validasi preview sebelum simpan",
  },
  {
    step: "2",
    title: "Deteksi aturan dan urutkan prioritas",
    description:
      "Rules engine mengevaluasi lima kondisi kendala (EX-01 sampai EX-05) dan mengurutkan antrean berdasarkan prioritas serta tenggat WIB.",
    meta: "Evaluasi langsung dan scheduler berkala",
  },
  {
    step: "3",
    title: "Bagi tugas, tangani, dan catat audit",
    description:
      "Owner menugaskan operator atau operator mengambil tugas lewat claim atomik, lalu menuntaskan exception dengan catatan resolusi wajib.",
    meta: "Perlindungan bentrok versi 409",
  },
];

const ruleCatalog = [
  { code: "EX-01", name: "Belum Ready-to-Ship", trigger: "Mendekati batas waktu proses pesanan" },
  { code: "EX-02", name: "Belum Diserahkan ke Kurir", trigger: "Siap kirim mendekati batas handoff" },
  { code: "EX-03", name: "Pembatalan Tertunda", trigger: "Pengajuan pembatalan menunggu keputusan" },
  { code: "EX-04", name: "Label Pengiriman Belum Siap", trigger: "Wajib label tetapi label belum tersedia" },
  { code: "EX-05", name: "Komplain atau Retur Pembeli", trigger: "Keluhan atau pengajuan retur terbuka" },
];

const faqs = [
  {
    question: "Bagaimana format file CSV yang didukung FlowOps?",
    answer:
      "FlowOps menerima CSV UTF-8 (maksimal 256 KiB atau 1000 baris) dengan kolom wajib source_event_id, marketplace_order_id, event_type, status, dan occurred_at (ISO 8601 dengan offset zona waktu), serta kolom opsional processing_deadline, handoff_deadline, requires_shipping_label, shipping_label_ready, dan complaint_text. Tersedia tombol Muat Contoh CSV dan preview validasi sebelum data disimpan.",
  },
  {
    question: "Bagaimana urutan prioritas dan tenggat pesanan dihitung?",
    answer:
      "Seluruh aturan EX-01 sampai EX-05 berjalan secara deterministik di sisi server, baik saat event diterima maupun secara berkala melalui proses worker scheduler. Antrean selalu diurutkan dari prioritas tertinggi (Kritis, Tinggi, Sedang, Rendah) lalu tenggat waktu terdekat yang ditampilkan dalam WIB.",
  },
  {
    question: "Apa saja batasan pada versi MVP satu toko saat ini?",
    answer:
      "Versi MVP dirancang untuk operasional satu toko menggunakan impor CSV dan webhook simulator (belum tersambung ke API marketplace produksi). Notifikasi menggunakan inbox persisten dengan pembaruan berkala tanpa push WebSocket, dan fitur AI triage pada EX-05 bersifat saran yang selalu dapat dikoreksi secara manual oleh operator.",
  },
];

export default function LandingPage({ isAuthenticated }: LandingPageProps) {
  const [heroKey, setHeroKey] = useState(0);
  const primaryHref = isAuthenticated ? "/dashboard" : "/login";
  const primaryLabel = isAuthenticated ? "Buka Dashboard" : "Masuk ke FlowOps";

  function handleBackToTop(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    if (window.location.hash) {
      window.history.replaceState(null, "", "/");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
    setHeroKey((prev) => prev + 1);
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface">
      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 py-2 font-label-lg text-on-primary"
      >
        Lewati ke konten utama
      </a>

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-outline-variant/45 bg-surface-container-lowest/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-margin-mobile sm:px-margin">
          <div className="flex items-center gap-8">
            <Link
              href="/"
              onClick={handleBackToTop}
              className="flex items-center gap-2.5"
            >
              <Image src="/images/logo-mark.svg" alt="" width={32} height={32} />
              <span className="font-headline-sm text-headline-sm text-on-surface">
                FlowOps
              </span>
            </Link>

            <nav aria-label="Navigasi halaman utama" className="hidden items-center gap-6 md:flex">
              <a
                href="#cara-kerja"
                className="font-label-lg text-label-lg text-secondary transition-colors duration-150 hover:text-on-surface"
              >
                Cara Kerja
              </a>
              <a
                href="#aturan"
                className="font-label-lg text-label-lg text-secondary transition-colors duration-150 hover:text-on-surface"
              >
                Aturan &amp; Peran
              </a>
              <a
                href="#faq"
                className="font-label-lg text-label-lg text-secondary transition-colors duration-150 hover:text-on-surface"
              >
                FAQ
              </a>
            </nav>
          </div>

          <Link
            href={primaryHref}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-4 py-2 font-label-lg text-label-lg text-on-primary transition-colors duration-150 hover:bg-primary-container"
          >
            {primaryLabel}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </header>

      <main id="konten-utama" tabIndex={-1} className="focus:outline-none">
        {/* Hero */}
        <section
          key={heroKey}
          className="mx-auto max-w-6xl px-margin-mobile pt-14 pb-16 sm:px-margin sm:pt-20 sm:pb-22"
        >
          <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
            <h1 className="animate-hero-up font-headline-xl text-[34px] leading-[1.15] font-bold tracking-tight text-[#102238] sm:text-[46px]">
              Pesanan menumpuk? Tahu mana yang harus ditangani dulu.
            </h1>
            <p
              className="animate-hero-up mt-5 max-w-2xl font-body-lg text-body-lg text-secondary sm:text-[18px] sm:leading-7"
              style={{ animationDelay: "90ms" }}
            >
              Temukan pesanan yang mendekati tenggat atau berkendala, bagi tugas antara Owner dan Operator, lalu pantau tindak lanjutnya dalam satu antrean yang rapi.
            </p>

            <div
              className="animate-hero-up mt-8 flex flex-wrap items-center justify-center gap-3"
              style={{ animationDelay: "170ms" }}
            >
              <Link
                href={primaryHref}
                className="group inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-6 py-2.5 font-label-lg text-label-lg text-on-primary transition-colors duration-150 hover:bg-primary-container"
              >
                {primaryLabel}
                <ArrowRight
                  className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
                  aria-hidden
                />
              </Link>
              <a
                href="#cara-kerja"
                className="inline-flex min-h-11 items-center rounded-lg border border-outline-variant bg-surface-container-lowest px-5 py-2.5 font-label-lg text-label-lg text-on-surface transition-colors duration-150 hover:border-primary/50 hover:text-primary"
              >
                Pelajari Cara Kerja
              </a>
            </div>

            <p
              className="animate-hero-up mt-4 inline-flex items-center gap-1.5 font-body-sm text-body-sm text-secondary"
              style={{ animationDelay: "240ms" }}
            >
              <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden />
              Mendukung impor CSV, webhook simulator, dan kontrol akses berbasis peran.
            </p>
          </div>

          {/* Browser-Framed Product Preview */}
          <div
            className="animate-hero-preview mt-12 overflow-hidden rounded-2xl border border-outline-variant/60 bg-surface-container-lowest shadow-[0_14px_40px_rgba(16,34,56,0.08)]"
            style={{ animationDelay: "280ms" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-container bg-surface-container-low px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="size-2.5 rounded-full bg-outline-variant" aria-hidden />
                <span className="size-2.5 rounded-full bg-outline-variant" aria-hidden />
                <span className="size-2.5 rounded-full bg-outline-variant" aria-hidden />
                <span className="ml-2 font-mono text-xs text-secondary">
                  flowops / antrean
                </span>
              </div>
              <span className="rounded-md bg-surface-container-lowest px-2.5 py-0.5 font-label-sm text-label-sm text-secondary ring-1 ring-outline-variant/50">
                Pratinjau Antrean Operasional
              </span>
            </div>

            <div className="flex flex-col gap-5 p-5 sm:p-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div
                  className="animate-hero-up rounded-xl border border-outline-variant/45 bg-surface-container-lowest p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40"
                  style={{ animationDelay: "380ms" }}
                >
                  <p className="font-label-sm text-label-sm text-secondary">
                    Mendekati Batas Kirim
                  </p>
                  <p className="mt-1 font-headline-md text-headline-md font-numeric-table text-error">
                    EX-01 &amp; EX-02
                  </p>
                  <p className="mt-0.5 font-body-sm text-body-sm text-secondary">
                    Diurutkan dari tenggat WIB terdekat
                  </p>
                </div>
                <div
                  className="animate-hero-up rounded-xl border border-outline-variant/45 bg-surface-container-lowest p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40"
                  style={{ animationDelay: "450ms" }}
                >
                  <p className="font-label-sm text-label-sm text-secondary">
                    Label &amp; Pembatalan
                  </p>
                  <p className="mt-1 font-headline-md text-headline-md font-numeric-table text-on-surface">
                    EX-03 &amp; EX-04
                  </p>
                  <p className="mt-0.5 font-body-sm text-body-sm text-secondary">
                    Pantau batal tertunda dan label resi
                  </p>
                </div>
                <div
                  className="animate-hero-up rounded-xl border border-outline-variant/45 bg-surface-container-lowest p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40"
                  style={{ animationDelay: "520ms" }}
                >
                  <p className="font-label-sm text-label-sm text-secondary">
                    Komplain &amp; Triage
                  </p>
                  <p className="mt-1 font-headline-md text-headline-md font-numeric-table text-primary">
                    EX-05
                  </p>
                  <p className="mt-0.5 font-body-sm text-body-sm text-secondary">
                    Saran AI dengan koreksi manual
                  </p>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-outline-variant/45">
                <div
                  className="animate-hero-up flex flex-col justify-between gap-3 border-b border-surface-container bg-surface-container-lowest p-4 transition-colors duration-150 hover:bg-surface-container-low/40 sm:flex-row sm:items-center"
                  style={{ animationDelay: "580ms" }}
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-numeric-table font-semibold text-on-surface">
                        MP-1001
                      </span>
                      <span className="font-label-md text-label-md text-primary">
                        EX-01
                      </span>
                      <span className="inline-flex items-center gap-1 font-label-sm text-label-sm text-error">
                        <span className="animate-status-pulse size-1.5 rounded-full bg-error" aria-hidden />
                        Kritis
                      </span>
                    </div>
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      Pesanan belum ready-to-ship mendekati batas waktu proses.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 font-numeric-table text-label-md font-semibold text-error">
                      <AlarmClock className="size-3.5" aria-hidden />
                      Sisa 45 mnt (WIB)
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-primary-fixed/50 px-2.5 py-1 font-label-sm text-label-sm text-on-primary-fixed">
                      <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                      Ditangani
                    </span>
                  </div>
                </div>

                <div
                  className="animate-hero-up flex flex-col justify-between gap-3 bg-surface-container-low/50 p-4 transition-colors duration-150 hover:bg-surface-container-low sm:flex-row sm:items-center"
                  style={{ animationDelay: "650ms" }}
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-numeric-table font-semibold text-on-surface">
                        MP-1003
                      </span>
                      <span className="font-label-md text-label-md text-primary">
                        EX-05
                      </span>
                      <span className="inline-flex items-center gap-1 font-label-sm text-label-sm text-on-surface-variant">
                        <span className="size-1.5 rounded-full bg-amber-600" aria-hidden />
                        Tinggi
                      </span>
                    </div>
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      Komplain barang rusak dilaporkan pembeli, siap untuk triage dan tindak lanjut.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 font-numeric-table text-label-md text-secondary">
                      <Clock className="size-3.5" aria-hidden />
                      Menunggu verifikasi
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-success-container px-2.5 py-1 font-label-sm text-label-sm text-on-success-container">
                      <span className="size-1.5 rounded-full bg-success" aria-hidden />
                      Audit tercatat
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Problem Section (Asymmetric Split) */}
        <section className="border-t border-outline-variant/40 bg-surface-container-lowest py-16 sm:py-20">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-margin-mobile sm:px-margin lg:grid-cols-12">
            <div className="flex flex-col gap-3 lg:col-span-5">
              <h2 className="font-headline-xl-mobile text-headline-xl-mobile text-[#102238] sm:font-headline-xl sm:text-headline-xl">
                Tiga kendala harian yang sering luput dari pantauan
              </h2>
              <p className="font-body-md text-body-md text-secondary">
                Saat pesanan harian meningkat, pemeriksaan manual lewat spreadsheet membuat pesanan mendesak mudah tertimbun dan tidak memiliki penanggung jawab jelas.
              </p>
            </div>

            <div className="flex flex-col divide-y divide-surface-container lg:col-span-7">
              {problems.map((item) => (
                <div key={item.title} className="flex flex-col gap-1.5 py-5 first:pt-0 last:pb-0">
                  <h3 className="font-headline-sm text-headline-sm text-on-surface">
                    {item.title}
                  </h3>
                  <p className="font-body-md text-body-md text-secondary">
                    {item.detail}
                  </p>
                  <p className="mt-1 font-label-md text-label-md text-primary">
                    {item.rules}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Editorial Split Section with Real Warehouse Photo */}
        <section className="border-t border-outline-variant/40 bg-surface py-16 sm:py-20">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-margin-mobile sm:px-margin lg:grid-cols-12">
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-outline-variant/45 lg:col-span-6">
              <Image
                src={landingWarehouseImg}
                alt="Tim gudang toko daring mengemas dan menyiapkan pesanan untuk ekspedisi"
                fill
                sizes="(min-width: 1024px) 640px, 100vw"
                className="object-cover object-center"
              />
              <div className="absolute inset-0 bg-linear-to-t from-[#102238]/85 via-[#102238]/20 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                <p className="font-label-sm text-label-sm text-white/80">
                  Operasional Penjual Daring
                </p>
                <p className="mt-1 font-headline-md text-headline-md">
                  Dari Gudang ke Ekspedisi Tepat Waktu
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-4 lg:col-span-6">
              <h2 className="font-headline-xl-mobile text-headline-xl-mobile text-[#102238] sm:font-headline-xl sm:text-headline-xl">
                Dirancang sederhana agar operasional tetap rapi setiap hari
              </h2>
              <p className="font-body-md text-body-md text-secondary">
                FlowOps memusatkan alur kerja yang paling dibutuhkan tim gudang dan admin toko: tahu pesanan mana yang bermasalah, siapa yang menangani, dan bukti penyelesaiannya.
              </p>
              <ul className="mt-2 flex flex-col gap-3">
                {[
                  "Impor CSV dengan preview validasi dan pencegahan data duplikat",
                  "Pembagian akses jelas antara Owner dan Operator",
                  "Riwayat tindakan dan koreksi triage tersimpan dalam audit log",
                ].map((point) => (
                  <li key={point} className="flex items-start gap-2.5 font-body-md text-body-md text-on-surface">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary-fixed text-primary">
                      <Check className="size-3.5" aria-hidden />
                    </span>
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Three-Step Workflow */}
        <section
          id="cara-kerja"
          className="scroll-mt-20 border-t border-outline-variant/40 bg-surface-container-lowest py-16 sm:py-20"
        >
          <div className="mx-auto max-w-6xl px-margin-mobile sm:px-margin">
            <div className="max-w-2xl">
              <h2 className="font-headline-xl-mobile text-headline-xl-mobile text-[#102238] sm:font-headline-xl sm:text-headline-xl">
                Cara Kerja FlowOps
              </h2>
              <p className="mt-2 font-body-md text-body-md text-secondary">
                Tiga langkah utama dari data pesanan masuk sampai kendala selesai ditangani.
              </p>
            </div>

            <ol className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
              {workflowSteps.map((item) => (
                <li
                  key={item.step}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-outline-variant/45 bg-surface p-6"
                >
                  <div className="flex flex-col gap-2.5">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-primary font-numeric-table text-label-lg font-semibold text-on-primary">
                      {item.step}
                    </span>
                    <h3 className="font-headline-sm text-headline-sm text-on-surface">
                      {item.title}
                    </h3>
                    <p className="font-body-md text-body-md text-secondary">
                      {item.description}
                    </p>
                  </div>
                  <span className="border-t border-surface-container-high pt-3 font-label-sm text-label-sm text-primary">
                    {item.meta}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Rules Catalog + Role Matrix */}
        <section
          id="aturan"
          className="scroll-mt-20 border-t border-outline-variant/40 bg-surface py-16 sm:py-20"
        >
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-margin-mobile sm:px-margin lg:grid-cols-12">
            <div className="flex flex-col gap-4 lg:col-span-7">
              <div>
                <h2 className="font-headline-lg text-headline-lg text-[#102238]">
                  Lima Aturan Deteksi Operasional
                </h2>
                <p className="mt-1 font-body-md text-body-md text-secondary">
                  Setiap exception menyertakan kode aturan dan alasan yang dapat dijelaskan.
                </p>
              </div>

              <div className="overflow-hidden rounded-xl border border-outline-variant/45 bg-surface-container-lowest">
                <ul className="divide-y divide-surface-container">
                  {ruleCatalog.map((rule) => (
                    <li
                      key={rule.code}
                      className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-numeric-table text-label-lg font-semibold text-primary">
                          {rule.code}
                        </span>
                        <span className="font-label-lg text-label-lg text-on-surface">
                          {rule.name}
                        </span>
                      </div>
                      <span className="font-body-sm text-body-sm text-secondary">
                        {rule.trigger}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex flex-col gap-4 lg:col-span-5">
              <div>
                <h2 className="font-headline-lg text-headline-lg text-[#102238]">
                  Pembagian Peran Jelas
                </h2>
                <p className="mt-1 font-body-md text-body-md text-secondary">
                  Otorisasi ditegakkan di sisi server pada setiap permintaan API.
                </p>
              </div>

              <div className="flex flex-col divide-y divide-surface-container rounded-xl border border-outline-variant/45 bg-surface-container-lowest">
                <div className="flex flex-col gap-1.5 p-5">
                  <div className="flex items-center gap-2">
                    <UserCheck className="size-4 text-primary" aria-hidden />
                    <h3 className="font-label-lg text-label-lg text-on-surface">
                      Owner (Pemilik Toko)
                    </h3>
                  </div>
                  <p className="font-body-sm text-body-sm text-secondary">
                    Mengimpor data CSV dan webhook, melihat seluruh antrean toko, menugaskan operator, dan memantau progres penyelesaian.
                  </p>
                </div>

                <div className="flex flex-col gap-1.5 p-5">
                  <div className="flex items-center gap-2">
                    <UserCheck className="size-4 text-secondary" aria-hidden />
                    <h3 className="font-label-lg text-label-lg text-on-surface">
                      Operator (Tim Gudang &amp; CS)
                    </h3>
                  </div>
                  <p className="font-body-sm text-body-sm text-secondary">
                    Fokus pada antrean terbuka dan tugas milik sendiri, melakukan claim, mengisi koreksi triage komplain, serta menyelesaikan exception dengan catatan wajib.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section
          id="faq"
          className="scroll-mt-20 border-t border-outline-variant/40 bg-surface-container-lowest py-16 sm:py-20"
        >
          <div className="mx-auto max-w-3xl px-margin-mobile sm:px-margin">
            <h2 className="font-headline-xl-mobile text-headline-xl-mobile text-[#102238] sm:font-headline-xl sm:text-headline-xl">
              Pertanyaan Umum
            </h2>
            <p className="mt-2 font-body-md text-body-md text-secondary">
              Informasi ringkas seputar format impor, perhitungan prioritas, dan batasan versi demo.
            </p>

            <div className="mt-8 flex flex-col divide-y divide-surface-container rounded-xl border border-outline-variant/45 bg-surface-container-lowest">
              {faqs.map((faq) => (
                <details key={faq.question} className="group p-5">
                  <summary className="flex list-none items-center justify-between gap-4 font-label-lg text-label-lg text-on-surface">
                    <span>{faq.question}</span>
                    <ChevronDown
                      className="size-4 shrink-0 text-secondary transition-transform duration-150 group-open:rotate-180"
                      aria-hidden
                    />
                  </summary>
                  <p className="mt-3 font-body-md text-body-md text-secondary">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Dark Navy Final CTA + Footer */}
        <footer className="bg-[#102238] text-white">
          <div className="mx-auto max-w-6xl px-margin-mobile py-16 sm:px-margin">
            <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
              <div className="max-w-xl">
                <h2 className="font-headline-xl-mobile text-headline-xl-mobile text-white sm:font-headline-xl sm:text-headline-xl">
                  Dari catatan manual yang tercecer ke antrean kerja yang terkendali.
                </h2>
                <p className="mt-3 font-body-md text-body-md text-white/75">
                  Masuk menggunakan akun Owner atau Operator untuk langsung mencoba impor data, antrean prioritas, penugasan, dan koreksi triage.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={primaryHref}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary-container px-5 py-2.5 font-label-lg text-label-lg text-white transition-colors duration-150 hover:bg-primary"
                >
                  {primaryLabel}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
                <a
                  href="https://kuchikamizake05.github.io/FlowOps/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center rounded-lg border border-white/25 px-5 py-2.5 font-label-lg text-label-lg text-white transition-colors duration-150 hover:bg-white/10"
                >
                  Dokumentasi Proyek
                </a>
              </div>
            </div>

            <div className="mt-12 flex flex-col justify-between gap-4 border-t border-white/15 pt-6 sm:flex-row sm:items-center">
              <Link
                href="/"
                onClick={handleBackToTop}
                className="flex items-center gap-2.5"
              >
                <Image src="/images/logo-mark.svg" alt="" width={26} height={26} />
                <span className="font-label-lg text-label-lg text-white">FlowOps</span>
              </Link>

              <div className="flex flex-wrap items-center gap-5 font-body-sm text-body-sm text-white/75">
                <a href="#cara-kerja" className="hover:text-white">
                  Cara Kerja
                </a>
                <a href="#aturan" className="hover:text-white">
                  Aturan &amp; Peran
                </a>
                <a href="#faq" className="hover:text-white">
                  FAQ
                </a>
                <Link href="/login" className="hover:text-white">
                  Masuk
                </Link>
              </div>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
