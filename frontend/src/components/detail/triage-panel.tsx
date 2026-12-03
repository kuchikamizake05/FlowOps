"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";

import {
  analyzeTriageAction,
  correctTriageAction,
} from "@/lib/actions/triage";
import {
  formatWibDateTime,
  triageCategoryLabels,
  triageFailureLabels,
  triageUrgencyLabels,
} from "@/lib/queue";
import type {
  ExceptionItem,
  SessionUser,
  TriageCategory,
  TriageUrgency,
  ValidationFieldError,
} from "@/lib/types";

interface TriagePanelProps {
  exception: ExceptionItem;
  user: SessionUser;
  assigneeNames: Record<string, string>;
}

const CATEGORIES: readonly TriageCategory[] = [
  "damaged_item",
  "wrong_item",
  "missing_item",
  "not_as_described",
  "delivery_problem",
  "other",
];

const URGENCIES: readonly TriageUrgency[] = ["low", "medium", "high"];

type FeedbackState =
  | { type: "success"; message: string }
  | { type: "error"; message: string }
  | { type: "conflict"; message: string }
  | null;

function toValidCategory(val: string | null | undefined): TriageCategory {
  if (val && (CATEGORIES as readonly string[]).includes(val)) {
    return val as TriageCategory;
  }
  return "other";
}

function toValidUrgency(val: string | null | undefined): TriageUrgency {
  if (val && (URGENCIES as readonly string[]).includes(val)) {
    return val as TriageUrgency;
  }
  return "medium";
}

export default function TriagePanel({
  exception,
  user,
  assigneeNames,
}: TriagePanelProps) {
  const router = useRouter();
  const inFlightRef = useRef(false);
  const [submitting, setSubmitting] = useState<"analyze" | "correct" | null>(
    null,
  );
  const [isRefreshing, startRefresh] = useTransition();

  const triage = exception.triage ?? null;
  const [editing, setEditing] = useState(false);

  // Draft input pengguna dipertahankan saat gagal/konflik (tidak di-reset paksa).
  const [category, setCategory] = useState<TriageCategory>(() =>
    toValidCategory(triage?.category),
  );
  const [urgency, setUrgency] = useState<TriageUrgency>(() =>
    toValidUrgency(triage?.urgency),
  );
  const [summary, setSummary] = useState(() => triage?.summary ?? "");
  const [suggestedAction, setSuggestedAction] = useState(
    () => triage?.suggestedAction ?? "",
  );
  const [note, setNote] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ValidationFieldError[]>([]);
  const [feedback, setFeedback] = useState<FeedbackState>(null);

  const busy = submitting !== null || isRefreshing;
  const isResolved = exception.status === "resolved";
  const canOperate =
    !isResolved &&
    (user.role === "owner" || exception.assigneeId === user.id);
  const isManualFinal = triage?.source === "manual";
  const isAnalysisPending = triage?.analysis?.status === "pending";
  const isAnalysisFailed = triage?.analysis?.status === "failed";
  const hasStoredResult = Boolean(
    triage && triage.source && triage.category && triage.summary,
  );

  function openCorrectionForm() {
    setCategory(toValidCategory(triage?.category));
    setUrgency(toValidUrgency(triage?.urgency));
    setSummary(triage?.summary ?? "");
    setSuggestedAction(triage?.suggestedAction ?? "");
    setFieldErrors([]);
    setFeedback(null);
    setEditing(true);
  }

  function refreshLatest() {
    startRefresh(() => {
      setFeedback(null);
      router.refresh();
    });
  }

  function fieldErrorFor(name: string): string | undefined {
    return fieldErrors.find((f) => f.field === name)?.message;
  }

  async function handleAnalyze() {
    if (inFlightRef.current || !canOperate || isManualFinal) return;
    inFlightRef.current = true;
    setSubmitting("analyze");
    setFeedback(null);
    setFieldErrors([]);

    try {
      const res = await analyzeTriageAction(exception.id, exception.version);
      if (!res.ok) {
        if (res.code === "unauthorized") {
          router.replace("/api/auth/clear");
          return;
        }
        if (res.code === "conflict") {
          setFeedback({ type: "conflict", message: res.error });
          return;
        }
        setFeedback({ type: "error", message: res.error });
        return;
      }

      const nextTriage = res.exception.triage;
      if (nextTriage?.analysis?.status === "failed") {
        const errCode = nextTriage.analysis.errorCode ?? "unavailable";
        setFeedback({
          type: "error",
          message: `${triageFailureLabels[errCode] ?? "Analisis AI gagal."} Anda tetap dapat mengisi koreksi manual dan menyelesaikan exception.`,
        });
      } else {
        setFeedback({
          type: "success",
          message: "Analisis AI selesai. Periksa hasilnya sebelum menindaklanjuti.",
        });
      }

      startRefresh(() => {
        router.refresh();
      });
    } catch {
      setFeedback({
        type: "error",
        message: "Gagal menghubungi server saat menjalankan analisis AI. Alur manual tetap tersedia.",
      });
    } finally {
      inFlightRef.current = false;
      setSubmitting(null);
    }
  }

  async function handleSubmitCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (inFlightRef.current || !canOperate) return;

    const localErrors: ValidationFieldError[] = [];
    if (!summary.trim()) {
      localErrors.push({ field: "summary", message: "Ringkasan wajib diisi." });
    }
    if (!suggestedAction.trim()) {
      localErrors.push({
        field: "suggestedAction",
        message: "Saran tindakan wajib diisi.",
      });
    }
    if (!note.trim()) {
      localErrors.push({
        field: "note",
        message: "Alasan koreksi wajib diisi.",
      });
    }
    if (localErrors.length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    inFlightRef.current = true;
    setSubmitting("correct");
    setFeedback(null);
    setFieldErrors([]);

    try {
      const res = await correctTriageAction(exception.id, {
        category,
        summary,
        urgency,
        suggestedAction,
        note,
        expectedVersion: exception.version,
      });

      if (!res.ok) {
        if (res.code === "unauthorized") {
          router.replace("/api/auth/clear");
          return;
        }
        if (res.code === "conflict") {
          setFeedback({ type: "conflict", message: res.error });
          return;
        }
        if (res.fields?.length) {
          setFieldErrors(res.fields);
        }
        setFeedback({ type: "error", message: res.error });
        return;
      }

      setNote("");
      setEditing(false);
      setFeedback({
        type: "success",
        message: "Koreksi triage berhasil disimpan dan dicatat ke riwayat audit.",
      });
      startRefresh(() => {
        router.refresh();
      });
    } catch {
      setFeedback({
        type: "error",
        message: "Gagal menyimpan koreksi triage. Input Anda tetap dipertahankan, silakan coba lagi.",
      });
    } finally {
      inFlightRef.current = false;
      setSubmitting(null);
    }
  }

  const correctedByLabel = triage?.correctedBy
    ? assigneeNames[triage.correctedBy] ?? triage.correctedBy
    : null;

  return (
    <section
      aria-label="Saran AI triage dan koreksi operator"
      className="flex flex-col divide-y divide-surface-container rounded-xl border border-outline-variant/45 bg-surface-container-lowest"
    >
      {/* Header */}
      <div className="flex flex-col justify-between gap-space-sm px-space-lg py-4 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-headline-md text-headline-md text-on-surface">
              Triage Komplain
            </h2>
            <span className="rounded-md bg-surface-container px-2 py-0.5 font-label-sm text-label-sm text-secondary">
              Saran
            </span>
            {triage?.source === "manual" && (
              <span className="rounded-md bg-success-container px-2 py-0.5 font-label-sm text-label-sm text-on-success-container">
                Koreksi Manual
              </span>
            )}
            {triage?.source === "ai" && (
              <span className="rounded-md bg-primary-fixed/60 px-2 py-0.5 font-label-sm text-label-sm text-on-primary-fixed">
                Hasil AI
              </span>
            )}
          </div>
          <p className="font-body-sm text-body-sm text-secondary">
            Bersifat rekomendasi, tidak mengubah status pesanan atau prioritas aturan secara otomatis.
          </p>
        </div>

        {canOperate && (
          <div className="flex flex-wrap items-center gap-2">
            {!isManualFinal && (
              <button
                type="button"
                disabled={busy || isAnalysisPending}
                onClick={handleAnalyze}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-secondary-container px-3 py-1.5 font-label-md text-label-md text-on-secondary-container transition-colors duration-150 hover:bg-surface-container-high disabled:opacity-50"
              >
                {submitting === "analyze" || isAnalysisPending ? (
                  <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
                ) : (
                  <Sparkles className="size-4" aria-hidden />
                )}
                {submitting === "analyze" || isAnalysisPending
                  ? "Menganalisis..."
                  : hasStoredResult
                    ? "Analisis Ulang AI"
                    : "Analisis dengan AI"}
              </button>
            )}

            {!editing && (
              <button
                type="button"
                disabled={busy}
                onClick={openCorrectionForm}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-outline-variant/60 bg-surface-container-lowest px-3 py-1.5 font-label-md text-label-md text-on-surface transition-colors duration-150 hover:border-primary/50 hover:text-primary disabled:opacity-50"
              >
                <Edit3 className="size-3.5" aria-hidden />
                {hasStoredResult ? "Koreksi Manual" : "Isi Manual"}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div className="px-space-lg py-3.5">
          {feedback.type === "conflict" && (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-lg border border-error/30 bg-error-container p-3.5 text-on-error-container"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-error" aria-hidden />
                <div className="flex flex-col gap-0.5">
                  <p className="font-label-lg text-label-lg">Konflik Versi Data (409)</p>
                  <p className="font-body-sm text-body-sm">{feedback.message}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isRefreshing}
                onClick={refreshLatest}
                className="inline-flex min-h-9 items-center gap-1.5 self-start rounded-lg bg-error px-3 py-1.5 font-label-md text-label-md text-on-error transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                <RefreshCw
                  className={`size-3.5 ${isRefreshing ? "motion-safe:animate-spin" : ""}`}
                  aria-hidden
                />
                Muat Ulang Data Terbaru
              </button>
            </div>
          )}

          {feedback.type === "error" && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg bg-error-container p-3.5 text-on-error-container"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-error" aria-hidden />
              <p className="font-body-sm text-body-sm">{feedback.message}</p>
            </div>
          )}

          {feedback.type === "success" && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg bg-success-container p-3.5 text-on-success-container"
            >
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              <p className="font-body-sm text-body-sm">{feedback.message}</p>
            </div>
          )}
        </div>
      )}

      {/* Body: Status & Stored Triage */}
      <div className="flex flex-col gap-space-md p-space-lg">
        {!canOperate && !isResolved && (
          <p className="rounded-lg bg-surface-container-low px-3.5 py-2.5 font-body-sm text-body-sm text-secondary">
            Ambil (claim) exception ini terlebih dahulu untuk menjalankan analisis AI atau menyimpan koreksi manual.
          </p>
        )}

        {/* Last provider failure banner */}
        {isAnalysisFailed && triage?.analysis && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-error/25 bg-error-container/70 p-3 text-on-error-container"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-error" aria-hidden />
            <div className="flex flex-col gap-0.5">
              <p className="font-label-md text-label-md">
                Percobaan analisis AI terakhir gagal ({triage.analysis.errorCode ?? "error"})
              </p>
              <p className="font-body-sm text-body-sm">
                {triageFailureLabels[triage.analysis.errorCode ?? ""] ??
                  "Layanan AI tidak dapat memproses komplain saat ini."}{" "}
                Anda tetap dapat mengisi triage manual dan menyelesaikan exception.
              </p>
            </div>
          </div>
        )}

        {/* Low confidence warning */}
        {triage?.source === "ai" &&
          (triage.needsReview ||
            (typeof triage.confidence === "number" && triage.confidence < 0.6)) && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden />
              <p className="font-body-sm text-body-sm">
                Tingkat keyakinan AI rendah ({Math.round((triage.confidence ?? 0) * 100)}%). Periksa ulang teks komplain asli dan lakukan koreksi manual jika perlu.
              </p>
            </div>
          )}

        {hasStoredResult && triage ? (
          <dl className="grid grid-cols-1 gap-space-md sm:grid-cols-3">
            <div className="flex flex-col gap-0.5">
              <dt className="font-label-sm text-label-sm text-secondary">Kategori</dt>
              <dd className="font-label-lg text-label-lg text-on-surface">
                {triage.category
                  ? triageCategoryLabels[triage.category] ?? triage.category
                  : "Belum diisi"}
              </dd>
            </div>

            <div className="flex flex-col gap-0.5">
              <dt className="font-label-sm text-label-sm text-secondary">
                Urgensi (Informatif)
              </dt>
              <dd className="font-label-lg text-label-lg text-on-surface">
                {triage.urgency
                  ? triageUrgencyLabels[triage.urgency] ?? triage.urgency
                  : "Belum diisi"}
              </dd>
            </div>

            <div className="flex flex-col gap-0.5">
              <dt className="font-label-sm text-label-sm text-secondary">
                Confidence / Sumber
              </dt>
              <dd className="font-numeric-table text-body-md text-on-surface">
                {triage.source === "ai" && typeof triage.confidence === "number"
                  ? `${Math.round(triage.confidence * 100)}% (${triage.analysis?.provider ?? "ai"})`
                  : correctedByLabel
                    ? `Manual oleh ${correctedByLabel}`
                    : "Manual"}
              </dd>
            </div>

            <div className="flex flex-col gap-0.5 sm:col-span-3">
              <dt className="font-label-sm text-label-sm text-secondary">Ringkasan</dt>
              <dd className="font-body-md text-body-md text-on-surface">
                {triage.summary || "Tidak tersedia"}
              </dd>
            </div>

            <div className="flex flex-col gap-0.5 sm:col-span-3">
              <dt className="font-label-sm text-label-sm text-secondary">
                Saran Tindakan
              </dt>
              <dd className="rounded-lg border border-outline-variant/45 bg-surface-container-low px-3.5 py-2.5 font-body-md text-body-md text-on-surface">
                {triage.suggestedAction || "Tidak tersedia"}
              </dd>
            </div>

            <div className="sm:col-span-3">
              <p className="font-label-sm text-label-sm text-secondary">
                Diperbarui {formatWibDateTime(triage.updatedAt)}
              </p>
            </div>
          </dl>
        ) : !editing ? (
          <p className="rounded-lg bg-surface-container-low px-4 py-3 font-body-sm text-body-sm text-secondary">
            Belum ada hasil triage untuk komplain ini. Jalankan analisis AI atau isi koreksi manual.
          </p>
        ) : null}

        {/* Manual Correction Form */}
        {editing && canOperate && (
          <form
            onSubmit={handleSubmitCorrection}
            noValidate
            className="flex flex-col gap-space-md border-t border-surface-container pt-space-md"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-label-lg text-label-lg text-on-surface">
                Form Koreksi Triage Manual
              </h3>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditing(false);
                  setFieldErrors([]);
                }}
                className="font-label-sm text-label-sm text-secondary hover:text-on-surface"
              >
                Batal
              </button>
            </div>

            <div className="grid grid-cols-1 gap-space-sm sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="triage-category"
                  className="font-label-md text-label-md text-on-surface"
                >
                  Kategori <span className="text-error">*</span>
                </label>
                <select
                  id="triage-category"
                  disabled={busy}
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TriageCategory)}
                  className="min-h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {triageCategoryLabels[c]}
                    </option>
                  ))}
                </select>
                {fieldErrorFor("category") && (
                  <p role="alert" className="font-body-sm text-body-sm text-error">
                    {fieldErrorFor("category")}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="triage-urgency"
                  className="font-label-md text-label-md text-on-surface"
                >
                  Urgensi <span className="text-error">*</span>
                </label>
                <select
                  id="triage-urgency"
                  disabled={busy}
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as TriageUrgency)}
                  className="min-h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                >
                  {URGENCIES.map((u) => (
                    <option key={u} value={u}>
                      {triageUrgencyLabels[u]}
                    </option>
                  ))}
                </select>
                {fieldErrorFor("urgency") && (
                  <p role="alert" className="font-body-sm text-body-sm text-error">
                    {fieldErrorFor("urgency")}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="triage-summary"
                  className="font-label-md text-label-md text-on-surface"
                >
                  Ringkasan Komplain <span className="text-error">*</span>
                </label>
                <span className="font-numeric-table text-label-sm text-secondary">
                  {summary.trim().length} / 500
                </span>
              </div>
              <textarea
                id="triage-summary"
                rows={2}
                required
                maxLength={500}
                disabled={busy}
                aria-invalid={Boolean(fieldErrorFor("summary"))}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Ringkas inti masalah pembeli..."
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
              />
              {fieldErrorFor("summary") && (
                <p role="alert" className="font-body-sm text-body-sm text-error">
                  {fieldErrorFor("summary")}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="triage-action"
                  className="font-label-md text-label-md text-on-surface"
                >
                  Saran Tindakan <span className="text-error">*</span>
                </label>
                <span className="font-numeric-table text-label-sm text-secondary">
                  {suggestedAction.trim().length} / 500
                </span>
              </div>
              <textarea
                id="triage-action"
                rows={2}
                required
                maxLength={500}
                disabled={busy}
                aria-invalid={Boolean(fieldErrorFor("suggestedAction"))}
                value={suggestedAction}
                onChange={(e) => setSuggestedAction(e.target.value)}
                placeholder="Langkah tindak lanjut yang disarankan..."
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
              />
              {fieldErrorFor("suggestedAction") && (
                <p role="alert" className="font-body-sm text-body-sm text-error">
                  {fieldErrorFor("suggestedAction")}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="triage-note"
                  className="font-label-md text-label-md text-on-surface"
                >
                  Alasan Koreksi (Audit) <span className="text-error">*</span>
                </label>
                <span className="font-numeric-table text-label-sm text-secondary">
                  {note.trim().length} / 2000
                </span>
              </div>
              <textarea
                id="triage-note"
                rows={2}
                required
                maxLength={2000}
                disabled={busy}
                aria-invalid={Boolean(fieldErrorFor("note"))}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Contoh: Diverifikasi langsung dari chat dan foto bukti pembeli."
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
              />
              {fieldErrorFor("note") && (
                <p role="alert" className="font-body-sm text-body-sm text-error">
                  {fieldErrorFor("note")}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 py-2 font-label-lg text-label-lg text-on-primary transition-colors duration-150 hover:bg-primary-container disabled:opacity-60"
              >
                {submitting === "correct" && (
                  <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
                )}
                {submitting === "correct" ? "Menyimpan..." : "Simpan Koreksi Manual"}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
