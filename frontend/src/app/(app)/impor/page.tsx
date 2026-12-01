import Link from "next/link";
import { ArrowLeft, Database } from "lucide-react";

import IngestionTabs from "@/components/ingestion/ingestion-tabs";
import { ForbiddenState } from "@/components/states";
import { requireSessionUser } from "@/lib/session";

export const metadata = { title: "Impor CSV & Webhook Simulator" };

export default async function ImportPage() {
  const user = await requireSessionUser();

  if (user.role !== "owner") {
    return (
      <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center gap-space-md">
        <ForbiddenState />
        <Link
          href="/antrean"
          className="inline-flex items-center gap-1.5 rounded-lg bg-surface-container px-4 py-2 font-label-lg text-label-lg text-on-surface transition-colors hover:bg-surface-container-high"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Kembali ke Antrean Exception
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-space-lg">
      <div className="flex flex-col justify-between gap-space-sm md:flex-row md:items-end">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline-xl-mobile text-headline-xl-mobile text-on-surface sm:font-headline-xl sm:text-headline-xl">
            Impor CSV &amp; Webhook Simulator
          </h1>
          <p className="font-body-md text-body-md text-secondary">
            Impor CSV atau kirim webhook simulasi.
          </p>
        </div>

        <span className="inline-flex min-h-10 items-center gap-2 self-start rounded-lg border border-outline-variant/45 bg-surface-container-lowest px-3 py-1.5 font-label-md text-label-md text-secondary md:self-auto">
          <Database className="size-4 text-secondary" aria-hidden />
          Akses Owner
        </span>
      </div>

      <IngestionTabs />
    </div>
  );
}
