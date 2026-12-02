import Link from "next/link";
import { redirect } from "next/navigation";
import { Layers } from "lucide-react";

import QueueFilters from "@/components/queue/queue-filters";
import QueueTable from "@/components/queue/queue-table";
import RetryButton from "@/components/queue/retry-button";
import { EmptyState, ErrorState, ForbiddenState } from "@/components/states";
import {
  buildBackendExceptionsPath,
  hasActiveQueueFilters,
  parseQueueSearchParams,
  type RawSearchParams,
} from "@/lib/queue";
import { backendAuthFetch, requireSessionUser } from "@/lib/session";
import type {
  ExceptionItem,
  PaginatedResponse,
  SessionUser,
} from "@/lib/types";

export const metadata = { title: "Antrean Exception" };

export default async function QueuePage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const user = await requireSessionUser();
  const rawParams = await searchParams;
  const query = parseQueueSearchParams(rawParams);

  const exceptionsPromise = backendAuthFetch<PaginatedResponse<ExceptionItem>>(
    buildBackendExceptionsPath(query),
  );
  const operatorsPromise =
    user.role === "owner"
      ? backendAuthFetch<{ items: SessionUser[] }>("/api/operators")
      : Promise.resolve(null);

  const [exceptionsRes, operatorsRes] = await Promise.all([
    exceptionsPromise,
    operatorsPromise,
  ]);

  // Jika token ditolak backend (401), hapus cookie sesi melalui route handler lalu kembali ke /login.
  if (
    (!exceptionsRes.ok && exceptionsRes.status === 401) ||
    (operatorsRes && !operatorsRes.ok && operatorsRes.status === 401)
  ) {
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

  const activeFilters = hasActiveQueueFilters(query);

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-space-lg">
      <div className="flex flex-col justify-between gap-space-md md:flex-row md:items-end">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline-xl-mobile text-headline-xl-mobile text-on-surface sm:font-headline-xl sm:text-headline-xl">
            Antrean Exception
          </h1>
          <p className="font-body-md text-body-md text-secondary">
            Daftar pesanan bermasalah berdasarkan prioritas dan tenggat.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <span className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-outline-variant/45 bg-surface-container-lowest px-3 py-1.5 font-label-md text-label-md text-secondary">
            <Layers className="size-4 text-secondary" aria-hidden />
            {user.role === "owner" ? "Seluruh antrean toko" : "Tugas Anda dan antrean terbuka"}
          </span>
          {user.role === "owner" && (
            <Link
              href="/impor"
              className="inline-flex min-h-10 items-center rounded-lg bg-primary px-3.5 py-1.5 font-label-md text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-container"
            >
              Impor Data
            </Link>
          )}
        </div>
      </div>

      <QueueFilters query={query} user={user} operators={operators} />

      {!exceptionsRes.ok ? (
        exceptionsRes.status === 403 ? (
          <ForbiddenState />
        ) : (
          <ErrorState
            title={
              exceptionsRes.status === 503
                ? "Penyimpanan database belum siap"
                : exceptionsRes.status === 400
                  ? "Filter pencarian tidak valid"
                  : "Gagal memuat antrean"
            }
            description={exceptionsRes.error}
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <RetryButton />
                {activeFilters && (
                  <Link
                    href="/antrean"
                    className="inline-flex items-center rounded-lg bg-surface-container px-4 py-2 font-label-lg text-label-lg text-on-surface transition-colors hover:bg-surface-container-high"
                  >
                    Reset filter
                  </Link>
                )}
              </div>
            }
          />
        )
      ) : exceptionsRes.data.items.length === 0 ? (
        <EmptyState
          title={activeFilters ? "Tidak ada hasil yang cocok" : "Tidak ada exception"}
          description={
            activeFilters
              ? "Coba ubah atau hapus sebagian filter untuk melihat antrean lainnya."
              : "Belum ada pesanan yang berkendala. Pesanan baru yang bermasalah akan muncul di sini."
          }
          action={
            activeFilters ? (
              <Link
                href="/antrean"
                className="inline-flex items-center rounded-lg bg-primary px-4 py-2 font-label-lg text-label-lg text-on-primary shadow-sm transition-colors hover:bg-primary-container"
              >
                Reset filter
              </Link>
            ) : undefined
          }
        />
      ) : (
        <QueueTable
          items={exceptionsRes.data.items}
          total={exceptionsRes.data.total}
          query={query}
          assigneeNames={assigneeNames}
        />
      )}
    </div>
  );
}
