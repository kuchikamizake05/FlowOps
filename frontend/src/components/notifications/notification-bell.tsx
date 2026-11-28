"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  Loader2,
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

interface NotificationBellProps {
  initialUnreadCount: number;
}

const priorityDot: Record<ExceptionPriority, string> = {
  critical: "bg-error",
  high: "bg-error/70",
  medium: "bg-primary",
  low: "bg-outline",
};

const REFRESH_COOLDOWN_MS = 30_000;
const POLL_INTERVAL_MS = 60_000;

export default function NotificationBell({
  initialUnreadCount,
}: NotificationBellProps) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const lastFetchedRef = useRef(0);

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loadedOnce, setLoadedOnce] = useState(false);

  const loadFeed = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (!force && now - lastFetchedRef.current < REFRESH_COOLDOWN_MS) {
        return;
      }
      lastFetchedRef.current = now;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchNotificationsAction(false, 12);
        if (!res.ok) {
          if (res.code === "unauthorized") {
            router.replace("/api/auth/clear");
            return;
          }
          setError(res.error);
          return;
        }
        setItems(res.data.items);
        setUnreadCount(res.data.unreadTotal);
        setLoadedOnce(true);
      } catch {
        setError("Gagal memuat notifikasi.");
      } finally {
        setLoading(false);
      }
    },
    [router],
  );

  // Sync unread count on window focus & light periodic polling while tab is visible
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        void loadFeed(false);
      }
    };
    window.addEventListener("focus", onFocus);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadFeed(false);
      }
    }, POLL_INTERVAL_MS);

    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
    };
  }, [loadFeed]);

  // Close popover on Escape or outside click
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      void loadFeed(!loadedOnce);
    }
  }

  async function handleMarkRead(id: string) {
    if (busyId) return;
    setBusyId(id);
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
        prev.map((n) => (n.id === id ? res.data : n)),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    const unreadIds = items.filter((n) => !n.readAt).map((n) => n.id);
    if (unreadIds.length === 0 || markingAll) return;
    setMarkingAll(true);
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
        prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso })),
      );
      setUnreadCount((prev) => Math.max(0, prev - unreadIds.length));
    } finally {
      setMarkingAll(false);
    }
  }

  const unreadItems = items.filter((n) => !n.readAt);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={
          unreadCount > 0
            ? `Notifikasi (${unreadCount} belum dibaca)`
            : "Notifikasi"
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative flex size-9 cursor-pointer items-center justify-center rounded-lg bg-surface-container-low text-secondary transition-colors hover:bg-surface-container hover:text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <Bell className="size-4.5" aria-hidden />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex min-w-4.5 items-center justify-center rounded-full bg-error px-1 font-numeric-table text-[10px] font-bold text-on-error">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Inbox notifikasi"
          className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-surface-container-high bg-surface-container-lowest shadow-lg sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-surface-container px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="font-label-lg text-label-lg text-on-surface">
                Notifikasi
              </h2>
              {unreadCount > 0 && (
                <span className="rounded-full bg-error-container px-2 py-0.5 font-numeric-table text-label-sm text-on-error-container">
                  {unreadCount} baru
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {unreadItems.length > 0 && (
                <button
                  type="button"
                  disabled={markingAll}
                  onClick={handleMarkAllRead}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-label-sm text-label-sm text-primary hover:bg-surface-container disabled:opacity-50"
                >
                  <CheckCheck className="size-3.5" aria-hidden />
                  Baca semua
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadFeed(true)}
                aria-label="Segarkan notifikasi"
                className="inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-secondary hover:bg-surface-container hover:text-on-surface disabled:opacity-50"
              >
                <RefreshCw
                  className={`size-3.5 ${loading ? "motion-safe:animate-spin" : ""}`}
                  aria-hidden
                />
              </button>
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto">
            {error ? (
              <p className="p-4 font-body-sm text-body-sm text-error">{error}</p>
            ) : loading && !loadedOnce ? (
              <div className="flex items-center justify-center gap-2 p-6 font-body-sm text-body-sm text-secondary">
                <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
                Memuat notifikasi...
              </div>
            ) : items.length === 0 ? (
              <p className="p-6 text-center font-body-sm text-body-sm text-secondary">
                Belum ada notifikasi untuk akun Anda.
              </p>
            ) : (
              <ul className="divide-y divide-surface-container">
                {items.map((item) => {
                  const isUnread = !item.readAt;
                  return (
                    <li
                      key={item.id}
                      className={`flex flex-col gap-1.5 px-4 py-3 ${
                        isUnread ? "bg-secondary-container/25" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`size-2 shrink-0 rounded-full ${
                              isUnread ? priorityDot[item.priority] : "bg-outline-variant"
                            }`}
                            aria-hidden
                          />
                          <span className="font-label-md text-label-md text-on-surface">
                            {notificationKindLabels[item.kind] ?? item.kind}
                          </span>
                        </div>
                        <span className="shrink-0 font-label-sm text-label-sm text-secondary">
                          {priorityLabels[item.priority]}
                        </span>
                      </div>

                      <p className="pl-4 font-body-sm text-body-sm text-secondary">
                        {describeNotification(item.kind, item.exceptionId, item.priority)}
                      </p>

                      <div className="flex items-center justify-between gap-2 pl-4">
                        <time
                          dateTime={item.createdAt}
                          className="font-numeric-table text-label-sm text-secondary"
                        >
                          {formatWibDateTime(item.createdAt)}
                        </time>

                        <div className="flex items-center gap-2">
                          {isUnread && (
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => void handleMarkRead(item.id)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-label-sm text-label-sm text-secondary hover:bg-surface-container hover:text-on-surface disabled:opacity-50"
                            >
                              <Check className="size-3" aria-hidden />
                              Dibaca
                            </button>
                          )}
                          <Link
                            href={`/antrean/${item.exceptionId}`}
                            onClick={() => setOpen(false)}
                            className="inline-flex items-center gap-1 font-label-sm text-label-sm text-primary hover:underline"
                          >
                            #{item.exceptionId}
                            <ArrowRight className="size-3" aria-hidden />
                          </Link>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-surface-container bg-surface-container-low/60 px-4 py-2.5">
            <span className="font-label-sm text-label-sm text-secondary">
              Diperbarui berkala (tanpa push)
            </span>
            <Link
              href="/dashboard#inbox-notifikasi"
              onClick={() => setOpen(false)}
              className="font-label-sm text-label-sm text-primary hover:underline"
            >
              Lihat Inbox
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
