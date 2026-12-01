"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  ChevronRight,
  RefreshCw,
} from "lucide-react";

import {
  fetchNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/lib/actions/notifications";
import {
  describeNotification,
  formatWibDateTime,
  notificationKindLabels,
  priorityLabels,
} from "@/lib/queue";
import type { ExceptionPriority, NotificationItem } from "@/lib/types";

interface NotificationInboxProps {
  initialItems: NotificationItem[];
  initialTotal: number;
  initialUnreadTotal: number;
  initialError?: string | null;
  /** "unread-only" dipakai di Dashboard agar hanya menampilkan notif belum dibaca. */
  mode?: "full" | "unread-only";
}

const priorityBadge: Record<ExceptionPriority, string> = {
  critical: "bg-error-container text-error font-semibold",
  high: "bg-error-container/80 text-on-error-container font-medium",
  medium: "bg-surface-container-low text-secondary font-medium",
  low: "bg-surface-container-low text-secondary",
};

export default function NotificationInbox({
  initialItems,
  initialTotal,
  initialUnreadTotal,
  initialError = null,
  mode = "full",
}: NotificationInboxProps) {
  const router = useRouter();
  const isUnreadOnlyMode = mode === "unread-only";

  const [items, setItems] = useState<NotificationItem[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [unreadTotal, setUnreadTotal] = useState(initialUnreadTotal);
  const [unreadOnly, setUnreadOnly] = useState(isUnreadOnlyMode);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  async function reload(nextUnreadOnly: boolean) {
    const effectiveUnread = isUnreadOnlyMode ? true : nextUnreadOnly;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchNotificationsAction(
        effectiveUnread,
        isUnreadOnlyMode ? 5 : 30,
      );
      if (!res.ok) {
        if (res.code === "unauthorized") {
          router.replace("/api/auth/clear");
          return;
        }
        setError(res.error);
        return;
      }
      setItems(res.data.items);
      setTotal(res.data.total);
      setUnreadTotal(res.data.unreadTotal);
      setUnreadOnly(effectiveUnread);
    } catch {
      setError("Gagal memuat inbox notifikasi.");
    } finally {
      setLoading(false);
    }
  }

  async function handleMarkRead(id: string) {
    if (busyId) return;
    setBusyId(id);
    setError(null);
    try {
      const res = await markNotificationReadAction(id);
      if (!res.ok) {
        if (res.code === "unauthorized") {
          router.replace("/api/auth/clear");
          return;
        }
        setError(res.error);
        return;
      }
      setItems((prev) =>
        unreadOnly
          ? prev.filter((n) => n.id !== id)
          : prev.map((n) => (n.id === id ? res.data : n)),
      );
      setUnreadTotal((prev) => Math.max(0, prev - 1));
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    const unreadIds = items.filter((n) => !n.readAt).map((n) => n.id);
    if (unreadIds.length === 0 || markingAll) return;
    setMarkingAll(true);
    setError(null);
    try {
      const res = await markAllNotificationsReadAction(unreadIds);
      if (!res.ok) {
        if (res.code === "unauthorized") {
          router.replace("/api/auth/clear");
          return;
        }
        setError(res.error);
        return;
      }
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        unreadOnly
          ? []
          : prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso })),
      );
      setUnreadTotal((prev) => Math.max(0, prev - unreadIds.length));
    } finally {
      setMarkingAll(false);
    }
  }

  const hasUnreadInList = items.some((n) => !n.readAt);

  return (
    <section
      id="inbox-notifikasi"
      aria-label={isUnreadOnlyMode ? "Notifikasi belum dibaca" : "Inbox notifikasi pengguna"}
      className="flex flex-col overflow-hidden rounded-xl border border-outline-variant/45 bg-surface-container-lowest"
    >
      <div className="flex flex-col justify-between gap-space-sm border-b border-surface-container px-space-lg py-4 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <Bell className="size-4.5 text-primary" aria-hidden />
            <h2 className="font-headline-md text-headline-md text-on-surface">
              {isUnreadOnlyMode ? "Notifikasi Belum Dibaca" : "Inbox Notifikasi"}
            </h2>
            {unreadTotal > 0 && (
              <span className="rounded-md bg-error-container px-2 py-0.5 font-numeric-table text-label-sm text-on-error-container">
                {unreadTotal} baru
              </span>
            )}
          </div>
          <p className="font-body-sm text-body-sm text-secondary">
            {isUnreadOnlyMode
              ? unreadTotal > 0
                ? `${unreadTotal} notifikasi belum dibaca.`
                : "Semua notifikasi sudah dibaca."
              : `${total} notifikasi untuk akun Anda.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isUnreadOnlyMode && (
            <div className="inline-flex rounded-lg bg-surface-container p-0.5">
              <button
                type="button"
                disabled={loading}
                onClick={() => void reload(false)}
                className={`rounded-md px-3 py-1 font-label-sm text-label-sm transition-colors ${
                  !unreadOnly
                    ? "bg-surface-container-lowest text-primary shadow-2xs"
                    : "text-secondary hover:text-on-surface"
                }`}
              >
                Semua
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void reload(true)}
                className={`rounded-md px-3 py-1 font-label-sm text-label-sm transition-colors ${
                  unreadOnly
                    ? "bg-surface-container-lowest text-primary shadow-2xs"
                    : "text-secondary hover:text-on-surface"
                }`}
              >
                Belum Dibaca
              </button>
            </div>
          )}

          {hasUnreadInList && (
            <button
              type="button"
              disabled={markingAll || loading}
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1 rounded-lg bg-secondary-container px-3 py-1.5 font-label-sm text-label-sm text-on-secondary-container transition-colors hover:bg-surface-container-high disabled:opacity-50"
            >
              <CheckCheck className="size-3.5" aria-hidden />
              Tandai semua dibaca
            </button>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void reload(unreadOnly)}
            aria-label="Segarkan notifikasi"
            className="inline-flex items-center gap-1 rounded-lg border border-outline-variant/60 bg-surface-container-lowest px-2.5 py-1.5 font-label-sm text-label-sm text-secondary transition-colors hover:border-primary/50 hover:text-on-surface disabled:opacity-50"
          >
            <RefreshCw
              className={`size-3.5 ${loading ? "motion-safe:animate-spin" : ""}`}
              aria-hidden
            />
            Segarkan
          </button>

          {isUnreadOnlyMode && (
            <Link
              href="/notifikasi"
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-label-md text-label-md text-primary transition-colors hover:bg-primary-fixed/40"
            >
              Lihat Semua
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="m-space-md flex items-center gap-2 rounded-lg bg-error-container p-3 font-body-sm text-body-sm text-on-error-container"
        >
          <AlertTriangle className="size-4 shrink-0 text-error" aria-hidden />
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 p-8 text-center">
          <p className="font-body-md text-body-md text-secondary">
            {isUnreadOnlyMode || unreadOnly
              ? "Tidak ada notifikasi baru."
              : "Belum ada notifikasi untuk akun Anda."}
          </p>
          {isUnreadOnlyMode && (
            <Link
              href="/notifikasi"
              className="inline-flex items-center gap-1 font-label-md text-label-md text-primary hover:underline"
            >
              Lihat riwayat notifikasi
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-surface-container">
          {items.map((item) => {
            const isUnread = !item.readAt;
            return (
              <li
                key={item.id}
                className={`flex flex-col justify-between gap-3 px-space-lg py-3.5 sm:flex-row sm:items-center ${
                  isUnread ? "bg-secondary-container/20" : ""
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`mt-1.5 size-2.5 shrink-0 rounded-full ${
                      isUnread ? "bg-primary" : "bg-outline-variant"
                    }`}
                    aria-hidden
                  />
                  <div className="flex flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-label-lg text-label-lg text-on-surface">
                        {notificationKindLabels[item.kind] ?? item.kind}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 font-label-sm text-label-sm ${priorityBadge[item.priority]}`}
                      >
                        {priorityLabels[item.priority]}
                      </span>
                      {!isUnread && (
                        <span className="font-label-sm text-label-sm text-secondary">
                          Sudah dibaca
                        </span>
                      )}
                    </div>
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      {describeNotification(item.kind, item.exceptionId, item.priority)}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-label-sm text-label-sm text-secondary">
                      <time dateTime={item.createdAt} className="font-numeric-table">
                        {formatWibDateTime(item.createdAt)}
                      </time>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto">
                  {isUnread && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleMarkRead(item.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-surface-container px-2.5 py-1.5 font-label-sm text-label-sm text-on-surface transition-colors hover:bg-surface-container-high disabled:opacity-50"
                    >
                      <Check className="size-3.5" aria-hidden />
                      Tandai dibaca
                    </button>
                  )}
                  <Link
                    href={`/antrean/${item.exceptionId}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-outline-variant/60 bg-surface-container-lowest px-3 py-1.5 font-label-sm text-label-sm text-primary transition-colors hover:border-primary/50 hover:bg-primary-fixed/30"
                  >
                    Lihat Detail
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
