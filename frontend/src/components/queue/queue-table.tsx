"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlarmClock,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  UserPlus,
} from "lucide-react";

import {
  PAGE_SIZE_OPTIONS,
  buildQueueQueryString,
  formatDeadlineDisplay,
  priorityLabels,
  statusLabels,
} from "@/lib/queue";
import type {
  ExceptionItem,
  ExceptionPriority,
  QueueQuery,
  WorkflowStatus,
} from "@/lib/types";

interface QueueTableProps {
  items: ExceptionItem[];
  total: number;
  query: QueueQuery;
  assigneeNames: Record<string, string>;
}

const priorityBadgeStyles: Record<ExceptionPriority, string> = {
  critical: "bg-error-container text-on-error-container font-semibold",
  high: "bg-error-container/60 text-error font-semibold",
  medium: "bg-secondary-container text-on-secondary-container font-medium",
  low: "bg-surface-container text-secondary font-medium",
};

const priorityBarStyles: Record<ExceptionPriority, string> = {
  critical: "bg-error",
  high: "bg-error/70",
  medium: "bg-primary",
  low: "bg-outline-variant",
};

const statusStyles: Record<WorkflowStatus, { pill: string; dot: string }> = {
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

const deadlineToneStyles = {
  critical: "bg-error-container text-on-error-container font-semibold",
  warning: "bg-error-container/60 text-error font-semibold",
  neutral: "bg-surface-container text-secondary",
};

function initialsFromEmail(label: string): string {
  const local = label.split("@")[0] ?? label;
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return local.slice(0, 2).toUpperCase();
}

export default function QueueTable({
  items,
  total,
  query,
  assigneeNames,
}: QueueTableProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
  const startIdx = total === 0 ? 0 : (query.page - 1) * query.pageSize + 1;
  const endIdx = Math.min(total, query.page * query.pageSize);

  function goTo(patch: Partial<QueueQuery>) {
    const next: QueueQuery = { ...query, ...patch };
    const qs = buildQueueQueryString(next);
    startTransition(() => {
      router.push(qs ? `/antrean?${qs}` : "/antrean");
    });
  }

  return (
    <section
      aria-label="Daftar antrean exception"
      className="flex flex-col overflow-hidden rounded-xl bg-surface-container-lowest shadow-sm"
    >
      <div className="flex flex-col justify-between gap-space-sm p-space-lg sm:flex-row sm:items-center">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <h2 className="font-headline-md text-headline-md text-on-surface">
              Daftar Exception
            </h2>
            <span className="rounded-full bg-secondary-container px-2.5 py-0.5 font-label-sm text-label-sm text-on-secondary-container">
              {total} total
            </span>
          </div>
          <p className="font-body-sm text-body-sm text-secondary">
            Diurutkan langsung oleh server berdasarkan prioritas tertinggi dan tenggat terdekat.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="queue-page-size"
            className="font-label-md text-label-md text-secondary whitespace-nowrap"
          >
            Per halaman
          </label>
          <select
            id="queue-page-size"
            value={query.pageSize}
            disabled={isPending}
            onChange={(e) =>
              goTo({ pageSize: Number(e.target.value), page: 1 })
            }
            className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 font-numeric-table text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tampilan kartu untuk layar kecil */}
      <div className="flex flex-col divide-y divide-surface-container md:hidden">
        {items.map((item) => {
          const deadline = formatDeadlineDisplay(item.processingDeadline);
          const stStyle = statusStyles[item.status];
          const assigneeLabel = item.assigneeId
            ? assigneeNames[item.assigneeId] ?? item.assigneeId
            : null;

          return (
            <article
              key={item.id}
              className={`flex flex-col gap-3 p-space-md ${
                item.priority === "critical" ? "bg-error-container/10" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-5 w-1.5 rounded-full ${priorityBarStyles[item.priority]}`}
                    aria-hidden
                  />
                  <span className="font-numeric-table font-semibold text-on-surface">
                    {item.marketplaceOrderId}
                  </span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-label-sm text-label-sm ${priorityBadgeStyles[item.priority]}`}
                >
                  {priorityLabels[item.priority]}
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <span className="font-label-md text-label-md text-primary">
                  {item.ruleCode}
                </span>
                <p className="font-body-md text-body-md text-on-surface">
                  {item.reason}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-numeric-table text-label-sm ${deadlineToneStyles[deadline.tone]}`}
                >
                  {deadline.tone === "critical" ? (
                    <AlarmClock className="size-3.5" aria-hidden />
                  ) : (
                    <Clock className="size-3.5" aria-hidden />
                  )}
                  {deadline.label}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-label-sm text-label-sm ${stStyle.pill}`}
                >
                  <span className={`size-1.5 rounded-full ${stStyle.dot}`} aria-hidden />
                  {statusLabels[item.status]}
                </span>
              </div>

              <div className="flex items-center justify-between pt-1">
                {assigneeLabel ? (
                  <span className="font-label-md text-label-md text-secondary truncate">
                    {assigneeLabel}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-tertiary-fixed px-2.5 py-0.5 font-label-sm text-label-sm text-on-tertiary-fixed">
                    <UserPlus className="size-3.5" aria-hidden />
                    Belum ditugaskan
                  </span>
                )}
                <Link
                  href={`/antrean/${item.id}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-surface-container px-3 py-1.5 font-label-md text-label-md text-primary transition-colors hover:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Lihat Detail
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
            </article>
          );
        })}
      </div>

      {/* Tampilan tabel untuk desktop */}
      <div className="hidden w-full overflow-x-auto md:block">
        <table className="w-full min-w-220 border-collapse text-left font-body-md text-body-md">
          <thead className="bg-surface-container-low font-label-md text-label-md tracking-wider text-secondary uppercase">
            <tr>
              <th scope="col" className="px-space-lg py-3.5 font-semibold">
                ID Pesanan
              </th>
              <th scope="col" className="px-space-md py-3.5 font-semibold">
                Aturan &amp; Alasan
              </th>
              <th scope="col" className="px-space-md py-3.5 font-semibold">
                Prioritas
              </th>
              <th scope="col" className="px-space-md py-3.5 font-semibold">
                Tenggat (WIB)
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
              const stStyle = statusStyles[item.status];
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
                        className={`h-6 w-1.5 rounded-full ${priorityBarStyles[item.priority]}`}
                        aria-hidden
                      />
                      <div className="flex flex-col">
                        <span className="font-numeric-table font-semibold">
                          {item.marketplaceOrderId}
                        </span>
                        <span className="font-label-sm text-label-sm text-secondary">
                          #{item.id}
                        </span>
                      </div>
                    </div>
                  </td>

                  <td className="max-w-md px-space-md py-4">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-label-lg text-label-lg text-primary">
                        {item.ruleCode}
                      </span>
                      <span className="font-body-sm text-body-sm text-on-surface">
                        {item.reason}
                      </span>
                    </div>
                  </td>

                  <td className="px-space-md py-4 whitespace-nowrap">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 font-label-md text-label-md ${priorityBadgeStyles[item.priority]}`}
                    >
                      {priorityLabels[item.priority]}
                    </span>
                  </td>

                  <td className="px-space-md py-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-numeric-table text-label-md ${deadlineToneStyles[deadline.tone]}`}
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
                          {initialsFromEmail(assigneeLabel)}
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
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-label-md text-label-md ${stStyle.pill}`}
                    >
                      <span className={`size-1.5 rounded-full ${stStyle.dot}`} aria-hidden />
                      {statusLabels[item.status]}
                    </span>
                  </td>

                  <td className="px-space-lg py-4 text-right whitespace-nowrap">
                    <Link
                      href={`/antrean/${item.id}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-surface-container-lowest px-3 py-1.5 font-label-md text-label-md text-primary shadow-sm transition-colors hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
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

      {/* Pagination */}
      <nav
        aria-label="Navigasi halaman antrean"
        className="flex flex-col items-center justify-between gap-space-sm border-t border-surface-container bg-surface-container-low/60 px-space-lg py-3 sm:flex-row"
      >
        <p className="font-body-sm text-body-sm text-secondary">
          Menampilkan <span className="font-semibold text-on-surface">{startIdx}</span> sampai{" "}
          <span className="font-semibold text-on-surface">{endIdx}</span> dari{" "}
          <span className="font-semibold text-on-surface">{total}</span> exception
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isPending || query.page <= 1}
            onClick={() => goTo({ page: query.page - 1 })}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-surface-container-lowest px-3 py-1.5 font-label-md text-label-md text-on-surface shadow-2xs transition-colors hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ChevronLeft className="size-4" aria-hidden />
            Sebelumnya
          </button>

          <span className="px-2 font-numeric-table text-label-md text-secondary">
            Halaman {query.page} / {totalPages}
          </span>

          <button
            type="button"
            disabled={isPending || query.page >= totalPages}
            onClick={() => goTo({ page: query.page + 1 })}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-surface-container-lowest px-3 py-1.5 font-label-md text-label-md text-on-surface shadow-2xs transition-colors hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            Berikutnya
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      </nav>
    </section>
  );
}
