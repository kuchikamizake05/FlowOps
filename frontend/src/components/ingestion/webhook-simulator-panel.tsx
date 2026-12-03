"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";

import {
  persistWebhookAction,
  previewWebhookAction,
  type WebhookInputPayload,
} from "@/lib/actions/ingestion";
import { isoToWibInputValue, wibInputValueToIso } from "@/lib/queue";
import type {
  IngestionEventType,
  IngestionOrderStatus,
  ValidationFieldError,
  WebhookPersistResponse,
  WebhookPreviewResponse,
} from "@/lib/types";

const EVENT_TYPES: { value: IngestionEventType; label: string }[] = [
  { value: "order_created", label: "order_created (Pesanan Dibuat)" },
  { value: "order_updated", label: "order_updated (Pembaruan Pesanan)" },
  { value: "complaint_received", label: "complaint_received (Komplain Masuk)" },
  { value: "return_requested", label: "return_requested (Pengajuan Retur)" },
];

const ORDER_STATUSES: { value: IngestionOrderStatus; label: string }[] = [
  { value: "new", label: "new (Baru)" },
  { value: "processing", label: "processing (Diproses)" },
  { value: "ready_to_ship", label: "ready_to_ship (Siap Kirim)" },
  { value: "shipped", label: "shipped (Dikirim)" },
  { value: "completed", label: "completed (Selesai)" },
  { value: "cancelled", label: "cancelled (Dibatalkan)" },
  { value: "cancellation_pending", label: "cancellation_pending (Batal Tertunda)" },
  { value: "return_pending", label: "return_pending (Retur Tertunda)" },
];

function nowWibLocal(offsetMinutes = 0): string {
  const target = new Date(Date.now() + offsetMinutes * 60 * 1000);
  return isoToWibInputValue(target.toISOString());
}

function makeEventId(): string {
  return `wh-sim-${Date.now().toString().slice(-6)}`;
}

export default function WebhookSimulatorPanel() {
  const router = useRouter();
  const inFlightRef = useRef(false);

  const [sourceEventId, setSourceEventId] = useState(() => makeEventId());
  const [marketplaceOrderId, setMarketplaceOrderId] = useState("SIM-WH-1001");
  const [eventType, setEventType] = useState<IngestionEventType>("order_updated");
  const [status, setStatus] = useState<IngestionOrderStatus>("processing");
  const [occurredAtLocal, setOccurredAtLocal] = useState(() => nowWibLocal(0));
  const [deadlineLocal, setDeadlineLocal] = useState(() => nowWibLocal(45));
  const [handoffDeadlineLocal, setHandoffDeadlineLocal] = useState("");
  const [requiresShippingLabel, setRequiresShippingLabel] = useState<"" | "true" | "false">("");
  const [shippingLabelReady, setShippingLabelReady] = useState<"" | "true" | "false">("");
  const [complaintText, setComplaintText] = useState("");

  const [submitting, setSubmitting] = useState<"preview" | "persist" | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ValidationFieldError[]>([]);
  const [previewResult, setPreviewResult] =
    useState<WebhookPreviewResponse | null>(null);
  const [persistResult, setPersistResult] =
    useState<WebhookPersistResponse | null>(null);

  function applyPreset(preset: "ex01" | "ex03" | "ex04" | "ex05") {
    const suffix = Date.now().toString().slice(-4);
    setErrorMessage(null);
    setFieldErrors([]);
    setPreviewResult(null);
    setPersistResult(null);

    if (preset === "ex01") {
      setSourceEventId(`wh-ex01-${suffix}`);
      setMarketplaceOrderId(`SIM-EX01-${suffix}`);
      setEventType("order_updated");
      setStatus("processing");
      setOccurredAtLocal(nowWibLocal(0));
      setDeadlineLocal(nowWibLocal(40));
      setHandoffDeadlineLocal("");
      setRequiresShippingLabel("");
      setShippingLabelReady("");
      setComplaintText("");
    } else if (preset === "ex03") {
      setSourceEventId(`wh-ex03-${suffix}`);
      setMarketplaceOrderId(`SIM-EX03-${suffix}`);
      setEventType("order_updated");
      setStatus("cancellation_pending");
      setOccurredAtLocal(nowWibLocal(0));
      setDeadlineLocal(nowWibLocal(90));
      setHandoffDeadlineLocal("");
      setRequiresShippingLabel("");
      setShippingLabelReady("");
      setComplaintText("");
    } else if (preset === "ex04") {
      setSourceEventId(`wh-ex04-${suffix}`);
      setMarketplaceOrderId(`SIM-EX04-${suffix}`);
      setEventType("order_updated");
      setStatus("ready_to_ship");
      setOccurredAtLocal(nowWibLocal(0));
      setDeadlineLocal("");
      setHandoffDeadlineLocal(nowWibLocal(50));
      setRequiresShippingLabel("true");
      setShippingLabelReady("false");
      setComplaintText("");
    } else {
      setSourceEventId(`wh-ex05-${suffix}`);
      setMarketplaceOrderId(`SIM-EX05-${suffix}`);
      setEventType("complaint_received");
      setStatus("shipped");
      setOccurredAtLocal(nowWibLocal(0));
      setDeadlineLocal("");
      setHandoffDeadlineLocal("");
      setRequiresShippingLabel("");
      setShippingLabelReady("");
      setComplaintText("Produk yang datang tidak sesuai warna pesanan, mohon penukaran.");
    }
  }

  function buildPayload(): WebhookInputPayload | null {
    const occurredAtIso = wibInputValueToIso(occurredAtLocal);
    if (!occurredAtIso) {
      setErrorMessage("Waktu kejadian (occurredAt) wajib diisi dengan format tanggal dan jam yang valid.");
      return null;
    }
    const deadlineIso = deadlineLocal.trim()
      ? wibInputValueToIso(deadlineLocal) ?? null
      : null;
    const handoffIso = handoffDeadlineLocal.trim()
      ? wibInputValueToIso(handoffDeadlineLocal)
      : undefined;

    return {
      sourceEventId,
      marketplaceOrderId,
      eventType,
      status,
      occurredAt: occurredAtIso,
      processingDeadline: deadlineIso,
      handoffDeadline: handoffIso,
      requiresShippingLabel:
        requiresShippingLabel === "" ? undefined : requiresShippingLabel === "true",
      shippingLabelReady:
        shippingLabelReady === "" ? undefined : shippingLabelReady === "true",
      complaintText: complaintText.trim() || undefined,
    };
  }

  async function handlePreview() {
    if (inFlightRef.current) return;
    setErrorMessage(null);
    setFieldErrors([]);
    setPersistResult(null);

    const payload = buildPayload();
    if (!payload) return;

    inFlightRef.current = true;
    setSubmitting("preview");
    try {
      const res = await previewWebhookAction(payload);
      if (!res.ok) {
        if (res.code === "unauthorized") {
          router.replace("/api/auth/clear");
          return;
        }
        setPreviewResult(null);
        setErrorMessage(res.error);
        setFieldErrors(res.fields ?? []);
        return;
      }
      setPreviewResult(res.data);
    } catch {
      setErrorMessage(
        "Gagal menghubungi server saat memvalidasi webhook. Periksa koneksi Anda.",
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(null);
    }
  }

  async function handlePersist(e: React.FormEvent) {
    e.preventDefault();
    if (inFlightRef.current) return;
    setErrorMessage(null);
    setFieldErrors([]);

    const payload = buildPayload();
    if (!payload) return;

    inFlightRef.current = true;
    setSubmitting("persist");
    try {
      const res = await persistWebhookAction(payload);
      if (!res.ok) {
        if (res.code === "unauthorized") {
          router.replace("/api/auth/clear");
          return;
        }
        setErrorMessage(res.error);
        setFieldErrors(res.fields ?? []);
        return;
      }
      setPersistResult(res.data);
    } catch {
      setErrorMessage(
        "Gagal mengirim webhook ke server. Periksa koneksi lalu coba lagi.",
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(null);
    }
  }

  return (
    <div className="flex flex-col gap-space-lg">
      <form
        onSubmit={handlePersist}
        className="flex flex-col gap-space-md rounded-xl border border-outline-variant/45 bg-surface-container-lowest p-space-lg"
      >
        <div className="flex flex-col justify-between gap-space-sm sm:flex-row sm:items-center">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-headline-md text-headline-md text-on-surface">
              Webhook Simulator
            </h2>
            <p className="font-body-sm text-body-sm text-secondary">
              Kirim event pesanan untuk uji aturan dan duplikasi.
            </p>
          </div>
        </div>

        {/* Preset Synthetic Scenarios */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-container-low p-3">
          <span className="inline-flex items-center gap-1 font-label-sm text-label-sm text-secondary">
            <Sparkles className="size-3.5 text-primary" aria-hidden />
            Isi contoh skenario:
          </span>
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => applyPreset("ex01")}
            className="cursor-pointer rounded-lg bg-surface-container-lowest px-2.5 py-1.5 font-label-sm text-label-sm text-on-surface shadow-2xs transition-colors hover:bg-surface-container"
          >
            Mendekati Tenggat (EX-01)
          </button>
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => applyPreset("ex03")}
            className="cursor-pointer rounded-lg bg-surface-container-lowest px-2.5 py-1.5 font-label-sm text-label-sm text-on-surface shadow-2xs transition-colors hover:bg-surface-container"
          >
            Batal Tertunda (EX-03)
          </button>
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => applyPreset("ex04")}
            className="cursor-pointer rounded-lg bg-surface-container-lowest px-2.5 py-1.5 font-label-sm text-label-sm text-on-surface shadow-2xs transition-colors hover:bg-surface-container"
          >
            Label Belum Siap (EX-04)
          </button>
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => applyPreset("ex05")}
            className="cursor-pointer rounded-lg bg-surface-container-lowest px-2.5 py-1.5 font-label-sm text-label-sm text-on-surface shadow-2xs transition-colors hover:bg-surface-container"
          >
            Komplain Pembeli (EX-05)
          </button>
        </div>

        {/* Form Fields */}
        <div className="grid grid-cols-1 gap-space-md sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="wh-source-event-id"
                className="font-label-md text-label-md text-on-surface"
              >
                ID Event Sumber <span className="text-error">*</span>
              </label>
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => setSourceEventId(makeEventId())}
                className="inline-flex cursor-pointer items-center gap-1 font-label-sm text-label-sm text-primary hover:underline"
              >
                <RefreshCw className="size-3" aria-hidden />
                ID Baru
              </button>
            </div>
            <input
              id="wh-source-event-id"
              type="text"
              required
              maxLength={128}
              disabled={submitting !== null}
              value={sourceEventId}
              onChange={(e) => setSourceEventId(e.target.value)}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-mono text-sm text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
            />
            <span className="font-body-sm text-body-sm text-secondary">
              Mengirim ulang ID dan isi yang sama akan terdeteksi sebagai duplikat aman.
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="wh-order-id"
              className="font-label-md text-label-md text-on-surface"
            >
              ID Pesanan Marketplace <span className="text-error">*</span>
            </label>
            <input
              id="wh-order-id"
              type="text"
              required
              maxLength={128}
              disabled={submitting !== null}
              value={marketplaceOrderId}
              onChange={(e) => setMarketplaceOrderId(e.target.value)}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-mono text-sm text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="wh-event-type"
              className="font-label-md text-label-md text-on-surface"
            >
              Jenis Event <span className="text-error">*</span>
            </label>
            <select
              id="wh-event-type"
              disabled={submitting !== null}
              value={eventType}
              onChange={(e) => setEventType(e.target.value as IngestionEventType)}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
            >
              {EVENT_TYPES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="wh-status"
              className="font-label-md text-label-md text-on-surface"
            >
              Status Pesanan <span className="text-error">*</span>
            </label>
            <select
              id="wh-status"
              disabled={submitting !== null}
              value={status}
              onChange={(e) => setStatus(e.target.value as IngestionOrderStatus)}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
            >
              {ORDER_STATUSES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="wh-occurred-at"
              className="font-label-md text-label-md text-on-surface"
            >
              Waktu Event (WIB +07:00) <span className="text-error">*</span>
            </label>
            <input
              id="wh-occurred-at"
              type="datetime-local"
              required
              disabled={submitting !== null}
              value={occurredAtLocal}
              onChange={(e) => setOccurredAtLocal(e.target.value)}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-numeric-table text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="wh-deadline"
              className="font-label-md text-label-md text-on-surface"
            >
              Tenggat Proses (WIB +07:00, opsional)
            </label>
            <input
              id="wh-deadline"
              type="datetime-local"
              disabled={submitting !== null}
              value={deadlineLocal}
              onChange={(e) => setDeadlineLocal(e.target.value)}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-numeric-table text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="wh-handoff-deadline"
              className="font-label-md text-label-md text-on-surface"
            >
              Tenggat Serah Kurir (WIB +07:00, opsional)
            </label>
            <input
              id="wh-handoff-deadline"
              type="datetime-local"
              disabled={submitting !== null}
              value={handoffDeadlineLocal}
              onChange={(e) => setHandoffDeadlineLocal(e.target.value)}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-numeric-table text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-space-sm">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="wh-requires-label"
                className="font-label-md text-label-md text-on-surface"
              >
                Wajib Label Pengiriman
              </label>
              <select
                id="wh-requires-label"
                disabled={submitting !== null}
                value={requiresShippingLabel}
                onChange={(e) =>
                  setRequiresShippingLabel(e.target.value as "" | "true" | "false")
                }
                className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
              >
                <option value="">Tidak ditentukan</option>
                <option value="true">Ya (Wajib)</option>
                <option value="false">Tidak wajib</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="wh-label-ready"
                className="font-label-md text-label-md text-on-surface"
              >
                Status Label
              </label>
              <select
                id="wh-label-ready"
                disabled={submitting !== null}
                value={shippingLabelReady}
                onChange={(e) =>
                  setShippingLabelReady(e.target.value as "" | "true" | "false")
                }
                className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
              >
                <option value="">Tidak ditentukan</option>
                <option value="true">Sudah siap</option>
                <option value="false">Belum siap</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="wh-complaint"
            className="font-label-md text-label-md text-on-surface"
          >
            Teks Komplain / Retur (opsional, maksimal 4000 karakter)
          </label>
          <textarea
            id="wh-complaint"
            rows={3}
            maxLength={4000}
            disabled={submitting !== null}
            value={complaintText}
            onChange={(e) => setComplaintText(e.target.value)}
            placeholder="Isi pesan sintetis jika sedang mensimulasikan komplain atau retur..."
            className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface placeholder:text-outline focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={submitting !== null}
            onClick={handlePreview}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-secondary-container px-4 py-2 font-label-lg text-label-lg text-on-secondary-container transition-colors hover:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting === "preview" && (
              <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
            )}
            Preview Validasi
          </button>

          <button
            type="submit"
            disabled={submitting !== null}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 py-2 font-label-lg text-label-lg text-on-primary shadow-sm transition-colors hover:bg-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting === "persist" ? (
              <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
            ) : (
              <Send className="size-4" aria-hidden />
            )}
            {submitting === "persist" ? "Mengirim..." : "Kirim & Simpan Webhook"}
          </button>
        </div>
      </form>

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-xl bg-error-container p-space-md text-on-error-container"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-error" aria-hidden />
            <p className="font-body-md text-body-md">{errorMessage}</p>
          </div>
          {fieldErrors.length > 0 && (
            <ul className="list-disc pl-9 font-body-sm text-body-sm">
              {fieldErrors.map((err, idx) => (
                <li key={`${err.field}-${idx}`}>
                  <code className="font-mono text-xs">{err.field}</code>: {err.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {persistResult && (
        <section
          role="status"
          aria-label="Hasil pengiriman webhook"
          className="flex flex-col gap-space-md rounded-xl border border-primary/25 bg-primary-fixed/40 p-space-lg"
        >
          <div className="flex flex-col justify-between gap-space-sm sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <div className="flex flex-col">
                <h3 className="font-headline-md text-headline-md text-on-surface">
                  {persistResult.duplicates > 0
                    ? "Event Terdeteksi sebagai Duplikat"
                    : "Webhook Berhasil Disimpan"}
                </h3>
                <p className="font-body-sm text-body-sm text-secondary">
                  {persistResult.duplicates > 0
                    ? "ID event dan payload identik sudah pernah diproses, sehingga tidak membuat pekerjaan ganda."
                    : "Event tersimpan dan langsung dievaluasi oleh rules engine."}
                </p>
              </div>
            </div>
            <Link
              href="/antrean"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 font-label-md text-label-md text-on-primary shadow-sm transition-colors hover:bg-primary-container"
            >
              Lihat Antrean Exception
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>

          <dl className="grid grid-cols-3 gap-space-sm">
            <div className="rounded-lg bg-surface-container-lowest p-3 shadow-2xs">
              <dt className="font-label-sm text-label-sm text-secondary">Diterima</dt>
              <dd className="font-numeric-table text-xl font-bold text-primary">
                {persistResult.accepted}
              </dd>
            </div>
            <div className="rounded-lg bg-surface-container-lowest p-3 shadow-2xs">
              <dt className="font-label-sm text-label-sm text-secondary">Duplikat</dt>
              <dd className="font-numeric-table text-xl font-bold text-on-surface">
                {persistResult.duplicates}
              </dd>
            </div>
            <div className="rounded-lg bg-surface-container-lowest p-3 shadow-2xs">
              <dt className="font-label-sm text-label-sm text-secondary">Terlambat</dt>
              <dd className="font-numeric-table text-xl font-bold text-secondary">
                {persistResult.stale}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {previewResult && (
        <section
          aria-label="Preview normalisasi webhook"
          className="flex flex-col gap-2 rounded-xl border border-outline-variant/45 bg-surface-container-lowest p-space-lg"
        >
          <h3 className="font-headline-md text-headline-md text-on-surface">
            Preview Event Ternormalisasi
          </h3>
          <pre className="overflow-x-auto rounded-lg bg-surface-container-low p-3 font-mono text-xs text-on-surface">
            {JSON.stringify(previewResult.event, null, 2)}
          </pre>
        </section>
      )}
    </div>
  );
}
