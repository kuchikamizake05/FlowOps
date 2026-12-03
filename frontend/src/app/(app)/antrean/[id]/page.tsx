import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlarmClock,
  ArrowLeft,
  ArrowRight,
  Clock,
  Package,
  UserPlus,
} from "lucide-react";

import ActionHistory from "@/components/detail/action-history";
import OrderTimeline from "@/components/detail/order-timeline";
import TriagePanel from "@/components/detail/triage-panel";
import WorkflowControls from "@/components/detail/workflow-controls";
import RetryButton from "@/components/queue/retry-button";
import { ErrorState, ForbiddenState, NotFoundState } from "@/components/states";
import {
  formatDeadlineDisplay,
  formatWibDateTime,
  orderStatusLabels,
  priorityLabels,
  ruleCodeLabels,
  statusLabels,
} from "@/lib/queue";
import { backendAuthFetch, requireSessionUser } from "@/lib/session";
import type {
  ActionLogItem,
  ExceptionItem,
  ExceptionPriority,
  OrderDetailResponse,
  RuleCode,
  SessionUser,
  WorkflowStatus,
} from "@/lib/types";

export const metadata = { title: "Detail Exception" };

const priorityBadgeStyles: Record<ExceptionPriority, string> = {
  critical: "bg-error-container/70 text-error font-semibold",
  high: "bg-surface-container text-on-surface-variant font-medium",
  medium: "bg-surface-container-low text-secondary font-medium",
  low: "bg-surface-container-low text-secondary font-medium",
};

const statusStyles: Record<WorkflowStatus, { pill: string; dot: string }> = {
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

const deadlineToneStyles = {
  critical: "bg-surface-container-low text-error font-semibold",
  warning: "bg-surface-container-low text-amber-700 font-medium",
  neutral: "bg-surface-container-low text-secondary",
};

function BackToQueueLink() {
  return (
    <Link
      href="/antrean"
      className="inline-flex items-center gap-1.5 rounded-lg bg-surface-container px-4 py-2 font-label-lg text-label-lg text-on-surface transition-colors hover:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <ArrowLeft className="size-4" aria-hidden />
      Kembali ke Antrean
    </Link>
  );
}

export default async function ExceptionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireSessionUser();
  const { id } = await params;

  const isNumericId = /^[1-9]\d{0,18}$/.test(id);
  if (!isNumericId) {
    return (
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-space-lg">
        <NotFoundState action={<BackToQueueLink />} />
      </div>
    );
  }

  const [detailRes, actionsRes, operatorsRes] = await Promise.all([
    backendAuthFetch<{ exception: ExceptionItem }>(`/api/exceptions/${id}`),
    backendAuthFetch<{ items: ActionLogItem[] }>(`/api/exceptions/${id}/actions`),
    user.role === "owner"
      ? backendAuthFetch<{ items: SessionUser[] }>("/api/operators")
      : Promise.resolve(null),
  ]);

  if (
    (!detailRes.ok && detailRes.status === 401) ||
    (!actionsRes.ok && actionsRes.status === 401) ||
    (operatorsRes && !operatorsRes.ok && operatorsRes.status === 401)
  ) {
    redirect("/api/auth/clear");
  }

  if (!detailRes.ok) {
    return (
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-space-lg">
        {detailRes.status === 403 ? (
          <div className="flex flex-col items-center gap-space-md">
            <ForbiddenState />
            <BackToQueueLink />
          </div>
        ) : detailRes.status === 404 || detailRes.status === 400 ? (
          <NotFoundState action={<BackToQueueLink />} />
        ) : (
          <ErrorState
            title={
              detailRes.status === 503
                ? "Penyimpanan database belum siap"
                : "Gagal memuat detail exception"
            }
            description={detailRes.error}
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <RetryButton />
                <BackToQueueLink />
              </div>
            }
          />
        )}
      </div>
    );
  }

  const exception = detailRes.data.exception;
  const orderRes = await backendAuthFetch<OrderDetailResponse>(
    `/api/orders/${encodeURIComponent(exception.orderId)}`,
  );

  if (!orderRes.ok && orderRes.status === 401) {
    redirect("/api/auth/clear");
  }

  const operators: SessionUser[] =
    operatorsRes && operatorsRes.ok ? operatorsRes.data.items : [];

  const assigneeNames: Record<string, string> = {
    [user.id]: user.email,
  };
  for (const op of operators) {
    assigneeNames[op.id] = op.email;
  }

  const actions: ActionLogItem[] = actionsRes.ok ? actionsRes.data.items : [];
  const order = orderRes.ok ? orderRes.data.order : null;
  const orderEvents = orderRes.ok ? orderRes.data.events ?? [] : [];
  const relatedExceptions = (
    orderRes.ok ? orderRes.data.exceptions ?? [] : []
  ).filter((item) => item.id !== exception.id);

  // Operator belum bisa membuka timeline order sampai exception di-claim.
  const orderLockedForOperator =
    !orderRes.ok &&
    orderRes.status === 403 &&
    user.role === "operator" &&
    !exception.assigneeId;

  const orderTimelineError =
    !orderRes.ok && !orderLockedForOperator ? orderRes.error : null;

  const deadline = formatDeadlineDisplay(exception.processingDeadline);
  const stStyle = statusStyles[exception.status];
  const assigneeLabel = exception.assigneeId
    ? assigneeNames[exception.assigneeId] ?? exception.assigneeId
    : null;
  const ruleLabel =
    exception.ruleCode in ruleCodeLabels
      ? ruleCodeLabels[exception.ruleCode as RuleCode]
      : exception.ruleCode;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-space-lg">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/antrean"
          className="inline-flex items-center gap-1.5 font-label-md text-label-md text-secondary transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Kembali ke Antrean Exception
        </Link>
        <span className="font-numeric-table text-label-sm text-secondary">
          Exception #{exception.id}
        </span>
      </div>

      {/* Header Ringkasan Exception */}
      <header className="flex flex-col gap-space-md rounded-xl border border-outline-variant/45 bg-surface-container-lowest p-space-lg">
        <div className="flex flex-col justify-between gap-space-md lg:flex-row lg:items-start">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 font-label-md text-label-md ${priorityBadgeStyles[exception.priority]}`}
              >
                Prioritas {priorityLabels[exception.priority]}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-label-md text-label-md ${stStyle.pill}`}
              >
                <span className={`size-1.5 rounded-full ${stStyle.dot}`} aria-hidden />
                {statusLabels[exception.status]}
              </span>
              <span className="rounded-full bg-surface-container px-2.5 py-0.5 font-numeric-table text-label-sm text-secondary">
                v{exception.version}
              </span>
            </div>

            <h1 className="font-headline-xl-mobile text-headline-xl-mobile text-on-surface sm:font-headline-xl sm:text-headline-xl">
              Pesanan {exception.marketplaceOrderId}
            </h1>

            <div className="flex flex-col gap-1">
              <span className="font-label-lg text-label-lg text-primary">
                {ruleLabel}
              </span>
              <p className="font-body-md text-body-md text-on-surface">
                {exception.reason}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-start gap-2 lg:items-end">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-numeric-table text-label-md ${deadlineToneStyles[deadline.tone]}`}
            >
              {deadline.tone === "critical" ? (
                <AlarmClock className="size-4" aria-hidden />
              ) : (
                <Clock className="size-4" aria-hidden />
              )}
              {deadline.label}
            </span>

            {assigneeLabel ? (
              <span className="font-body-sm text-body-sm text-secondary">
                Penanggung jawab:{" "}
                <span className="font-semibold text-on-surface">
                  {assigneeLabel}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-tertiary-fixed px-2.5 py-1 font-label-sm text-label-sm text-on-tertiary-fixed">
                <UserPlus className="size-3.5" aria-hidden />
                Belum ditugaskan
              </span>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-1 gap-space-sm border-t border-surface-container pt-space-md sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-0.5">
            <dt className="font-label-sm text-label-sm text-secondary">
              ID Order Internal
            </dt>
            <dd className="font-numeric-table text-body-md text-on-surface break-all">
              {exception.orderId}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="font-label-sm text-label-sm text-secondary">
              Status Pesanan
            </dt>
            <dd className="font-body-md text-body-md text-on-surface">
              {order?.status
                ? orderStatusLabels[order.status] ?? order.status
                : orderLockedForOperator
                  ? "Terkunci sebelum claim"
                  : "Tidak tersedia"}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="font-label-sm text-label-sm text-secondary">
              Dibuat Pada
            </dt>
            <dd className="font-numeric-table text-body-md text-on-surface">
              {formatWibDateTime(exception.createdAt)}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="font-label-sm text-label-sm text-secondary">
              Terakhir Diperbarui
            </dt>
            <dd className="font-numeric-table text-body-md text-on-surface">
              {formatWibDateTime(exception.updatedAt)}
            </dd>
          </div>
        </dl>
      </header>

      {/* Konten Utama & Panel Aksi */}
      <div className="grid grid-cols-1 items-start gap-space-lg lg:grid-cols-12">
        <div className="flex flex-col gap-space-lg lg:col-span-8">
          {(exception.ruleCode === "EX-05" || Boolean(exception.triage)) && (
            <TriagePanel
              exception={exception}
              user={user}
              assigneeNames={assigneeNames}
            />
          )}
          <OrderTimeline
            events={orderEvents}
            lockedForOperator={orderLockedForOperator}
            errorMessage={orderTimelineError}
          />
          <ActionHistory actions={actions} assigneeNames={assigneeNames} />
        </div>

        <aside className="flex flex-col gap-space-lg lg:sticky lg:top-6 lg:col-span-4">
          <WorkflowControls
            exception={exception}
            user={user}
            operators={operators}
            assigneeNames={assigneeNames}
          />

          {relatedExceptions.length > 0 && (
            <section
              aria-label="Exception lain pada pesanan ini"
              className="flex flex-col gap-space-sm rounded-xl border border-outline-variant/45 bg-surface-container-lowest p-space-lg"
            >
              <div className="flex items-center gap-2">
                <Package className="size-4 text-primary" aria-hidden />
                <h2 className="font-headline-md text-headline-md text-on-surface">
                  Exception Lain di Pesanan Ini
                </h2>
              </div>
              <ul className="flex flex-col gap-2">
                {relatedExceptions.map((rel) => (
                  <li key={rel.id}>
                    <Link
                      href={`/antrean/${rel.id}`}
                      className="flex items-center justify-between gap-2 rounded-lg bg-surface-container-low px-3 py-2.5 transition-colors hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <div className="flex flex-col">
                        <span className="font-label-md text-label-md text-primary">
                          {rel.ruleCode} ({statusLabels[rel.status]})
                        </span>
                        <span className="line-clamp-1 font-body-sm text-body-sm text-secondary">
                          {rel.reason}
                        </span>
                      </div>
                      <ArrowRight className="size-4 shrink-0 text-secondary" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
