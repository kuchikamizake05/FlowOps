"use client";

import { useState } from "react";
import { FileUp, Webhook } from "lucide-react";

import CsvImportPanel from "./csv-import-panel";
import WebhookSimulatorPanel from "./webhook-simulator-panel";

type TabId = "csv" | "webhook";

export default function IngestionTabs() {
  const [activeTab, setActiveTab] = useState<TabId>("csv");

  return (
    <div className="flex flex-col gap-space-lg">
      <div
        role="tablist"
        aria-label="Mode impor data pesanan"
        className="inline-flex self-start rounded-xl border border-outline-variant/45 bg-surface-container-low p-1"
      >
        <button
          id="tab-csv"
          role="tab"
          type="button"
          aria-selected={activeTab === "csv"}
          aria-controls="panel-csv"
          onClick={() => setActiveTab("csv")}
          className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-4 py-2 font-label-lg text-label-lg transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
            activeTab === "csv"
              ? "bg-surface-container-lowest text-primary ring-1 ring-outline-variant/40"
              : "text-secondary hover:text-on-surface"
          }`}
        >
          <FileUp className="size-4" aria-hidden />
          Impor CSV
        </button>

        <button
          id="tab-webhook"
          role="tab"
          type="button"
          aria-selected={activeTab === "webhook"}
          aria-controls="panel-webhook"
          onClick={() => setActiveTab("webhook")}
          className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-4 py-2 font-label-lg text-label-lg transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
            activeTab === "webhook"
              ? "bg-surface-container-lowest text-primary ring-1 ring-outline-variant/40"
              : "text-secondary hover:text-on-surface"
          }`}
        >
          <Webhook className="size-4" aria-hidden />
          Webhook Simulator
        </button>
      </div>

      <div
        id="panel-csv"
        role="tabpanel"
        aria-labelledby="tab-csv"
        hidden={activeTab !== "csv"}
      >
        {activeTab === "csv" && <CsvImportPanel />}
      </div>

      <div
        id="panel-webhook"
        role="tabpanel"
        aria-labelledby="tab-webhook"
        hidden={activeTab !== "webhook"}
      >
        {activeTab === "webhook" && <WebhookSimulatorPanel />}
      </div>
    </div>
  );
}
