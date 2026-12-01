import Link from "next/link";
import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  TriangleAlert,
  UserRoundX,
  type LucideIcon,
} from "lucide-react";

import type { DashboardMetricItem, DashboardMetricTone } from "@/lib/types";

const toneStyles: Record<
  DashboardMetricTone,
  { icon: LucideIcon; iconBox: string; value: string; tag: string }
> = {
  default: {
    icon: TriangleAlert,
    iconBox:
      "bg-surface-container-low text-primary group-hover:bg-primary group-hover:text-on-primary",
    value: "text-on-surface group-hover:text-primary",
    tag: "",
  },
  critical: {
    icon: CircleAlert,
    iconBox: "bg-error-container text-error",
    value: "text-error",
    tag: "bg-error-container text-on-error-container",
  },
  attention: {
    icon: UserRoundX,
    iconBox: "bg-surface-container-low text-on-surface-variant",
    value: "text-on-surface",
    tag: "bg-surface-container text-secondary",
  },
  done: {
    icon: CircleCheck,
    iconBox: "bg-success-container text-success",
    value: "text-success",
    tag: "bg-success-container text-on-success-container",
  },
};

export default function MetricCard({ metric }: { metric: DashboardMetricItem }) {
  const style = toneStyles[metric.tone];
  const Icon = style.icon;

  return (
    <Link
      href={metric.href}
      className="group flex flex-col justify-between rounded-xl border border-outline-variant/45 bg-surface-container-lowest p-5 transition-colors duration-150 hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-label-md text-label-md text-secondary">
              {metric.label}
            </span>
            {metric.tag && (
              <span
                className={`inline-flex items-center rounded-md px-2 py-0.5 font-label-sm text-label-sm whitespace-nowrap ${style.tag}`}
              >
                {metric.tag}
              </span>
            )}
          </div>
          <span
            className={`mt-2 font-headline-xl text-headline-xl font-numeric-table tracking-tight transition-colors duration-150 ${style.value}`}
          >
            {metric.value}
          </span>
        </div>
        <div
          className={`flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 ${style.iconBox}`}
        >
          <Icon className="size-4.5" aria-hidden />
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-surface-container pt-3 text-secondary">
        <span className="truncate font-body-sm text-body-sm">{metric.footer}</span>
        <div className="flex shrink-0 items-center gap-1.5">
          {metric.footerAside && (
            <span className="font-numeric-table text-label-sm font-medium">
              {metric.footerAside}
            </span>
          )}
          <ArrowRight
            className="size-4 text-outline transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary"
            aria-hidden
          />
        </div>
      </div>
    </Link>
  );
}
