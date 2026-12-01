"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Filter, Loader2, RotateCcw } from "lucide-react";

import {
  VALID_PRIORITIES,
  VALID_RULE_CODES,
  VALID_STATUSES,
  buildQueueQueryString,
  hasActiveQueueFilters,
  isoToWibInputValue,
  priorityLabels,
  ruleCodeLabels,
  statusLabels,
  wibInputValueToIso,
} from "@/lib/queue";
import type {
  ExceptionPriority,
  QueueQuery,
  RuleCode,
  SessionUser,
  WorkflowStatus,
} from "@/lib/types";

interface QueueFiltersProps {
  query: QueueQuery;
  user: SessionUser;
  operators: SessionUser[];
}

const selectClasses =
  "min-h-10 w-full rounded-lg border border-outline-variant/70 bg-surface-container-lowest px-3 py-2 font-body-md text-body-md text-on-surface transition-colors duration-150 hover:border-outline focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary";

export default function QueueFilters({ query, user, operators }: QueueFiltersProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const active = hasActiveQueueFilters(query);

  function updateFilter(patch: Partial<QueueQuery>) {
    const next: QueueQuery = {
      ...query,
      ...patch,
      page: 1,
    };
    const qs = buildQueueQueryString(next);
    startTransition(() => {
      router.push(qs ? `/antrean?${qs}` : "/antrean");
    });
  }

  function resetFilters() {
    const qs = buildQueueQueryString({ page: 1, pageSize: query.pageSize });
    startTransition(() => {
      router.push(qs ? `/antrean?${qs}` : "/antrean");
    });
  }

  return (
    <section
      aria-label="Filter antrean exception"
      className="flex flex-col gap-space-md rounded-xl border border-outline-variant/45 bg-surface-container-lowest p-space-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Filter className="size-4 text-primary" aria-hidden />
          <h2 className="font-headline-sm text-headline-sm text-on-surface">Filter Antrean</h2>
          {isPending && (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-full bg-secondary-container px-2.5 py-0.5 font-label-sm text-label-sm text-on-secondary-container"
            >
              <Loader2 className="size-3 animate-spin" aria-hidden />
              Memperbarui...
            </span>
          )}
        </div>

        {active && (
          <button
            type="button"
            disabled={isPending}
            onClick={resetFilters}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-surface-container px-3 py-1.5 font-label-md text-label-md text-on-surface transition-colors hover:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            Reset filter
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-space-sm sm:grid-cols-2 lg:grid-cols-5">
        <div className="flex flex-col gap-1">
          <label htmlFor="filter-status" className="font-label-md text-label-md text-secondary">
            Status
          </label>
          <select
            id="filter-status"
            value={query.status ?? ""}
            disabled={isPending}
            onChange={(e) =>
              updateFilter({
                status: (e.target.value || undefined) as WorkflowStatus | undefined,
              })
            }
            className={selectClasses}
          >
            <option value="">Semua status</option>
            {VALID_STATUSES.map((st) => (
              <option key={st} value={st}>
                {statusLabels[st]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="filter-priority" className="font-label-md text-label-md text-secondary">
            Prioritas
          </label>
          <select
            id="filter-priority"
            value={query.priority ?? ""}
            disabled={isPending}
            onChange={(e) =>
              updateFilter({
                priority: (e.target.value || undefined) as ExceptionPriority | undefined,
              })
            }
            className={selectClasses}
          >
            <option value="">Semua prioritas</option>
            {VALID_PRIORITIES.map((pr) => (
              <option key={pr} value={pr}>
                {priorityLabels[pr]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="filter-rule" className="font-label-md text-label-md text-secondary">
            Aturan
          </label>
          <select
            id="filter-rule"
            value={query.ruleCode ?? ""}
            disabled={isPending}
            onChange={(e) =>
              updateFilter({
                ruleCode: (e.target.value || undefined) as RuleCode | undefined,
              })
            }
            className={selectClasses}
          >
            <option value="">Semua aturan</option>
            {VALID_RULE_CODES.map((code) => (
              <option key={code} value={code}>
                {ruleCodeLabels[code]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="filter-assignee" className="font-label-md text-label-md text-secondary">
            Penanggung Jawab
          </label>
          <select
            id="filter-assignee"
            value={query.assigneeId ?? ""}
            disabled={isPending}
            onChange={(e) =>
              updateFilter({ assigneeId: e.target.value || undefined })
            }
            className={selectClasses}
          >
            <option value="">
              {user.role === "owner" ? "Semua penanggung jawab" : "Semua yang dapat diakses"}
            </option>
            <option value="unassigned">Belum ditugaskan</option>
            {user.role === "owner" ? (
              operators.map((op) => (
                <option key={op.id} value={op.id}>
                  {op.email}
                </option>
              ))
            ) : (
              <option value={user.id}>Tugas saya ({user.email})</option>
            )}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="filter-deadline" className="font-label-md text-label-md text-secondary">
            Tenggat Sebelum (WIB)
          </label>
          <input
            id="filter-deadline"
            type="datetime-local"
            value={isoToWibInputValue(query.deadlineBefore)}
            disabled={isPending}
            onChange={(e) =>
              updateFilter({ deadlineBefore: wibInputValueToIso(e.target.value) })
            }
            className={selectClasses}
          />
        </div>
      </div>
    </section>
  );
}
