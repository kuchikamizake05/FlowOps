import { Activity, AlertTriangle, Lock } from "lucide-react";

import { formatWibDateTime } from "@/lib/queue";
import type { OrderEventItem } from "@/lib/types";

interface OrderTimelineProps {
  events: OrderEventItem[];
  lockedForOperator?: boolean;
  errorMessage?: string | null;
}

function hasReadablePayload(payload: unknown): boolean {
  if (payload === null || payload === undefined) return false;
  if (typeof payload === "object") {
    return Object.keys(payload as Record<string, unknown>).length > 0;
  }
  return true;
}

export default function OrderTimeline({
  events,
  lockedForOperator = false,
  errorMessage = null,
}: OrderTimelineProps) {
  return (
    <section
      aria-label="Timeline event pesanan"
      className="flex flex-col gap-space-md rounded-xl bg-surface-container-lowest p-space-lg shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-headline-md text-headline-md text-on-surface">
            Timeline Event Pesanan
          </h2>
          <p className="font-body-sm text-body-sm text-secondary">
            Riwayat event pesanan yang diterima dari impor CSV atau webhook (waktu lokal WIB).
          </p>
        </div>
        {!lockedForOperator && !errorMessage && (
          <span className="rounded-full bg-secondary-container px-2.5 py-0.5 font-label-sm text-label-sm text-on-secondary-container">
            {events.length} event
          </span>
        )}
      </div>

      {lockedForOperator ? (
        <div className="flex items-start gap-3 rounded-xl bg-surface-container-low p-space-md">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary-container text-primary">
            <Lock className="size-4" aria-hidden />
          </span>
          <div className="flex flex-col gap-1">
            <p className="font-label-lg text-label-lg text-on-surface">
              Timeline pesanan terkunci sebelum claim
            </p>
            <p className="font-body-sm text-body-sm text-secondary">
              Ambil (claim) exception ini terlebih dahulu untuk membuka detail pesanan dan riwayat event lengkapnya.
            </p>
          </div>
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl bg-error-container p-space-md text-on-error-container"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-error" aria-hidden />
          <p className="font-body-sm text-body-sm">{errorMessage}</p>
        </div>
      ) : events.length === 0 ? (
        <p className="rounded-xl bg-surface-container-low p-space-md font-body-sm text-body-sm text-secondary">
          Belum ada catatan event untuk pesanan ini.
        </p>
      ) : (
        <ol className="relative flex flex-col gap-4 border-l-2 border-surface-container-high pl-5">
          {events.map((ev) => (
            <li key={ev.id} className="relative flex flex-col gap-1.5">
              <span
                aria-hidden
                className="absolute -left-[27px] top-1 flex size-4 items-center justify-center rounded-full bg-surface-container-lowest ring-2 ring-primary"
              >
                <Activity className="size-2.5 text-primary" />
              </span>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-label-lg text-label-lg text-on-surface">
                    {ev.eventType}
                  </span>
                  <span className="rounded-full bg-surface-container px-2 py-0.5 font-label-sm text-label-sm text-secondary uppercase">
                    {ev.source}
                  </span>
                </div>
                <time
                  dateTime={ev.occurredAt}
                  className="font-numeric-table text-label-sm text-secondary"
                >
                  {formatWibDateTime(ev.occurredAt)}
                </time>
              </div>

              <p className="font-body-sm text-body-sm text-secondary">
                ID Event Sumber:{" "}
                <span className="font-numeric-table text-on-surface">
                  {ev.sourceEventId}
                </span>
              </p>

              {hasReadablePayload(ev.payload) && (
                <details className="rounded-lg bg-surface-container-low px-3 py-2">
                  <summary className="cursor-pointer font-label-sm text-label-sm text-primary select-none">
                    Lihat detail payload
                  </summary>
                  <pre className="mt-2 overflow-x-auto font-mono text-xs text-on-surface-variant">
                    {JSON.stringify(ev.payload, null, 2)}
                  </pre>
                </details>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
