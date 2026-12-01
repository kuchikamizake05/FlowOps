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
  critical: "text-error font-semibold",
  warning: "text-amber-700 font-medium",
  neutral: "text-secondary",
};

const priorityIndicator: Record<ExceptionPriority, { dot: string; text: string }> = {
  critical: { dot: "bg-error", text: "text-error font-semibold" },
  high: { dot: "bg-amber-600", text: "text-on-surface-variant font-medium" },
  medium: { dot: "bg-primary", text: "text-secondary" },
  low: { dot: "bg-outline", text: "text-secondary" },
};

const statusPill: Record<WorkflowStatus, { pill: string; dot: string }> = {
  open: {
    pill: "bg-surface-container-low text-on-surface-variant",
    dot: "bg-outline",
  },
  in_progress: {
    pill: "bg-primary-fixed/50 text-on-primary-fixed",
    dot: "bg-primary",
  },
  resolved: {
    pill: "bg-success-container text-on-success-container",
    dot: "bg-success",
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
      className="flex flex-col overflow-hidden rounded-xl border border-outline-variant/45 bg-surface-container-lowest"
    >
      <div className="flex flex-col justify-between gap-space-sm border-b border-surface-container px-space-lg py-4 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-headline-md text-headline-md text-on-surface">
              Butuh Tindakan Segera
            </h2>
            <span className="rounded-md bg-surface-container px-2 py-0.5 font-numeric-table text-label-sm text-secondary">
              {items.length} teratas
            </span>
          </div>
          <p className="font-body-sm text-body-sm text-secondary">
            Prioritas tertinggi dan tenggat terdekat.
          </p>
        </div>

        <Link
          href="/antrean"
          className="inline-flex min-h-10 items-center gap-1 self-start rounded-lg px-2.5 py-1.5 font-label-lg text-label-lg text-primary transition-colors duration-150 hover:bg-primary-fixed/40 sm:self-auto"
        >
          Buka Antrean Lengkap
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="p-10 text-center font-body-md text-body-md text-secondary">
          Tidak ada exception aktif saat ini. Semua pesanan dalam kondisi aman.
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-220 border-collapse text-left font-body-md text-body-md">
            <thead className="border-b border-surface-container bg-surface-container-low/80 font-label-md text-label-md text-secondary">
              <tr>
                <th scope="col" className="px-space-lg py-3 font-semibold">
                  ID Pesanan
                </th>
                <th scope="col" className="px-space-md py-3 font-semibold">
                  Aturan &amp; Masalah
                </th>
                <th scope="col" className="px-space-md py-3 font-semibold">
                  Sisa Waktu / Tenggat
                </th>
                <th scope="col" className="px-space-md py-3 font-semibold">
                  Penanggung Jawab
                </th>
                <th scope="col" className="px-space-md py-3 font-semibold">
                  Status
                </th>
                <th scope="col" className="px-space-lg py-3 text-right font-semibold">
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
                    className="transition-colors duration-150 hover:bg-surface-container-low/70"
                  >
                    <td className="px-space-lg py-3.5 whitespace-nowrap">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-numeric-table font-semibold text-on-surface">
                          {item.marketplaceOrderId}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 font-label-sm text-label-sm ${priorityIndicator[item.priority].text}`}
                        >
                          <span
                            className={`size-1.5 rounded-full ${priorityIndicator[item.priority].dot}`}
                            aria-hidden
                          />
                          {priorityLabels[item.priority]}
                        </span>
                      </div>
                    </td>

                    <td className="max-w-md px-space-md py-3.5">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-label-lg text-label-lg text-primary">
                          {item.ruleCode}
                        </span>
                        <span className="line-clamp-2 font-body-sm text-body-sm text-on-surface-variant">
                          {item.reason}
                        </span>
                      </div>
                    </td>

                    <td className="px-space-md py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 font-numeric-table text-label-md ${deadlineStyles[deadline.tone]}`}
                      >
                        {deadline.tone === "critical" ? (
                          <AlarmClock className="size-3.5 shrink-0" aria-hidden />
                        ) : (
                          <Clock className="size-3.5 shrink-0" aria-hidden />
                        )}
                        {deadline.label}
                      </span>
                    </td>

                    <td className="px-space-md py-3.5 whitespace-nowrap">
                      {assigneeLabel ? (
                        <div className="flex items-center gap-2">
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-container-high font-label-sm text-label-sm text-on-surface">
                            {initialsFromLabel(assigneeLabel)}
                          </span>
                          <span className="max-w-44 truncate font-label-md text-label-md">
                            {assigneeLabel}
                          </span>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-container-low px-2 py-0.5 font-label-sm text-label-sm text-secondary">
                          <UserPlus className="size-3.5 shrink-0" aria-hidden />
                          Belum ditugaskan
                        </span>
                      )}
                    </td>

                    <td className="px-space-md py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-label-md text-label-md ${st.pill}`}
                      >
                        <span
                          className={`size-1.5 shrink-0 rounded-full ${st.dot}`}
                          aria-hidden
                        />
                        {statusLabels[item.status]}
                      </span>
                    </td>

                    <td className="px-space-lg py-3.5 text-right whitespace-nowrap">
                      <Link
                        href={`/antrean/${item.id}`}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-outline-variant/60 bg-surface-container-lowest px-3 py-1.5 font-label-md text-label-md text-primary transition-colors duration-150 hover:border-primary/50 hover:bg-primary-fixed/30"
                      >
                        Lihat Detail
                        <ArrowRight className="size-3.5" aria-hidden />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-surface-container bg-surface-container-low/50 px-space-lg py-3">
        <span className="font-body-sm text-body-sm text-secondary">
          Menampilkan {items.length} dari {totalActive} exception aktif
        </span>
        <Link
          href="/antrean"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 font-label-md text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-container"
        >
          Lihat Semua ({totalActive})
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
