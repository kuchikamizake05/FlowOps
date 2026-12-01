"use server";

import { revalidatePath } from "next/cache";

import { backendAuthFetch } from "../session";
import type { NotificationItem, PaginatedResponse } from "../types";

export type NotificationActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: "unauthorized" | "not_found" | "unavailable" | "network" | "server";
      status: number;
      error: string;
    };

export interface NotificationFeedData {
  items: NotificationItem[];
  total: number;
  unreadTotal: number;
}

const NUMERIC_ID_RE = /^[1-9]\d{0,18}$/;

function mapError<T>(
  status: number,
  error: string,
): NotificationActionResult<T> {
  if (status === 0) {
    return { ok: false, code: "network", status: 0, error };
  }
  if (status === 401) {
    return {
      ok: false,
      code: "unauthorized",
      status: 401,
      error: "Sesi login Anda sudah habis. Silakan masuk kembali.",
    };
  }
  if (status === 404) {
    return {
      ok: false,
      code: "not_found",
      status: 404,
      error: "Notifikasi tidak ditemukan.",
    };
  }
  if (status === 503) {
    return {
      ok: false,
      code: "unavailable",
      status: 503,
      error: error || "Penyimpanan database belum siap.",
    };
  }
  return {
    ok: false,
    code: "server",
    status,
    error: error || "Gagal memproses notifikasi.",
  };
}

export async function fetchNotificationsAction(
  unreadOnly = false,
  pageSize = 20,
): Promise<NotificationActionResult<NotificationFeedData>> {
  const safeSize = Math.min(Math.max(1, Math.trunc(pageSize)), 50);
  const query = unreadOnly
    ? `/api/notifications?unreadOnly=true&page=1&pageSize=${safeSize}`
    : `/api/notifications?page=1&pageSize=${safeSize}`;

  const [listRes, unreadRes] = await Promise.all([
    backendAuthFetch<PaginatedResponse<NotificationItem>>(query),
    unreadOnly
      ? Promise.resolve(null)
      : backendAuthFetch<PaginatedResponse<NotificationItem>>(
          "/api/notifications?unreadOnly=true&page=1&pageSize=1",
        ),
  ]);

  if (!listRes.ok) {
    return mapError(listRes.status, listRes.error);
  }
  if (unreadRes && !unreadRes.ok) {
    if (unreadRes.status === 401) {
      return mapError(401, unreadRes.error);
    }
  }

  const unreadTotal = unreadOnly
    ? listRes.data.total
    : unreadRes && unreadRes.ok
      ? unreadRes.data.total
      : listRes.data.items.filter((n) => !n.readAt).length;

  return {
    ok: true,
    data: {
      items: listRes.data.items,
      total: listRes.data.total,
      unreadTotal,
    },
  };
}

export async function markNotificationReadAction(
  id: string,
): Promise<NotificationActionResult<NotificationItem>> {
  if (!NUMERIC_ID_RE.test(id)) {
    return {
      ok: false,
      code: "not_found",
      status: 400,
      error: "ID notifikasi tidak valid.",
    };
  }

  const res = await backendAuthFetch<{ notification: NotificationItem }>(
    `/api/notifications/${id}/read`,
    {
      method: "PATCH",
      body: {},
    },
  );

  if (!res.ok) {
    return mapError(res.status, res.error);
  }

  revalidatePath("/dashboard");
  revalidatePath("/notifikasi");
  return { ok: true, data: res.data.notification };
}

export async function markAllNotificationsReadAction(
  ids: string[],
): Promise<NotificationActionResult<{ updated: number }>> {
  const validIds = Array.from(new Set(ids.filter((id) => NUMERIC_ID_RE.test(id)))).slice(0, 50);
  if (validIds.length === 0) {
    return { ok: true, data: { updated: 0 } };
  }

  const results = await Promise.all(
    validIds.map((id) =>
      backendAuthFetch<{ notification: NotificationItem }>(
        `/api/notifications/${id}/read`,
        { method: "PATCH", body: {} },
      ),
    ),
  );

  const unauth = results.find((r) => !r.ok && r.status === 401);
  if (unauth && !unauth.ok) {
    return mapError(401, unauth.error);
  }

  const updated = results.filter((r) => r.ok).length;
  revalidatePath("/dashboard");
  revalidatePath("/notifikasi");
  return { ok: true, data: { updated } };
}
