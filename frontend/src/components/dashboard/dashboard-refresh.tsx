"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, RefreshCw } from "lucide-react";

interface DashboardRefreshProps {
  refreshedAtLabel: string;
}

const FOCUS_COOLDOWN_MS = 30_000;
const POLL_INTERVAL_MS = 60_000;

export default function DashboardRefresh({
  refreshedAtLabel,
}: DashboardRefreshProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const lastRefreshRef = useRef(0);

  function triggerRefresh(force = false) {
    const now = Date.now();
    if (!force && now - lastRefreshRef.current < FOCUS_COOLDOWN_MS) return;
    lastRefreshRef.current = now;
    startTransition(() => {
      router.refresh();
    });
  }

  useEffect(() => {
    lastRefreshRef.current = Date.now();
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        const now = Date.now();
        if (now - lastRefreshRef.current >= FOCUS_COOLDOWN_MS) {
          lastRefreshRef.current = now;
          startTransition(() => {
            router.refresh();
          });
        }
      }
    };
    window.addEventListener("focus", onFocus);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        lastRefreshRef.current = Date.now();
        startTransition(() => {
          router.refresh();
        });
      }
    }, POLL_INTERVAL_MS);

    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
    };
  }, [router]);

  return (
    <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
      <span className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-outline-variant/45 bg-surface-container-lowest px-3 py-1.5 font-label-md text-label-md text-secondary">
        <CalendarDays className="size-4 shrink-0 text-secondary" aria-hidden />
        <span className="font-numeric-table">Diperbarui {refreshedAtLabel}</span>
      </span>

      <button
        type="button"
        disabled={isPending}
        onClick={() => triggerRefresh(true)}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-outline-variant/45 bg-surface-container-lowest px-3 py-1.5 font-label-md text-label-md text-on-surface transition-colors duration-150 hover:border-primary/50 hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
      >
        <RefreshCw
          className={`size-4 ${isPending ? "motion-safe:animate-spin" : ""}`}
          aria-hidden
        />
        {isPending ? "Menyegarkan..." : "Segarkan"}
      </button>
    </div>
  );
}
