import Link from "next/link";
import {
  AlarmClock,
  ArrowRight,
  ChevronRight,
  Clock,
  UserPlus,
} from "lucide-react";

import {
  formatDeadlineDisplay,
  priorityLabels,
  statusLabels,
} from "@/lib/queue";
import type {
  ExceptionItem,
  ExceptionPriority,
  WorkflowStatus,
} from "@/lib/types";

const deadlineStyles = {
  critical: "bg-error-container text-on-error-container font-semibold",
  warning: "bg-error-container/60 text-error font-semibold",
  neutral: "bg-surface-container text-secondary",
};

const priorityBar: Record<ExceptionPriority, string> = {
  critical: "bg-error",
  high: "bg-error/70",
  medium: "bg-primary",
  low: "bg-outline-variant",
};

const statusPill: Record<WorkflowStatus, { pill: string; dot: string }> = {
  open: {
    pill: "bg-surface-container-high text-on-surface-variant",
    dot: "bg-outline",
  },
  in_progress: {
    pill: "bg-secondary-container text-on-surface",
    dot: "bg-primary",
  },
  resolved: {
    pill: "bg-primary-fixed text-on-primary-fixed",
    dot: "bg-primary",
  },
};

function initialsFromLabel(label: string): string {
  const local = label.split("@")[0] ?? label;
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return local.slice(0, 2).toUpperCase();
}

interface UrgentOrdersProps {
  items: ExceptionItem[];
  totalActive: number;
  assigneeNames: Record<string, string>;
}

export default function UrgentOrders({
  items,
  totalActive,
  assigneeNames,
}: UrgentOrdersProps) {
  return (
    <section
      aria-label="Pesanan butuh tindakan segera"
      className="flex flex-col overflow-hidden rounded-xl bg-surface-container-lowest shadow-sm"
    >
      <div className="flex flex-col justify-between gap-space-sm p-space-lg sm:flex-row sm:items-center">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <h2 className="font-headline-md text-headline-md text-on-surface">
              Butuh Tindakan Segera
            </h2>
            <span className="rounded-full bg-error-container px-2.5 py-0.5 font-label-sm text-label-sm text-on-error-container">
              {items.length} teratas
            </span>
          </div>
          <p className="font-body-sm text-body-sm text-secondary">
            Exception aktif dengan prioritas tertinggi dan tenggat SLA terdekat.
          </p>
        </div>

        <Link
          href="/antrean"
          className="inline-flex items-center gap-1 font-label-lg text-label-lg text-primary hover:underline"
        >
          Buka Antrean Lengkap
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="border-t border-surface-container p-8 text-center font-body-md text-body-md text-secondary">
          Tidak ada exception aktif saat ini. Semua pesanan dalam kondisi aman.
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-220 border-collapse text-left font-body-md text-body-md">
            <thead className="bg-surface-container-low font-label-md text-label-md tracking-wider text-secondary uppercase">
              <tr>
                <th scope="col" className="px-space-lg py-3.5 font-semibold">
                  ID Pesanan
                </th>
                <th scope="col" className="px-space-md py-3.5 font-semibold">
                  Aturan &amp; Masalah
                </th>
                <th scope="col" className="px-space-md py-3.5 font-semibold">
                  Sisa Waktu / Tenggat
                </th>
                <th scope="col" className="px-space-md py-3.5 font-semibold">
                  Penanggung Jawab
                </th>
                <th scope="col" className="px-space-md py-3.5 font-semibold">
                  Status
                </th>
                <th scope="col" className="px-space-lg py-3.5 text-right font-semibold">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container text-on-surface">
              {items.map((item) => {
                const deadline = formatDeadlineDisplay(item.processingDeadline);
                const st = statusPill[item.status];
                const assigneeLabel = item.assigneeId
                  ? assigneeNames[item.assigneeId] ?? item.assigneeId
                  : null;

                return (
                  <tr
                    key={item.id}
                    className={`transition-colors hover:bg-surface-container-low/70 ${
                      item.priority === "critical" ? "bg-error-container/10" : ""
                    }`}
                  >
                    <td className="px-space-lg py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-6 w-1.5 rounded-full ${priorityBar[item.priority]}`}
                          aria-hidden
                        />
                        <div className="flex flex-col">
                          <span className="font-numeric-table font-semibold">
                            {item.marketplaceOrderId}
                          </span>
                          <span className="font-label-sm text-label-sm text-secondary">
                            {priorityLabels[item.priority]}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="max-w-md px-space-md py-4">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-label-lg text-label-lg text-primary">
                          {item.ruleCode}
                        </span>
                        <span className="line-clamp-2 font-body-sm text-body-sm text-on-surface">
                          {item.reason}
                        </span>
                      </div>
                    </td>

                    <td className="px-space-md py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-numeric-table text-label-md ${deadlineStyles[deadline.tone]}`}
                      >
                        {deadline.tone === "critical" ? (
                          <AlarmClock className="size-3.5" aria-hidden />
                        ) : (
                          <Clock className="size-3.5" aria-hidden />
                        )}
                        {deadline.label}
                      </span>
                    </td>

                    <td className="px-space-md py-4 whitespace-nowrap">
                      {assigneeLabel ? (
                        <div className="flex items-center gap-2">
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-container-high font-label-sm text-label-sm">
                            {initialsFromLabel(assigneeLabel)}
                          </span>
                          <span className="max-w-44 truncate font-label-md text-label-md">
                            {assigneeLabel}
                          </span>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-tertiary-fixed px-2.5 py-1 font-label-sm text-label-sm text-on-tertiary-fixed">
                          <UserPlus className="size-3.5" aria-hidden />
                          Belum ditugaskan
                        </span>
                      )}
                    </td>

                    <td className="px-space-md py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-label-md text-label-md ${st.pill}`}
                      >
                        <span
                          className={`size-1.5 rounded-full ${st.dot}`}
                          aria-hidden
                        />
                        {statusLabels[item.status]}
                      </span>
                    </td>

                    <td className="px-space-lg py-4 text-right whitespace-nowrap">
                      <Link
                        href={`/antrean/${item.id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-surface-container-lowest px-3 py-1.5 font-label-md text-label-md text-primary shadow-sm transition-colors hover:bg-surface-container"
                      >
                        Lihat Detail
                        <ArrowRight className="size-4" aria-hidden />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-center border-t border-surface-container bg-surface-container-low/60 p-space-md">
        <Link
          href="/antrean"
          className="inline-flex items-center gap-2 rounded-lg bg-primary-container px-5 py-2 font-label-lg text-label-lg text-on-primary shadow-sm transition-opacity hover:opacity-95"
        >
          Lihat Semua Exception Aktif ({totalActive})
          <ArrowRight className="size-4.5" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
