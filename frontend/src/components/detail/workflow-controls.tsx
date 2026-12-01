"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Hand,
  Loader2,
  Play,
  RefreshCw,
  UserCheck,
} from "lucide-react";

import {
  assignException,
  claimException,
  updateExceptionStatus,
  type WorkflowActionResult,
} from "@/lib/actions/workflow";
import type { ExceptionItem, SessionUser } from "@/lib/types";

interface WorkflowControlsProps {
  exception: ExceptionItem;
  user: SessionUser;
  operators: SessionUser[];
  assigneeNames: Record<string, string>;
}

type FeedbackState =
  | { type: "success"; message: string }
  | { type: "error"; message: string }
  | { type: "conflict"; message: string }
  | null;

const MAX_NOTE_LENGTH = 2000;

export default function WorkflowControls({
  exception,
  user,
  operators,
  assigneeNames,
}: WorkflowControlsProps) {
  const router = useRouter();
  const inFlightRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [isRefreshing, startRefresh] = useTransition();

  const [draftAssignee, setDraftAssignee] = useState<{
    version: number;
    id: string;
  } | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState>(null);

  const selectedAssignee =
    draftAssignee && draftAssignee.version === exception.version
      ? draftAssignee.id
      : (exception.assigneeId ?? "");

  const busy = submitting || isRefreshing;
  const isOwner = user.role === "owner";
  const isOperator = user.role === "operator";
  const isResolved = exception.status === "resolved";
  const isAssignedToMe = exception.assigneeId === user.id;

  const canClaim = isOperator && exception.status === "open" && !exception.assigneeId;
  const canAssign = isOwner && !isResolved;
  const canTransition =
    !isResolved &&
    Boolean(exception.assigneeId) &&
    (isOwner || isAssignedToMe);

  function refreshLatestData() {
    startRefresh(() => {
      setFeedback(null);
      router.refresh();
    });
  }

  async function runAction(
    executor: () => Promise<WorkflowActionResult>,
    successMessage: string,
    onSuccess?: () => void,
  ) {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setSubmitting(true);
    setFeedback(null);
    setNoteError(null);

    try {
      const result = await executor();
      if (!result.ok) {
        if (result.code === "unauthorized") {
          router.replace("/api/auth/clear");
          return;
        }
        if (result.code === "conflict") {
          setFeedback({ type: "conflict", message: result.error });
          return;
        }
        if (result.fields?.some((f) => f.field === "note")) {
          setNoteError(
            result.fields.find((f) => f.field === "note")?.message ?? result.error,
          );
        }
        setFeedback({ type: "error", message: result.error });
        return;
      }

      onSuccess?.();
      setFeedback({ type: "success", message: successMessage });
      startRefresh(() => {
        router.refresh();
      });
    } catch {
      setFeedback({
        type: "error",
        message: "Gagal mengirim permintaan ke server. Periksa koneksi lalu coba lagi.",
      });
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }

  function handleClaim() {
    void runAction(
      () => claimException(exception.id, exception.version),
      "Exception berhasil diambil (claim) dan status berubah menjadi Ditangani.",
    );
  }

  function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAssignee || selectedAssignee === exception.assigneeId) return;
    const targetName = assigneeNames[selectedAssignee] ?? selectedAssignee;
    void runAction(
      () => assignException(exception.id, selectedAssignee, exception.version),
      `Penanggung jawab berhasil diperbarui ke ${targetName}.`,
    );
  }

  function handleStartProgress() {
    const trimmed = note.trim();
    if (trimmed.length > MAX_NOTE_LENGTH) {
      setNoteError(`Catatan maksimal ${MAX_NOTE_LENGTH} karakter.`);
      return;
    }
    void runAction(
      () =>
        updateExceptionStatus(
          exception.id,
          "in_progress",
          exception.version,
          trimmed || undefined,
        ),
      "Status exception diperbarui menjadi Ditangani.",
      () => setNote(""),
    );
  }

  function handleResolve(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = note.trim();
    if (!trimmed) {
      setNoteError("Catatan resolusi wajib diisi sebelum menyelesaikan exception.");
      return;
    }
    if (trimmed.length > MAX_NOTE_LENGTH) {
      setNoteError(`Catatan maksimal ${MAX_NOTE_LENGTH} karakter.`);
      return;
    }
    void runAction(
      () =>
        updateExceptionStatus(
          exception.id,
          "resolved",
          exception.version,
          trimmed,
        ),
      "Exception berhasil ditandai Selesai.",
      () => setNote(""),
    );
  }

  return (
    <section
      aria-label="Panel tindakan workflow"
      className="flex flex-col divide-y divide-surface-container rounded-xl border border-outline-variant/45 bg-surface-container-lowest"
    >
      <div className="flex items-center justify-between gap-2 p-space-lg">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-headline-md text-headline-md text-on-surface">
            Tindakan Penanganan
          </h2>
          <p className="font-body-sm text-body-sm text-secondary">
            Versi data saat ini: <span className="font-numeric-table font-semibold text-on-surface">v{exception.version}</span>
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={refreshLatestData}
          aria-label="Muat ulang data terbaru"
          title="Muat ulang data terbaru"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-outline-variant/60 bg-surface-container-lowest px-2.5 py-1.5 font-label-sm text-label-sm text-secondary transition-colors duration-150 hover:border-primary/50 hover:text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
        >
          <RefreshCw
            className={`size-3.5 ${isRefreshing ? "motion-safe:animate-spin" : ""}`}
            aria-hidden
          />
          Segarkan
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div className="p-space-lg">
          {feedback.type === "conflict" && (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-lg border border-error/30 bg-error-container/70 p-3.5 text-on-error-container"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-error" aria-hidden />
                <div className="flex flex-col gap-1">
                  <p className="font-label-lg text-label-lg">
                    Konflik Versi Data (409)
                  </p>
                  <p className="font-body-sm text-body-sm">{feedback.message}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isRefreshing}
                onClick={refreshLatestData}
                className="inline-flex min-h-9 items-center justify-center gap-1.5 self-start rounded-lg bg-error px-3 py-1.5 font-label-md text-label-md text-on-error transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error disabled:opacity-60"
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
              className="flex items-start gap-2.5 rounded-lg bg-primary-fixed p-3.5 text-on-primary-fixed"
            >
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <p className="font-body-sm text-body-sm">{feedback.message}</p>
            </div>
          )}
        </div>
      )}

      {/* 1. Operator Self-Claim */}
      {canClaim && (
        <div className="flex flex-col gap-3 p-space-lg">
          <div className="flex flex-col gap-1">
            <h3 className="font-label-lg text-label-lg text-on-surface">
              Ambil Tugas Ini
            </h3>
            <p className="font-body-sm text-body-sm text-secondary">
              Claim akan menugaskan exception ini kepada Anda dan langsung mengubah status menjadi Ditangani.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleClaim}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 font-label-lg text-label-lg text-on-primary transition-colors duration-150 hover:bg-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
            ) : (
              <Hand className="size-4" aria-hidden />
            )}
            {submitting ? "Memproses claim..." : "Ambil (Claim) Exception"}
          </button>
        </div>
      )}

      {/* 2. Owner Assignment */}
      {canAssign && (
        <form
          onSubmit={handleAssign}
          className="flex flex-col gap-3 p-space-lg"
        >
          <div className="flex flex-col gap-1">
            <label
              htmlFor="assign-operator-select"
              className="font-label-lg text-label-lg text-on-surface"
            >
              Penugasan Operator
            </label>
            <p className="font-body-sm text-body-sm text-secondary">
              Pilih operator yang bertanggung jawab menangani exception ini.
            </p>
          </div>

          {operators.length === 0 ? (
            <p className="rounded-lg bg-surface-container px-3 py-2 font-body-sm text-body-sm text-secondary">
              Belum ada akun operator yang terdaftar.
            </p>
          ) : (
            <>
              <select
                id="assign-operator-select"
                value={selectedAssignee}
                disabled={busy}
                onChange={(e) =>
                  setDraftAssignee({
                    version: exception.version,
                    id: e.target.value,
                  })
                }
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:opacity-60"
              >
                <option value="" disabled>
                  Pilih operator...
                </option>
                {operators.map((op) => (
                  <option key={op.id} value={op.id}>
                    {op.email}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                disabled={
                  busy ||
                  !selectedAssignee ||
                  selectedAssignee === exception.assigneeId
                }
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-secondary-container px-4 py-2 font-label-lg text-label-lg text-on-secondary-container transition-colors hover:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
                ) : (
                  <UserCheck className="size-4" aria-hidden />
                )}
                {exception.assigneeId ? "Ubah Penanggung Jawab" : "Tugaskan Operator"}
              </button>
            </>
          )}
        </form>
      )}

      {/* 3. Status Transition */}
      <div className="flex flex-col gap-3 p-space-lg">
        <h3 className="font-label-lg text-label-lg text-on-surface">
          Status Penanganan
        </h3>

        {isResolved ? (
          <div className="flex items-start gap-2.5 rounded-lg bg-primary-fixed/60 p-3 text-on-primary-fixed">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <p className="font-body-sm text-body-sm">
              Exception ini sudah berstatus Selesai dan bersifat final. Riwayat resolusi dapat dilihat pada bagian Riwayat Tindakan.
            </p>
          </div>
        ) : !canTransition ? (
          <p className="font-body-sm text-body-sm text-secondary">
            {isOwner
              ? "Tugaskan seorang operator terlebih dahulu sebelum memulai atau menyelesaikan penanganan."
              : "Ambil (claim) exception ini terlebih dahulu untuk mengubah status penanganan."}
          </p>
        ) : exception.status === "open" ? (
          <div className="flex flex-col gap-3">
            <p className="font-body-sm text-body-sm text-secondary">
              Operator sudah ditugaskan. Klik tombol di bawah untuk mulai menangani exception ini.
            </p>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="progress-note"
                className="font-label-md text-label-md text-secondary"
              >
                Catatan awal (opsional)
              </label>
              <textarea
                id="progress-note"
                rows={2}
                maxLength={MAX_NOTE_LENGTH}
                disabled={busy}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  if (noteError) setNoteError(null);
                }}
                placeholder="Contoh: Sedang memeriksa stok dan resi di gudang..."
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface placeholder:text-outline focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:opacity-60"
              />
              {noteError && (
                <p role="alert" className="font-body-sm text-body-sm text-error">
                  {noteError}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleStartProgress}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 font-label-lg text-label-lg text-on-primary shadow-sm transition-colors hover:bg-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
              ) : (
                <Play className="size-4" aria-hidden />
              )}
              {submitting ? "Memperbarui status..." : "Mulai Tangani (In Progress)"}
            </button>
          </div>
        ) : (
          <form onSubmit={handleResolve} className="flex flex-col gap-3" noValidate>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="resolution-note"
                  className="font-label-md text-label-md text-on-surface"
                >
                  Catatan Resolusi <span className="text-error">*</span>
                </label>
                <span className="font-numeric-table text-label-sm text-secondary">
                  {note.trim().length} / {MAX_NOTE_LENGTH}
                </span>
              </div>
              <textarea
                id="resolution-note"
                rows={4}
                required
                maxLength={MAX_NOTE_LENGTH}
                disabled={busy}
                aria-invalid={Boolean(noteError)}
                aria-describedby={noteError ? "resolution-note-error" : "resolution-note-help"}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  if (noteError) setNoteError(null);
                }}
                placeholder="Jelaskan tindakan yang dilakukan agar kendala pesanan selesai..."
                className={`w-full rounded-lg border bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface placeholder:text-outline focus-visible:outline-2 focus-visible:outline-offset-1 disabled:opacity-60 ${
                  noteError
                    ? "border-error focus-visible:border-error focus-visible:outline-error"
                    : "border-outline-variant focus-visible:border-primary focus-visible:outline-primary"
                }`}
              />
              {noteError ? (
                <p
                  id="resolution-note-error"
                  role="alert"
                  className="font-body-sm text-body-sm text-error"
                >
                  {noteError}
                </p>
              ) : (
                <p
                  id="resolution-note-help"
                  className="font-body-sm text-body-sm text-secondary"
                >
                  Wajib diisi. Catatan ini akan tersimpan di riwayat audit exception.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 font-label-lg text-label-lg text-on-primary shadow-sm transition-colors hover:bg-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
              ) : (
                <CheckCircle2 className="size-4" aria-hidden />
              )}
              {submitting ? "Menyimpan resolusi..." : "Selesaikan Exception (Resolved)"}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
