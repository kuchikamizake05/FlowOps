"use server";

import { revalidatePath } from "next/cache";

import type { BackendResult } from "../backend";
import { backendAuthFetch } from "../session";
import type {
  CsvPersistResponse,
  CsvPreviewResponse,
  IngestionEventType,
  IngestionOrderStatus,
  ValidationFieldError,
  WebhookPersistResponse,
  WebhookPreviewResponse,
} from "../types";

const MAX_CSV_BYTES = 256 * 1024;

export type IngestionErrorCode =
  | "unauthorized"
  | "forbidden"
  | "conflict"
  | "too_large"
  | "validation"
  | "unavailable"
  | "network"
  | "server";

export type IngestionActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: IngestionErrorCode;
      status: number;
      error: string;
      fields?: ValidationFieldError[];
    };

export interface WebhookInputPayload {
  sourceEventId: string;
  marketplaceOrderId: string;
  eventType: IngestionEventType;
  status: IngestionOrderStatus;
  occurredAt: string;
  processingDeadline?: string | null;
  handoffDeadline?: string;
  requiresShippingLabel?: boolean;
  shippingLabelReady?: boolean;
  complaintText?: string;
}

function mapFailure<T>(
  res: Extract<BackendResult<unknown>, { ok: false }>,
): IngestionActionResult<T> {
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
      error: res.error || "Hanya owner yang dapat melakukan impor atau simulasi webhook.",
    };
  }
  if (res.status === 409) {
    return {
      ok: false,
      code: "conflict",
      status: 409,
      error:
        res.error ||
        "ID event sudah pernah dipakai dengan isi data berbeda. Gunakan sourceEventId baru.",
    };
  }
  if (res.status === 413) {
    return {
      ok: false,
      code: "too_large",
      status: 413,
      error: res.error || "Ukuran CSV melebihi batas maksimal 256 KiB atau 1000 baris.",
    };
  }
  if (res.status === 400 || res.status === 415) {
    return {
      ok: false,
      code: "validation",
      status: res.status,
      error: res.error || "Format data tidak valid.",
      fields: res.fields,
    };
  }
  if (res.status === 503) {
    return {
      ok: false,
      code: "unavailable",
      status: 503,
      error: res.error || "Penyimpanan database belum dikonfigurasi.",
    };
  }
  return {
    ok: false,
    code: "server",
    status: res.status,
    error: res.error || "Terjadi kesalahan pada server.",
  };
}

function validateCsvRaw(csvText: unknown): string | null {
  if (typeof csvText !== "string" || !csvText.trim()) {
    return "Isi CSV tidak boleh kosong.";
  }
  const bytes = Buffer.byteLength(csvText, "utf8");
  if (bytes > MAX_CSV_BYTES) {
    return "Ukuran CSV melebihi batas maksimal 256 KiB.";
  }
  return null;
}

export async function previewCsvAction(
  csvText: string,
): Promise<IngestionActionResult<CsvPreviewResponse>> {
  const err = validateCsvRaw(csvText);
  if (err) {
    return {
      ok: false,
      code: err.includes("256 KiB") ? "too_large" : "validation",
      status: err.includes("256 KiB") ? 413 : 400,
      error: err,
    };
  }

  const res = await backendAuthFetch<CsvPreviewResponse>(
    "/api/ingestion/csv/preview",
    {
      method: "POST",
      contentType: "text/csv",
      body: csvText,
    },
  );
  if (!res.ok) return mapFailure(res);
  return { ok: true, data: res.data };
}

export async function persistCsvAction(
  csvText: string,
): Promise<IngestionActionResult<CsvPersistResponse>> {
  const err = validateCsvRaw(csvText);
  if (err) {
    return {
      ok: false,
      code: err.includes("256 KiB") ? "too_large" : "validation",
      status: err.includes("256 KiB") ? 413 : 400,
      error: err,
    };
  }

  const res = await backendAuthFetch<CsvPersistResponse>("/api/ingestion/csv", {
    method: "POST",
    contentType: "text/csv",
    body: csvText,
  });
  if (!res.ok) return mapFailure(res);

  revalidatePath("/antrean");
  return { ok: true, data: res.data };
}

function buildWebhookBody(input: WebhookInputPayload): Record<string, unknown> {
  const body: Record<string, unknown> = {
    sourceEventId: input.sourceEventId.trim(),
    marketplaceOrderId: input.marketplaceOrderId.trim(),
    eventType: input.eventType,
    status: input.status,
    occurredAt: input.occurredAt.trim(),
  };
  if (input.processingDeadline && input.processingDeadline.trim()) {
    body.processingDeadline = input.processingDeadline.trim();
  } else {
    body.processingDeadline = null;
  }
  if (input.handoffDeadline && input.handoffDeadline.trim()) {
    body.handoffDeadline = input.handoffDeadline.trim();
  }
  if (typeof input.requiresShippingLabel === "boolean") {
    body.requiresShippingLabel = input.requiresShippingLabel;
  }
  if (typeof input.shippingLabelReady === "boolean") {
    body.shippingLabelReady = input.shippingLabelReady;
  }
  if (input.complaintText && input.complaintText.trim()) {
    body.complaintText = input.complaintText.trim();
  }
  return body;
}

export async function previewWebhookAction(
  input: WebhookInputPayload,
): Promise<IngestionActionResult<WebhookPreviewResponse>> {
  const res = await backendAuthFetch<WebhookPreviewResponse>(
    "/api/ingestion/webhook/preview",
    {
      method: "POST",
      body: buildWebhookBody(input),
    },
  );
  if (!res.ok) return mapFailure(res);
  return { ok: true, data: res.data };
}

export async function persistWebhookAction(
  input: WebhookInputPayload,
): Promise<IngestionActionResult<WebhookPersistResponse>> {
  const res = await backendAuthFetch<WebhookPersistResponse>(
    "/api/ingestion/webhook",
    {
      method: "POST",
      body: buildWebhookBody(input),
    },
  );
  if (!res.ok) return mapFailure(res);

  revalidatePath("/antrean");
  return { ok: true, data: res.data };
}
