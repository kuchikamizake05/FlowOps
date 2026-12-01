import { redirect } from "next/navigation";

import NotificationInbox from "@/components/notifications/notification-inbox";
import RetryButton from "@/components/queue/retry-button";
import { ErrorState } from "@/components/states";
import { backendAuthFetch, requireSessionUser } from "@/lib/session";
import type { NotificationItem, PaginatedResponse } from "@/lib/types";

export const metadata = { title: "Notifikasi" };

export default async function NotificationsPage() {
  await requireSessionUser();

  const [listRes, unreadRes] = await Promise.all([
    backendAuthFetch<PaginatedResponse<NotificationItem>>(
      "/api/notifications?page=1&pageSize=30",
    ),
    backendAuthFetch<PaginatedResponse<NotificationItem>>(
      "/api/notifications?unreadOnly=true&page=1&pageSize=1",
    ),
  ]);

  if (
    (!listRes.ok && listRes.status === 401) ||
    (!unreadRes.ok && unreadRes.status === 401)
  ) {
    redirect("/api/auth/clear");
  }

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-space-lg">
      <div className="flex flex-col gap-1">
        <h1 className="font-headline-xl-mobile text-headline-xl-mobile text-on-surface sm:font-headline-xl sm:text-headline-xl">
          Notifikasi
        </h1>
        <p className="font-body-md text-body-md text-secondary">
          Seluruh riwayat notifikasi exception dan penugasan untuk akun Anda.
        </p>
      </div>

      {!listRes.ok ? (
        <ErrorState
          title={
            listRes.status === 503
              ? "Penyimpanan database belum siap"
              : "Gagal memuat notifikasi"
          }
          description={listRes.error}
          action={<RetryButton />}
        />
      ) : (
        <NotificationInbox
          mode="full"
          initialItems={listRes.data.items}
          initialTotal={listRes.data.total}
          initialUnreadTotal={
            unreadRes.ok
              ? unreadRes.data.total
              : listRes.data.items.filter((n) => !n.readAt).length
          }
        />
      )}
    </div>
  );
}
