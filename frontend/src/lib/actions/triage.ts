"use server";

import { revalidatePath } from "next/cache";

import type { BackendResult } from "../backend";
import { backendAuthFetch } from "../session";
import type {
  ExceptionItem,
  TriageCategory,
  TriageUrgency,
  ValidationFieldError,
} from "../types";

export type TriageErrorCode =
  | "conflict"
  | "unauthorized"
  | "forbidden"
  | "validation"
  | "rate_limited"
  | "unavailable"
  | "network"
  | "server";

export type TriageActionResult =
  | { ok: true; exception: ExceptionItem }
  | {
      ok: false;
      code: TriageErrorCode;
      status: number;
      error: string;
      fields?: ValidationFieldError[];
    };

export interface TriageCorrectionInput {
  category: TriageCategory;
  summary: string;
  urgency: TriageUrgency;
  suggestedAction: string;
  note: string;
  expectedVersion: number;
}

const NUMERIC_ID_RE = /^[1-9]\d{0,18}$/;
const VALID_CATEGORIES: readonly TriageCategory[] = [
  "damaged_item",
  "wrong_item",
  "missing_item",
  "not_as_described",
  "delivery_problem",
  "other",
];
const VALID_URGENCIES: readonly TriageUrgency[] = ["low", "medium", "high"];

function isValidId(id: string): boolean {
  return NUMERIC_ID_RE.test(id);
}

function isValidVersion(version: number): boolean {
  return (
    Number.isInteger(version) &&
    version >= 1 &&
    version <= Number.MAX_SAFE_INTEGER
  );
}

function localizeTriageError(status: number, raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (status === 503) {
    return (
      raw ||
      "Provider AI belum dikonfigurasi atau sedang tidak tersedia. Anda tetap dapat mengisi koreksi manual dan menyelesaikan exception."
    );
  }
  if (status === 429) {
    return "Batas analisis AI harian telah tercapai. Anda tetap dapat mengisi koreksi manual.";
  }
  if (lower.includes("exception has changed")) {
    return "Data exception sudah berubah di tab atau pengguna lain. Muat ulang data terbaru sebelum menyimpan.";
  }
  if (lower.includes("already in progress") || lower.includes("running")) {
    return "Analisis AI untuk exception ini sedang berjalan. Tunggu sebentar lalu muat ulang.";
  }
  if (status === 409 && lower.includes("manual")) {
    return "Hasil koreksi manual bersifat final, sehingga analisis AI tidak dapat menimpanya.";
  }
  if (lower.includes("resolved")) {
    return "Exception yang sudah selesai tidak dapat diubah lagi.";
  }
  if (lower.includes("complaint") || lower.includes("ex-05")) {
    return "Triage AI hanya tersedia untuk exception komplain atau retur (EX-05) yang memiliki teks komplain.";
  }
  if (lower.includes("claim")) {
    return "Ambil (claim) exception ini terlebih dahulu sebelum menjalankan triage atau menyimpan koreksi.";
  }
  if (status === 409) {
    return (
      raw ||
      "Terjadi konflik versi atau kondisi data. Muat ulang halaman untuk melihat data terbaru."
    );
  }
  return raw || "Permintaan triage gagal diproses oleh server.";
}

function mapFailure(
  res: Extract<BackendResult<unknown>, { ok: false }>,
): Extract<TriageActionResult, { ok: false }> {
  if (res.status === 0) {
    return { ok: false, code: "network", status: 0, error: res.error };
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
      error: localizeTriageError(403, res.error),
    };
  }
  if (res.status === 409) {
    return {
      ok: false,
      code: "conflict",
      status: 409,
      error: localizeTriageError(409, res.error),
    };
  }
  if (res.status === 429) {
    return {
      ok: false,
      code: "rate_limited",
      status: 429,
      error: localizeTriageError(429, res.error),
    };
  }
  if (res.status === 503) {
    return {
      ok: false,
      code: "unavailable",
      status: 503,
      error: localizeTriageError(503, res.error),
    };
  }
  if (res.status === 400) {
    return {
      ok: false,
      code: "validation",
      status: 400,
      error: localizeTriageError(400, res.error),
      fields: res.fields,
    };
  }
  return {
    ok: false,
    code: "server",
    status: res.status,
    error: localizeTriageError(res.status, res.error),
  };
}

export async function analyzeTriageAction(
  exceptionId: string,
  expectedVersion: number,
): Promise<TriageActionResult> {
  if (!isValidId(exceptionId) || !isValidVersion(expectedVersion)) {
    return {
      ok: false,
      code: "validation",
      status: 400,
      error: "Parameter exception atau versi data tidak valid.",
    };
  }

  const res = await backendAuthFetch<{ exception: ExceptionItem }>(
    `/api/exceptions/${exceptionId}/triage`,
    {
      method: "POST",
      body: { expectedVersion },
      timeoutMs: 25_000,
    },
  );

  if (!res.ok) return mapFailure(res);

  revalidatePath(`/antrean/${exceptionId}`);
  return { ok: true, exception: res.data.exception };
}

export async function correctTriageAction(
  exceptionId: string,
  input: TriageCorrectionInput,
): Promise<TriageActionResult> {
  if (!isValidId(exceptionId) || !isValidVersion(input.expectedVersion)) {
    return {
      ok: false,
      code: "validation",
      status: 400,
      error: "Parameter exception atau versi data tidak valid.",
    };
  }

  const fields: ValidationFieldError[] = [];
  if (!VALID_CATEGORIES.includes(input.category)) {
    fields.push({ field: "category", message: "Pilih kategori yang valid." });
  }
  if (!VALID_URGENCIES.includes(input.urgency)) {
    fields.push({ field: "urgency", message: "Pilih tingkat urgensi yang valid." });
  }

  const summary = input.summary.trim();
  const suggestedAction = input.suggestedAction.trim();
  const note = input.note.trim();

  if (!summary) {
    fields.push({ field: "summary", message: "Ringkasan wajib diisi." });
  } else if (summary.length > 500) {
    fields.push({ field: "summary", message: "Ringkasan maksimal 500 karakter." });
  }

  if (!suggestedAction) {
    fields.push({ field: "suggestedAction", message: "Saran tindakan wajib diisi." });
  } else if (suggestedAction.length > 500) {
    fields.push({
      field: "suggestedAction",
      message: "Saran tindakan maksimal 500 karakter.",
    });
  }

  if (!note) {
    fields.push({ field: "note", message: "Catatan alasan koreksi wajib diisi." });
  } else if (note.length > 2000) {
    fields.push({ field: "note", message: "Catatan maksimal 2000 karakter." });
  }

  if (fields.length > 0) {
    return {
      ok: false,
      code: "validation",
      status: 400,
      error: "Periksa kembali kolom koreksi triage.",
      fields,
    };
  }

  const res = await backendAuthFetch<{ exception: ExceptionItem }>(
    `/api/exceptions/${exceptionId}/triage`,
    {
      method: "PATCH",
      body: {
        category: input.category,
        summary,
        urgency: input.urgency,
        suggestedAction,
        note,
        expectedVersion: input.expectedVersion,
      },
    },
  );

  if (!res.ok) return mapFailure(res);

  revalidatePath(`/antrean/${exceptionId}`);
  revalidatePath("/antrean");
  return { ok: true, exception: res.data.exception };
}
