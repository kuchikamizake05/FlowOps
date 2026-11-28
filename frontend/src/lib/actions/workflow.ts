"use server";

import { revalidatePath } from "next/cache";

import type { BackendResult } from "../backend";
import { backendAuthFetch } from "../session";
import type {
  ExceptionItem,
  ValidationFieldError,
  WorkflowStatus,
} from "../types";

export type WorkflowErrorCode =
  | "conflict"
  | "unauthorized"
  | "forbidden"
  | "validation"
  | "not_found"
  | "network"
  | "server";

export type WorkflowActionResult =
  | { ok: true; exception: ExceptionItem }
  | {
      ok: false;
      code: WorkflowErrorCode;
      status: number;
      error: string;
      fields?: ValidationFieldError[];
    };

const NUMERIC_ID_RE = /^[1-9]\d{0,18}$/;
const MAX_NOTE_LENGTH = 2000;

function isValidExceptionId(id: string): boolean {
  return NUMERIC_ID_RE.test(id);
}

function isValidVersion(version: number): boolean {
  return Number.isInteger(version) && version >= 1 && version <= Number.MAX_SAFE_INTEGER;
}

function localizeWorkflowError(status: number, raw: string): string {
  const normalized = raw.trim().toLowerCase();
  if (normalized.includes("exception has changed")) {
    return "Data exception sudah diubah oleh pengguna atau tab lain. Muat ulang data terbaru sebelum mencoba lagi.";
  }
  if (normalized.includes("not claimable")) {
    return "Exception ini sudah diambil pengguna lain atau statusnya tidak lagi baru. Muat ulang untuk melihat kondisi terbaru.";
  }
  if (normalized.includes("resolved exception is immutable")) {
    return "Exception yang sudah selesai tidak dapat diubah lagi.";
  }
  if (normalized.includes("assign an operator first")) {
    return "Tugaskan seorang operator terlebih dahulu sebelum mengubah status.";
  }
  if (normalized.includes("invalid transition")) {
    return "Perubahan status tidak valid untuk kondisi exception saat ini. Muat ulang untuk melihat status terbaru.";
  }
  if (normalized.includes("resolution note is required")) {
    return "Catatan resolusi wajib diisi sebelum menyelesaikan exception.";
  }
  if (normalized.includes("claim before changing status")) {
    return "Ambil (claim) exception ini terlebih dahulu sebelum mengubah status.";
  }
  if (normalized.includes("only operators can claim")) {
    return "Hanya operator yang dapat melakukan claim exception.";
  }
  if (normalized.includes("only owner can assign")) {
    return "Hanya owner yang dapat menugaskan operator.";
  }
  if (normalized.includes("assignee must be an operator")) {
    return "Penanggung jawab yang dipilih harus berupa akun operator yang aktif.";
  }
  if (normalized.includes("access denied")) {
    return "Anda tidak memiliki izin untuk mengubah exception ini.";
  }
  if (normalized.includes("exception not found")) {
    return "Exception tidak ditemukan.";
  }
  if (status === 409) {
    return raw || "Terjadi konflik versi data. Muat ulang halaman untuk mendapatkan data terbaru.";
  }
  return raw || "Permintaan gagal diproses oleh server.";
}

function mapFailure(
  res: Extract<BackendResult<unknown>, { ok: false }>,
): Extract<WorkflowActionResult, { ok: false }> {
  if (res.status === 0) {
    return {
      ok: false,
      code: "network",
      status: 0,
      error: res.error,
    };
  }
  if (res.status === 401) {
    return {
      ok: false,
      code: "unauthorized",
      status: 401,
      error: "Sesi login Anda sudah habis. Silakan masuk kembali.",
    };
  }
  if (res.status === 403) {
    return {
      ok: false,
      code: "forbidden",
      status: 403,
      error: localizeWorkflowError(403, res.error),
    };
  }
  if (res.status === 404) {
    return {
      ok: false,
      code: "not_found",
      status: 404,
      error: localizeWorkflowError(404, res.error),
    };
  }
  if (res.status === 409) {
    return {
      ok: false,
      code: "conflict",
      status: 409,
      error: localizeWorkflowError(409, res.error),
    };
  }
  if (res.status === 400) {
    return {
      ok: false,
      code: "validation",
      status: 400,
      error: localizeWorkflowError(400, res.error),
      fields: res.fields,
    };
  }
  return {
    ok: false,
    code: "server",
    status: res.status,
    error: localizeWorkflowError(res.status, res.error),
  };
}

function revalidateExceptionPaths(exceptionId: string) {
  revalidatePath(`/antrean/${exceptionId}`);
  revalidatePath("/antrean");
}

export async function claimException(
  exceptionId: string,
  expectedVersion: number,
): Promise<WorkflowActionResult> {
  if (!isValidExceptionId(exceptionId) || !isValidVersion(expectedVersion)) {
    return {
      ok: false,
      code: "validation",
      status: 400,
      error: "Parameter exception atau versi data tidak valid.",
    };
  }

  const res = await backendAuthFetch<{ exception: ExceptionItem }>(
    `/api/exceptions/${exceptionId}/claim`,
    {
      method: "POST",
      body: { expectedVersion },
    },
  );

  if (!res.ok) return mapFailure(res);

  revalidateExceptionPaths(exceptionId);
  return { ok: true, exception: res.data.exception };
}

export async function assignException(
  exceptionId: string,
  assigneeId: string,
  expectedVersion: number,
): Promise<WorkflowActionResult> {
  const trimmedAssignee = assigneeId.trim();
  if (
    !isValidExceptionId(exceptionId) ||
    !isValidVersion(expectedVersion) ||
    !trimmedAssignee ||
    trimmedAssignee.length > 128
  ) {
    return {
      ok: false,
      code: "validation",
      status: 400,
      error: "Pilih operator yang valid sebelum menyimpan penugasan.",
    };
  }

  const res = await backendAuthFetch<{ exception: ExceptionItem }>(
    `/api/exceptions/${exceptionId}/assignee`,
    {
      method: "PATCH",
      body: { assigneeId: trimmedAssignee, expectedVersion },
    },
  );

  if (!res.ok) return mapFailure(res);

  revalidateExceptionPaths(exceptionId);
  return { ok: true, exception: res.data.exception };
}

export async function updateExceptionStatus(
  exceptionId: string,
  status: WorkflowStatus,
  expectedVersion: number,
  note?: string,
): Promise<WorkflowActionResult> {
  if (!isValidExceptionId(exceptionId) || !isValidVersion(expectedVersion)) {
    return {
      ok: false,
      code: "validation",
      status: 400,
      error: "Parameter exception atau versi data tidak valid.",
    };
  }

  const trimmedNote = typeof note === "string" ? note.trim() : "";
  if (status === "resolved" && !trimmedNote) {
    return {
      ok: false,
      code: "validation",
      status: 400,
      error: "Catatan resolusi wajib diisi sebelum menyelesaikan exception.",
      fields: [{ field: "note", message: "Catatan resolusi tidak boleh kosong." }],
    };
  }
  if (trimmedNote.length > MAX_NOTE_LENGTH) {
    return {
      ok: false,
      code: "validation",
      status: 400,
      error: `Catatan terlalu panjang (maksimal ${MAX_NOTE_LENGTH} karakter).`,
      fields: [{ field: "note", message: `Maksimal ${MAX_NOTE_LENGTH} karakter.` }],
    };
  }

  const payload: {
    status: WorkflowStatus;
    expectedVersion: number;
    note?: string;
  } = {
    status,
    expectedVersion,
  };
  if (trimmedNote) {
    payload.note = trimmedNote;
  }

  const res = await backendAuthFetch<{ exception: ExceptionItem }>(
    `/api/exceptions/${exceptionId}/status`,
    {
      method: "PATCH",
      body: payload,
    },
  );

  if (!res.ok) return mapFailure(res);

  revalidateExceptionPaths(exceptionId);
  return { ok: true, exception: res.data.exception };
}
