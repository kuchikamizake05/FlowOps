"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";

import {
  persistCsvAction,
  previewCsvAction,
} from "@/lib/actions/ingestion";
import { formatWibDateTime } from "@/lib/queue";
import type { CsvPersistResponse, CsvPreviewResponse } from "@/lib/types";

const MAX_CSV_BYTES = 256 * 1024;

function toWibOffsetIso(date: Date): string {
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  return `${new Date(wibMs).toISOString().slice(0, 19)}+07:00`;
}

function buildSampleCsv(): string {
  const now = new Date();
  const in45Min = new Date(now.getTime() + 45 * 60 * 1000);
  const in30Min = new Date(now.getTime() + 30 * 60 * 1000);
  const stamp = String(Math.floor(now.getTime() / 1000)).slice(-5);

  return [
    "source_event_id,marketplace_order_id,event_type,status,occurred_at,processing_deadline,handoff_deadline,requires_shipping_label,shipping_label_ready,complaint_text",
    `csv-evt-${stamp}-1,SIM-ORD-${stamp}1,order_updated,processing,${toWibOffsetIso(now)},${toWibOffsetIso(in45Min)},,,,`,
    `csv-evt-${stamp}-2,SIM-ORD-${stamp}2,order_updated,ready_to_ship,${toWibOffsetIso(now)},,${toWibOffsetIso(in30Min)},true,true,`,
    `csv-evt-${stamp}-3,SIM-ORD-${stamp}3,order_updated,ready_to_ship,${toWibOffsetIso(now)},,,true,false,`,
    `csv-evt-${stamp}-4,SIM-ORD-${stamp}4,complaint_received,shipped,${toWibOffsetIso(now)},,,,,"Kemasan penyok saat diterima, mohon tindak lanjut."`,
  ].join("\n");
}

function getUtf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export default function CsvImportPanel() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inFlightRef = useRef(false);

  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<"preview" | "persist" | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<{
    sourceText: string;
    result: CsvPreviewResponse;
  } | null>(null);
  const [persistResult, setPersistResult] = useState<CsvPersistResponse | null>(
    null,
  );

  const byteSize = getUtf8ByteLength(csvText);
  const sizeExceeded = byteSize > MAX_CSV_BYTES;
  const previewIsFresh =
    previewState !== null && previewState.sourceText === csvText;
  const canConfirmPersist =
    previewIsFresh &&
    previewState.result.valid > 0 &&
    !sizeExceeded &&
    submitting === null;

  function handleTextChange(next: string) {
    setCsvText(next);
    setErrorMessage(null);
    setPersistResult(null);
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setPersistResult(null);

    if (file.size > MAX_CSV_BYTES) {
      setErrorMessage(
        `File "${file.name}" berukuran ${(file.size / 1024).toFixed(1)} KiB, melebihi batas maksimal 256 KiB.`,
      );
      e.target.value = "";
      return;
    }

    const content = await file.text();
    setFileName(file.name);
    setCsvText(content);
    setPreviewState(null);
  }

  function handleLoadSample() {
    const sample = buildSampleCsv();
    setFileName("contoh-pesanan-sintetis.csv");
    setCsvText(sample);
    setErrorMessage(null);
    setPreviewState(null);
    setPersistResult(null);
  }

  function handleDownloadTemplate() {
    const blob = new Blob([buildSampleCsv()], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "flowops-contoh-impor.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function handleClear() {
    setCsvText("");
    setFileName(null);
    setErrorMessage(null);
    setPreviewState(null);
    setPersistResult(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handlePreview() {
    if (inFlightRef.current || !csvText.trim() || sizeExceeded) return;
    inFlightRef.current = true;
    setSubmitting("preview");
    setErrorMessage(null);
    setPersistResult(null);

    try {
      const res = await previewCsvAction(csvText);
      if (!res.ok) {
        if (res.code === "unauthorized") {
          router.replace("/api/auth/clear");
          return;
        }
        setPreviewState(null);
        setErrorMessage(res.error);
        return;
      }
      setPreviewState({ sourceText: csvText, result: res.data });
    } catch {
      setErrorMessage(
        "Gagal menghubungi server saat memvalidasi CSV. Periksa koneksi Anda.",
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(null);
    }
  }

  async function handlePersist() {
    if (inFlightRef.current || !canConfirmPersist) return;
    inFlightRef.current = true;
    setSubmitting("persist");
    setErrorMessage(null);

    try {
      const res = await persistCsvAction(csvText);
      if (!res.ok) {
        if (res.code === "unauthorized") {
          router.replace("/api/auth/clear");
          return;
        }
        setErrorMessage(res.error);
        return;
      }
      setPersistResult(res.data);
    } catch {
      setErrorMessage(
        "Gagal menyimpan data CSV ke server. Periksa koneksi lalu coba lagi.",
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(null);
    }
  }

  return (
    <div className="flex flex-col gap-space-lg">
      {/* Input & Upload Area */}
      <section
        aria-label="Unggah atau tempel data CSV"
        className="flex flex-col gap-space-md rounded-xl border border-outline-variant/45 bg-surface-container-lowest p-space-lg"
      >
        <div className="flex flex-col justify-between gap-space-sm sm:flex-row sm:items-center">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-headline-md text-headline-md text-on-surface">
              Impor CSV Pesanan
            </h2>
            <p className="font-body-sm text-body-sm text-secondary">
              Maksimal 256 KiB dan 1000 baris. Validasi preview sebelum simpan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submitting !== null}
              onClick={handleLoadSample}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-secondary-container px-3 py-2 font-label-md text-label-md text-on-secondary-container transition-colors hover:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
            >
              <Sparkles className="size-4" aria-hidden />
              Muat Contoh CSV
            </button>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-surface-container px-3 py-2 font-label-md text-label-md text-on-surface transition-colors hover:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Download className="size-4" aria-hidden />
              Unduh Contoh
            </button>
          </div>
        </div>

        {/* File Picker Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-outline-variant bg-surface-container-low p-space-md">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-container-lowest text-primary shadow-2xs">
              <FileSpreadsheet className="size-5" aria-hidden />
            </span>
            <div className="flex flex-col">
              <span className="font-label-lg text-label-lg text-on-surface">
                {fileName ?? "Pilih file .csv dari komputer"}
              </span>
              <span className="font-body-sm text-body-sm text-secondary">
                Header wajib: source_event_id, marketplace_order_id, event_type, status, occurred_at
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              id="csv-file-input"
              type="file"
              accept=".csv,text/csv"
              disabled={submitting !== null}
              onChange={handleFileSelect}
              className="sr-only"
            />
            <label
              htmlFor="csv-file-input"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3 py-2 font-label-md text-label-md text-primary shadow-2xs transition-colors hover:bg-surface-container focus-within:outline-2 focus-within:outline-primary"
            >
              <FileUp className="size-4" aria-hidden />
              Pilih File CSV
            </label>
            {csvText && (
              <button
                type="button"
                disabled={submitting !== null}
                onClick={handleClear}
                aria-label="Bersihkan isi CSV"
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-2 font-label-md text-label-md text-secondary transition-colors hover:bg-error-container hover:text-on-error-container disabled:opacity-50"
              >
                <Trash2 className="size-4" aria-hidden />
                Bersihkan
              </button>
            )}
          </div>
        </div>

        {/* Raw CSV Editor */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="csv-raw-textarea"
              className="font-label-md text-label-md text-on-surface"
            >
              Isi CSV Mentah (dikirim sebagai <code className="font-mono text-xs">text/csv</code>)
            </label>
            <span
              className={`font-numeric-table text-label-sm ${
                sizeExceeded ? "font-semibold text-error" : "text-secondary"
              }`}
            >
              {(byteSize / 1024).toFixed(1)} KiB / 256 KiB
            </span>
          </div>
          <textarea
            id="csv-raw-textarea"
            rows={7}
            spellCheck={false}
            disabled={submitting !== null}
            value={csvText}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="source_event_id,marketplace_order_id,event_type,status,occurred_at,processing_deadline,complaint_text"
            className={`w-full rounded-lg border bg-surface-container-lowest p-3 font-mono text-xs text-on-surface placeholder:text-outline focus-visible:outline-2 focus-visible:outline-offset-1 disabled:opacity-60 ${
              sizeExceeded
                ? "border-error focus-visible:outline-error"
                : "border-outline-variant focus-visible:border-primary focus-visible:outline-primary"
            }`}
          />
          {sizeExceeded && (
            <p role="alert" className="font-body-sm text-body-sm text-error">
              Ukuran CSV melebihi batas 256 KiB. Kurangi jumlah baris terlebih dahulu.
            </p>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="font-body-sm text-body-sm text-secondary">
            {previewState && !previewIsFresh
              ? "Isi CSV berubah sejak preview terakhir. Jalankan validasi ulang sebelum menyimpan."
              : "Langkah 1: Validasi dulu tanpa mengubah database. Langkah 2: Konfirmasi simpan."}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submitting !== null || !csvText.trim() || sizeExceeded}
              onClick={handlePreview}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-secondary-container px-4 py-2 font-label-lg text-label-lg text-on-secondary-container transition-colors hover:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting === "preview" && (
                <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
              )}
              {submitting === "preview" ? "Memvalidasi..." : "Validasi & Preview CSV"}
            </button>

            <button
              type="button"
              disabled={!canConfirmPersist}
              onClick={handlePersist}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 py-2 font-label-lg text-label-lg text-on-primary shadow-sm transition-colors hover:bg-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting === "persist" ? (
                <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
              ) : (
                <Send className="size-4" aria-hidden />
              )}
              {submitting === "persist"
                ? "Menyimpan ke database..."
                : "Konfirmasi & Simpan"}
            </button>
          </div>
        </div>
      </section>

      {/* Error Alert */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl bg-error-container p-space-md text-on-error-container"
        >
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-error" aria-hidden />
          <p className="font-body-md text-body-md">{errorMessage}</p>
        </div>
      )}

      {/* Persist Success Summary */}
      {persistResult && (
        <section
          role="status"
          aria-label="Hasil penyimpanan CSV"
          className="flex flex-col gap-space-md rounded-xl border border-primary/25 bg-primary-fixed/40 p-space-lg"
        >
          <div className="flex flex-col justify-between gap-space-sm sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <div className="flex flex-col">
                <h3 className="font-headline-md text-headline-md text-on-surface">
                  Impor CSV Selesai Diproses
                </h3>
                <p className="font-body-sm text-body-sm text-secondary">
                  Event yang diterima sudah disimpan ke database dan dievaluasi oleh rules engine.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/antrean"
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 font-label-md text-label-md text-on-primary shadow-sm transition-colors hover:bg-primary-container"
              >
                Lihat Antrean Exception
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link
                href="/antrean?status=open"
                className="inline-flex items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3 py-2 font-label-md text-label-md text-primary shadow-2xs transition-colors hover:bg-surface-container"
              >
                Filter Status Baru
              </Link>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-space-sm sm:grid-cols-4">
            <div className="rounded-lg bg-surface-container-lowest p-3 shadow-2xs">
              <dt className="font-label-sm text-label-sm text-secondary">Diterima (Accepted)</dt>
              <dd className="font-numeric-table text-xl font-bold text-primary">
                {persistResult.accepted}
              </dd>
            </div>
            <div className="rounded-lg bg-surface-container-lowest p-3 shadow-2xs">
              <dt className="font-label-sm text-label-sm text-secondary">Duplikat (Duplicates)</dt>
              <dd className="font-numeric-table text-xl font-bold text-on-surface">
                {persistResult.duplicates}
              </dd>
            </div>
            <div className="rounded-lg bg-surface-container-lowest p-3 shadow-2xs">
              <dt className="font-label-sm text-label-sm text-secondary">Ditolak (Invalid)</dt>
              <dd className="font-numeric-table text-xl font-bold text-error">
                {persistResult.invalid}
              </dd>
            </div>
            <div className="rounded-lg bg-surface-container-lowest p-3 shadow-2xs">
              <dt className="font-label-sm text-label-sm text-secondary">Terlambat (Stale)</dt>
              <dd className="font-numeric-table text-xl font-bold text-secondary">
                {persistResult.stale}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {/* Preview Validation Summary */}
      {previewIsFresh && (
        <section
          aria-label="Hasil validasi preview CSV"
          className="flex flex-col gap-space-md rounded-xl border border-outline-variant/45 bg-surface-container-lowest p-space-lg"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-0.5">
              <h3 className="font-headline-md text-headline-md text-on-surface">
                Hasil Preview Validasi
              </h3>
              <p className="font-body-sm text-body-sm text-secondary">
                Database belum berubah. Periksa ringkasan baris valid dan error di bawah sebelum konfirmasi simpan.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-surface-container px-2.5 py-1 font-numeric-table text-label-sm text-on-surface">
                Total: {previewState.result.total}
              </span>
              <span className="rounded-full bg-primary-fixed px-2.5 py-1 font-numeric-table text-label-sm text-on-primary-fixed">
                Valid: {previewState.result.valid}
              </span>
              <span
                className={`rounded-full px-2.5 py-1 font-numeric-table text-label-sm ${
                  previewState.result.invalid > 0
                    ? "bg-error-container text-on-error-container"
                    : "bg-surface-container text-secondary"
                }`}
              >
                Error: {previewState.result.invalid}
              </span>
            </div>
          </div>

          {previewState.result.errors.length > 0 && (
            <div className="flex flex-col gap-2 rounded-xl border border-error/30 bg-error-container/30 p-space-md">
              <h4 className="font-label-lg text-label-lg text-error">
                Daftar Baris Error ({previewState.result.errors.length} baris)
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left font-body-sm text-body-sm">
                  <thead>
                    <tr className="border-b border-error/20 font-label-sm text-label-sm text-secondary uppercase">
                      <th className="py-2 pr-4">Baris</th>
                      <th className="py-2 pr-4">Kolom</th>
                      <th className="py-2">Keterangan Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-error/10">
                    {previewState.result.errors.map((rowErr, idx) =>
                      rowErr.fields.map((fieldErr, fIdx) => (
                        <tr key={`${rowErr.line}-${idx}-${fIdx}`}>
                          <td className="py-2 pr-4 font-numeric-table font-semibold text-error">
                            #{rowErr.line}
                          </td>
                          <td className="py-2 pr-4 font-mono text-xs text-on-surface">
                            {fieldErr.field}
                          </td>
                          <td className="py-2 text-on-surface">{fieldErr.message}</td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {previewState.result.events.length > 0 && (
            <div className="flex flex-col gap-2">
              <h4 className="font-label-lg text-label-lg text-on-surface">
                Pratinjau Baris Valid
              </h4>
              <div className="overflow-x-auto rounded-lg border border-surface-container">
                <table className="w-full border-collapse text-left font-body-sm text-body-sm">
                  <thead className="bg-surface-container-low font-label-sm text-label-sm text-secondary uppercase">
                    <tr>
                      <th className="px-3 py-2">ID Event</th>
                      <th className="px-3 py-2">ID Pesanan</th>
                      <th className="px-3 py-2">Event</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Waktu Event (WIB)</th>
                      <th className="px-3 py-2">Tenggat (WIB)</th>
                      <th className="px-3 py-2">Label Pengiriman</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-container">
                    {previewState.result.events.slice(0, 20).map((ev) => (
                      <tr key={`${ev.sourceEventId}-${ev.marketplaceOrderId}`}>
                        <td className="px-3 py-2 font-mono text-xs">{ev.sourceEventId}</td>
                        <td className="px-3 py-2 font-numeric-table font-semibold">
                          {ev.marketplaceOrderId}
                        </td>
                        <td className="px-3 py-2">{ev.eventType}</td>
                        <td className="px-3 py-2">{ev.status}</td>
                        <td className="px-3 py-2 font-numeric-table">
                          {formatWibDateTime(ev.occurredAt)}
                        </td>
                        <td className="px-3 py-2 font-numeric-table">
                          {ev.processingDeadline
                            ? formatWibDateTime(ev.processingDeadline)
                            : ev.handoffDeadline
                              ? `Serah: ${formatWibDateTime(ev.handoffDeadline)}`
                              : "Tanpa tenggat"}
                        </td>
                        <td className="px-3 py-2">
                          {ev.requiresShippingLabel === undefined &&
                          ev.shippingLabelReady === undefined
                            ? "-"
                            : ev.shippingLabelReady
                              ? "Siap"
                              : ev.requiresShippingLabel
                                ? "Belum siap"
                                : "Tidak wajib"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {previewState.result.events.length > 20 && (
                <p className="font-body-sm text-body-sm text-secondary">
                  Menampilkan 20 baris valid pertama dari total {previewState.result.events.length} baris valid.
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
