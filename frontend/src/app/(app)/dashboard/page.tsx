import { redirect } from "next/navigation";
import { Info } from "lucide-react";

import DashboardRefresh from "@/components/dashboard/dashboard-refresh";
import MetricCard from "@/components/dashboard/metric-card";
import UrgentOrders from "@/components/dashboard/urgent-orders";
import NotificationInbox from "@/components/notifications/notification-inbox";
import RetryButton from "@/components/queue/retry-button";
import { ErrorState } from "@/components/states";
import { formatWibDateTime } from "@/lib/queue";
import { backendAuthFetch, requireSessionUser } from "@/lib/session";
import type {
  DashboardMetricItem,
  ExceptionItem,
  ExceptionPriority,
  NotificationItem,
  PaginatedResponse,
  SessionUser,
} from "@/lib/types";

export const metadata = { title: "Dashboard" };

const priorityRank: Record<ExceptionPriority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

function sortUrgent(items: ExceptionItem[]): ExceptionItem[] {
  return [...items].sort((a, b) => {
    const pDiff = priorityRank[a.priority] - priorityRank[b.priority];
    if (pDiff !== 0) return pDiff;
    const aTime = a.processingDeadline
      ? Date.parse(a.processingDeadline)
      : Number.POSITIVE_INFINITY;
    const bTime = b.processingDeadline
      ? Date.parse(b.processingDeadline)
      : Number.POSITIVE_INFINITY;
    if (aTime !== bTime) return aTime - bTime;
    return Date.parse(a.createdAt) - Date.parse(b.createdAt);
  });
}

export default async function DashboardPage() {
  const user = await requireSessionUser();

  const [
    openRes,
    inProgressRes,
    resolvedRes,
    critOpenRes,
    critInProgressRes,
    unassignedOpenRes,
    unassignedInProgressRes,
    operatorsRes,
    notifListRes,
    notifUnreadRes,
  ] = await Promise.all([
    backendAuthFetch<PaginatedResponse<ExceptionItem>>(
      "/api/exceptions?status=open&page=1&pageSize=5",
    ),
    backendAuthFetch<PaginatedResponse<ExceptionItem>>(
      "/api/exceptions?status=in_progress&page=1&pageSize=5",
    ),
    backendAuthFetch<PaginatedResponse<ExceptionItem>>(
      "/api/exceptions?status=resolved&page=1&pageSize=1",
    ),
    backendAuthFetch<PaginatedResponse<ExceptionItem>>(
      "/api/exceptions?priority=critical&status=open&page=1&pageSize=1",
    ),
    backendAuthFetch<PaginatedResponse<ExceptionItem>>(
      "/api/exceptions?priority=critical&status=in_progress&page=1&pageSize=1",
    ),
    backendAuthFetch<PaginatedResponse<ExceptionItem>>(
      "/api/exceptions?assigneeId=unassigned&status=open&page=1&pageSize=1",
    ),
    backendAuthFetch<PaginatedResponse<ExceptionItem>>(
      "/api/exceptions?assigneeId=unassigned&status=in_progress&page=1&pageSize=1",
    ),
    user.role === "owner"
      ? backendAuthFetch<{ items: SessionUser[] }>("/api/operators")
      : Promise.resolve(null),
    backendAuthFetch<PaginatedResponse<NotificationItem>>(
      "/api/notifications?page=1&pageSize=15",
    ),
    backendAuthFetch<PaginatedResponse<NotificationItem>>(
      "/api/notifications?unreadOnly=true&page=1&pageSize=1",
    ),
  ]);

  const anyUnauthorized = [
    openRes,
    inProgressRes,
    resolvedRes,
    critOpenRes,
    critInProgressRes,
    unassignedOpenRes,
    unassignedInProgressRes,
    operatorsRes,
    notifListRes,
    notifUnreadRes,
  ].some((res) => res !== null && !res.ok && res.status === 401);

  if (anyUnauthorized) {
    redirect("/api/auth/clear");
  }

  const primaryFailed = !openRes.ok
    ? openRes
    : !inProgressRes.ok
      ? inProgressRes
      : !resolvedRes.ok
        ? resolvedRes
        : null;

  const refreshedAtLabel = formatWibDateTime(new Date().toISOString());

  if (primaryFailed) {
    return (
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-space-lg">
        <div className="flex flex-col justify-between gap-space-md rounded-xl bg-surface-container-lowest p-space-lg shadow-sm md:flex-row md:items-center">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline-xl-mobile text-headline-xl-mobile text-on-surface sm:font-headline-xl sm:text-headline-xl">
              Dashboard
            </h1>
            <p className="font-body-md text-body-md text-secondary">
              Ringkasan pesanan yang perlu perhatian dan progres penanganan tim.
            </p>
          </div>
          <DashboardRefresh refreshedAtLabel={refreshedAtLabel} />
        </div>

        <ErrorState
          title={
            primaryFailed.status === 503
              ? "Penyimpanan database belum siap"
              : "Gagal memuat ringkasan dashboard"
          }
          description={primaryFailed.error}
          action={<RetryButton />}
        />
      </div>
    );
  }

  const openTotal = openRes.ok ? openRes.data.total : 0;
  const inProgressTotal = inProgressRes.ok ? inProgressRes.data.total : 0;
  const activeTotal = openTotal + inProgressTotal;
  const resolvedTotal = resolvedRes.ok ? resolvedRes.data.total : 0;
  const criticalActiveTotal =
    (critOpenRes.ok ? critOpenRes.data.total : 0) +
    (critInProgressRes.ok ? critInProgressRes.data.total : 0);
  const unassignedActiveTotal =
    (unassignedOpenRes.ok ? unassignedOpenRes.data.total : 0) +
    (unassignedInProgressRes.ok ? unassignedInProgressRes.data.total : 0);

  const urgentItems = sortUrgent([
    ...(openRes.ok ? openRes.data.items : []),
    ...(inProgressRes.ok ? inProgressRes.data.items : []),
  ]).slice(0, 5);

  const operators: SessionUser[] =
    operatorsRes && operatorsRes.ok ? operatorsRes.data.items : [];
  const assigneeNames: Record<string, string> = {
    [user.id]: user.email,
  };
  for (const op of operators) {
    assigneeNames[op.id] = op.email;
  }

  const metrics: DashboardMetricItem[] = [
    {
      id: "active",
      label: "Exception Aktif",
      value: activeTotal,
      footer: `${openTotal} baru, ${inProgressTotal} ditangani`,
      tone: "default",
      href: "/antrean",
    },
    {
      id: "critical",
      label: "Prioritas Kritis",
      value: criticalActiveTotal,
      footer: "Exception aktif berprioritas kritis",
      tag: criticalActiveTotal > 0 ? "Urgent" : undefined,
      tone: "critical",
      href: "/antrean?priority=critical",
    },
    {
      id: "unassigned",
      label: "Belum Ditugaskan",
      value: unassignedActiveTotal,
      footer: "Menunggu claim atau penugasan",
      tag: unassignedActiveTotal > 0 ? "Perlu Aksi" : undefined,
      tone: "attention",
      href: "/antrean?assigneeId=unassigned",
    },
    {
      id: "resolved",
      label: "Selesai Ditangani",
      value: resolvedTotal,
      footer: "Total exception berstatus selesai",
      tag: "Final",
      tone: "done",
      href: "/antrean?status=resolved",
    },
  ];

  const initialNotifications = notifListRes.ok ? notifListRes.data.items : [];
  const initialNotifTotal = notifListRes.ok ? notifListRes.data.total : 0;
  const initialUnreadTotal = notifUnreadRes.ok
    ? notifUnreadRes.data.total
    : initialNotifications.filter((n) => !n.readAt).length;
  const initialNotifError = !notifListRes.ok ? notifListRes.error : null;

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-space-lg">
      <div className="flex flex-col justify-between gap-space-md rounded-xl bg-surface-container-lowest p-space-lg shadow-sm md:flex-row md:items-center">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span
              className="size-2.5 rounded-full bg-primary"
              aria-hidden
            />
            <h1 className="font-headline-xl-mobile text-headline-xl-mobile text-on-surface sm:font-headline-xl sm:text-headline-xl">
              Dashboard
            </h1>
          </div>
          <p className="font-body-md text-body-md text-secondary">
            {user.role === "owner"
              ? "Ringkasan seluruh exception toko dan progres penanganan tim secara langsung dari database."
              : "Ringkasan exception yang ditugaskan kepada Anda dan yang belum diambil."}
          </p>
        </div>

        <DashboardRefresh refreshedAtLabel={refreshedAtLabel} />
      </div>

      <div className="flex flex-col justify-between gap-1 rounded-lg bg-secondary-container/40 px-space-md py-2.5 text-on-secondary-container sm:flex-row sm:items-center">
        <p className="flex items-center gap-2 font-label-md text-label-md">
          <Info className="size-4.5 shrink-0 text-primary" aria-hidden />
          <span>
            Hierarki Metrik: <strong>Prioritas Kritis</strong> dan{" "}
            <strong>Belum Ditugaskan</strong> dihitung dari exception aktif
            (status Baru dan Ditangani) sesuai cakupan peran Anda.
          </span>
        </p>
        <span className="font-label-sm text-label-sm text-secondary">
          Pembaruan berkala (tanpa push)
        </span>
      </div>

      <div className="grid grid-cols-1 gap-space-md sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <MetricCard key={metric.id} metric={metric} />
        ))}
      </div>

      <UrgentOrders
        items={urgentItems}
        totalActive={activeTotal}
        assigneeNames={assigneeNames}
      />

      <NotificationInbox
        initialItems={initialNotifications}
        initialTotal={initialNotifTotal}
        initialUnreadTotal={initialUnreadTotal}
        initialError={initialNotifError}
      />
    </div>
  );
}
