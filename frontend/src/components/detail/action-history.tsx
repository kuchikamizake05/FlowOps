import { ClipboardList } from "lucide-react";

import {
  actionTypeLabels,
  formatWibDateTime,
  statusLabels,
} from "@/lib/queue";
import type { ActionLogItem, WorkflowStatus } from "@/lib/types";

interface ActionHistoryProps {
  actions: ActionLogItem[];
  assigneeNames: Record<string, string>;
}

function readStateString(
  state: Record<string, unknown> | null,
  key: string,
): string | null {
  if (!state) return null;
  const val = state[key];
  return typeof val === "string" ? val : null;
}

function formatStatusLabel(raw: string | null): string | null {
  if (!raw) return null;
  if (raw in statusLabels) {
    return statusLabels[raw as WorkflowStatus];
  }
  return raw;
}

export default function ActionHistory({
  actions,
  assigneeNames,
}: ActionHistoryProps) {
  return (
    <section
      aria-label="Riwayat tindakan exception"
      className="flex flex-col gap-space-md rounded-xl border border-outline-variant/45 bg-surface-container-lowest p-space-lg"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-headline-md text-headline-md text-on-surface">
            Riwayat Tindakan
          </h2>
          <p className="font-body-sm text-body-sm text-secondary">
            Log klaim, penugasan, dan perubahan status.
          </p>
        </div>
        <span className="rounded-full bg-secondary-container px-2.5 py-0.5 font-label-sm text-label-sm text-on-secondary-container">
          {actions.length} tindakan
        </span>
      </div>

      {actions.length === 0 ? (
        <p className="rounded-xl bg-surface-container-low p-space-md font-body-sm text-body-sm text-secondary">
          Belum ada tindakan yang tercatat untuk exception ini.
        </p>
      ) : (
        <ol className="flex flex-col divide-y divide-surface-container">
          {actions.map((item) => {
            const actorLabel = assigneeNames[item.actorId] ?? item.actorId;
            const beforeStatus = formatStatusLabel(
              readStateString(item.beforeState, "status"),
            );
            const afterStatus = formatStatusLabel(
              readStateString(item.afterState, "status"),
            );
            const beforeAssigneeRaw = readStateString(
              item.beforeState,
              "assigneeId",
            );
            const afterAssigneeRaw = readStateString(
              item.afterState,
              "assigneeId",
            );
            const statusChanged =
              beforeStatus && afterStatus && beforeStatus !== afterStatus;
            const assigneeChanged = beforeAssigneeRaw !== afterAssigneeRaw;

            return (
              <li key={item.id} className="flex flex-col gap-2 py-3.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-container text-primary">
                      <ClipboardList className="size-3.5" aria-hidden />
                    </span>
                    <div className="flex flex-col">
                      <span className="font-label-lg text-label-lg text-on-surface">
                        {actionTypeLabels[item.action] ?? item.action}
                      </span>
                      <span className="font-body-sm text-body-sm text-secondary">
                        Oleh {actorLabel}
                      </span>
                    </div>
                  </div>

                  <time
                    dateTime={item.createdAt}
                    className="font-numeric-table text-label-sm text-secondary"
                  >
                    {formatWibDateTime(item.createdAt)}
                  </time>
                </div>

                {(statusChanged || assigneeChanged) && (
                  <div className="flex flex-wrap items-center gap-2 pl-9">
                    {statusChanged && (
                      <span className="rounded-full bg-surface-container-low px-2.5 py-0.5 font-label-sm text-label-sm text-on-surface-variant">
                        Status: {beforeStatus} ke {afterStatus}
                      </span>
                    )}
                    {assigneeChanged && (
                      <span className="rounded-full bg-surface-container-low px-2.5 py-0.5 font-label-sm text-label-sm text-on-surface-variant">
                        Penanggung jawab:{" "}
                        {beforeAssigneeRaw
                          ? assigneeNames[beforeAssigneeRaw] ?? beforeAssigneeRaw
                          : "Belum ditugaskan"}{" "}
                        ke{" "}
                        {afterAssigneeRaw
                          ? assigneeNames[afterAssigneeRaw] ?? afterAssigneeRaw
                          : "Belum ditugaskan"}
                      </span>
                    )}
                  </div>
                )}

                {item.note && (
                  <blockquote className="ml-9 rounded-lg border border-outline-variant/45 bg-surface-container-low px-3.5 py-2.5 font-body-sm text-body-sm text-on-surface">
                    {item.note}
                  </blockquote>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
