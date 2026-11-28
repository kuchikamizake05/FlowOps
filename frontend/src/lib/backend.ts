import "server-only";

import { backendBaseUrl } from "./config";
import type { ValidationFieldError } from "./types";

const DEFAULT_TIMEOUT_MS = 10_000;

export type BackendMethod = "GET" | "POST" | "PATCH" | "DELETE";

export interface BackendFetchOptions {
  method?: BackendMethod;
  token?: string;
  body?: unknown;
  /** Gunakan "text/csv" dengan body bertipe string untuk unggahan CSV mentah. */
  contentType?: "application/json" | "text/csv";
  timeoutMs?: number;
}

export type BackendResult<T> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      status: number;
      error: string;
      fields?: ValidationFieldError[];
      isTimeout?: boolean;
    };

function parseErrorPayload(payload: unknown): {
  error: string;
  fields?: ValidationFieldError[];
} {
  if (!payload || typeof payload !== "object") {
    return { error: "Permintaan ke server gagal." };
  }
  const obj = payload as Record<string, unknown>;
  const message =
    (typeof obj.error === "string" && obj.error) ||
    (typeof obj.message === "string" && obj.message) ||
    "Permintaan ke server gagal.";

  const fields = Array.isArray(obj.fields)
    ? obj.fields.filter(
        (item): item is ValidationFieldError =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as Record<string, unknown>).field === "string" &&
          typeof (item as Record<string, unknown>).message === "string",
      )
    : undefined;

  return { error: message, fields: fields?.length ? fields : undefined };
}

export async function backendFetch<T>(
  path: string,
  options?: BackendFetchOptions,
): Promise<BackendResult<T>> {
  const url = `${backendBaseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  const contentType = options?.contentType ?? "application/json";
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const headers: Record<string, string> = {};
  if (options?.body !== undefined || contentType === "application/json") {
    headers["Content-Type"] = contentType;
  }
  if (options?.token) {
    headers["Authorization"] = `Bearer ${options.token}`;
  }

  let encodedBody: string | undefined;
  if (options?.body !== undefined) {
    if (contentType === "text/csv") {
      encodedBody = typeof options.body === "string" ? options.body : String(options.body);
    } else {
      encodedBody = JSON.stringify(options.body);
    }
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: options?.method ?? "GET",
      headers,
      body: encodedBody,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      ok: false,
      status: 0,
      isTimeout,
      error: isTimeout
        ? "Permintaan ke server melebihi batas waktu. Coba lagi."
        : "Tidak dapat menghubungi server. Periksa koneksi Anda.",
    };
  }

  if (!res.ok) {
    const errorPayload = await res.json().catch(() => null);
    const parsed = parseErrorPayload(errorPayload);
    return {
      ok: false,
      status: res.status,
      error: parsed.error,
      fields: parsed.fields,
    };
  }

  if (res.status === 204) {
    return { ok: true, status: 204, data: undefined as T };
  }

  const data: T | null = await res.json().catch(() => null);
  if (data === null) {
    return { ok: false, status: res.status, error: "Respons server tidak valid." };
  }
  return { ok: true, status: res.status, data };
}
