"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  FileUp,
  LayoutDashboard,
  LogOut,
  Menu,
  Store,
  TriangleAlert,
  User,
  UserCheck,
  X,
  type LucideIcon,
} from "lucide-react";

import { logout } from "@/lib/actions/auth";
import NotificationBell from "@/components/notifications/notification-bell";
import type { SessionUser, UserRole } from "@/lib/types";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles?: UserRole[];
}

const navItems: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/antrean", label: "Antrean Exception", icon: TriangleAlert },
  { href: "/notifikasi", label: "Notifikasi", icon: Bell },
  { href: "/impor", label: "Impor & Webhook", icon: FileUp, roles: ["owner"] },
];

const roleLabels: Record<UserRole, string> = { owner: "Owner", operator: "Operator" };

const navItemBase =
  "flex min-h-11 items-center gap-space-sm rounded-lg px-3 py-2 font-label-lg text-label-lg transition-colors duration-150 lg:min-h-10";
const navItemActive = "bg-primary-fixed/70 font-semibold text-primary";
const navItemIdle = "text-secondary hover:bg-surface-container-low hover:text-on-surface";

interface AppShellProps {
  user: SessionUser;
  initialUnreadCount: number;
  children: React.ReactNode;
}

export default function AppShell({
  user,
  initialUnreadCount,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const visibleItems = navItems.filter((item) => !item.roles || item.roles.includes(user.role));

  useEffect(() => {
    if (!drawerOpen) return;
    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [drawerOpen]);

  return (
    <div className="min-h-screen bg-surface">
      <a
        href="#konten"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-60 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:font-label-lg focus:text-on-primary"
      >
        Lewati ke konten
      </a>
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#102238]/40 lg:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden
        />
      )}

      <aside
        aria-label="Menu utama"
        className={`fixed top-0 left-0 z-50 flex h-full w-60 flex-col justify-between border-r border-outline-variant/45 bg-surface-container-lowest transition-transform duration-200 lg:translate-x-0 ${
          drawerOpen ? "translate-x-0 shadow-xl lg:shadow-none" : "-translate-x-full"
        }`}
      >
        <div className="flex flex-col">
          <div className="flex h-16 items-center justify-between border-b border-surface-container px-space-md">
            <Link href="/dashboard" className="flex items-center gap-space-sm">
              <Image src="/images/logo-mark.svg" alt="" width={32} height={32} />
              <div className="flex flex-col">
                <span className="font-headline-sm text-headline-sm leading-tight text-on-surface">
                  FlowOps
                </span>
                <span className="font-label-sm text-label-sm leading-none text-secondary">
                  Operasional Seller
                </span>
              </div>
            </Link>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Tutup menu"
              className="flex size-10 items-center justify-center rounded-lg text-secondary hover:bg-surface-container-low hover:text-on-surface lg:hidden"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>

          <nav aria-label="Navigasi utama" className="flex flex-col gap-1 p-3">
            {visibleItems.map(({ href, label, icon: Icon }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setDrawerOpen(false)}
                  className={`${navItemBase} ${active ? navItemActive : navItemIdle}`}
                >
                  <Icon className="size-4.5 shrink-0" aria-hidden />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-surface-container p-3 pb-14 lg:pb-14">
          <div className="flex items-center gap-2.5 rounded-lg border border-outline-variant/45 bg-surface-container-low px-3 py-2.5">
            <UserCheck className="size-4 shrink-0 text-secondary" aria-hidden />
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-label-md text-label-md text-on-surface">
                {roleLabels[user.role]}
              </span>
              <span className="truncate font-label-sm text-label-sm text-secondary">
                {user.role === "owner" ? "Kelola seluruh toko" : "Kelola tugas Anda"}
              </span>
            </div>
          </div>
        </div>
      </aside>

      <div className="lg:pl-60">
        <header className="fixed top-0 right-0 left-0 z-30 flex h-16 items-center justify-between border-b border-outline-variant/45 bg-surface-container-lowest/95 px-space-md backdrop-blur-sm lg:left-60 lg:px-space-xl">
          <div className="flex items-center gap-space-sm">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Buka menu"
              aria-expanded={drawerOpen}
              className="flex size-10 items-center justify-center rounded-lg text-secondary hover:bg-surface-container-low hover:text-on-surface lg:hidden"
            >
              <Menu className="size-5" aria-hidden />
            </button>
            <span className="hidden items-center gap-1.5 rounded-lg border border-outline-variant/45 bg-surface-container-low px-2.5 py-1 font-label-md text-label-md text-secondary md:inline-flex">
              <Store className="size-3.5 text-secondary" aria-hidden />
              Toko Utama
            </span>
          </div>

          <div className="flex items-center gap-3">
            <NotificationBell initialUnreadCount={initialUnreadCount} />

            <div className="hidden h-6 w-px bg-surface-container-high sm:block" aria-hidden />

            <div className="flex items-center gap-2.5">
              <div className="hidden flex-col text-right sm:flex">
                <span className="max-w-48 truncate font-label-lg text-label-lg leading-tight text-on-surface">
                  {user.email}
                </span>
                <span className="font-label-sm text-label-sm leading-none text-secondary">
                  {roleLabels[user.role]}
                </span>
              </div>
              <div
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"
                title={user.email}
              >
                <User className="size-4" aria-hidden />
              </div>
            </div>

            <form action={logout}>
              <button
                type="submit"
                className="flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-label-md text-label-md text-error transition-colors duration-150 hover:bg-error-container hover:text-on-error-container"
              >
                <LogOut className="size-4" aria-hidden />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </form>
          </div>
        </header>

        <main
          id="konten"
          tabIndex={-1}
          className="px-margin-mobile pt-22 pb-space-xl focus:outline-none sm:px-margin"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
