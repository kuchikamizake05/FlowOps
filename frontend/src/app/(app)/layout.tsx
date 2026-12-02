import { redirect } from "next/navigation";

import AppShell from "@/components/app-shell";
import { backendAuthFetch, requireSessionUser } from "@/lib/session";
import type { NotificationItem, PaginatedResponse } from "@/lib/types";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireSessionUser();

  const unreadRes = await backendAuthFetch<PaginatedResponse<NotificationItem>>(
    "/api/notifications?unreadOnly=true&page=1&pageSize=1",
  );
  if (!unreadRes.ok && unreadRes.status === 401) {
    redirect("/api/auth/clear");
  }

  const initialUnreadCount = unreadRes.ok ? unreadRes.data.total : 0;

  return (
    <AppShell user={user} initialUnreadCount={initialUnreadCount}>
      {children}
    </AppShell>
  );
}
