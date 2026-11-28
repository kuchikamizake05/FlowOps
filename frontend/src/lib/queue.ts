import type {
  ExceptionPriority,
  QueueQuery,
  RuleCode,
  WorkflowStatus,
} from "./types";

export const VALID_STATUSES: readonly WorkflowStatus[] = [
  "open",
  "in_progress",
  "resolved",
];

export const VALID_PRIORITIES: readonly ExceptionPriority[] = [
  "critical",
  "high",
  "medium",
  "low",
];

export const VALID_RULE_CODES: readonly RuleCode[] = [
  "EX-01",
  "EX-02",
  "EX-03",
  "EX-04",
  "EX-05",
];

export const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

export const statusLabels: Record<WorkflowStatus, string> = {
  open: "Baru",
  in_progress: "Ditangani",
  resolved: "Selesai",
};

export const priorityLabels: Record<ExceptionPriority, string> = {
  critical: "Kritis",
  high: "Tinggi",
  medium: "Sedang",
  low: "Rendah",
};

export const ruleCodeLabels: Record<RuleCode, string> = {
  "EX-01": "EX-01 Belum Ready-to-Ship",
  "EX-02": "EX-02 Belum Diserahkan",
  "EX-03": "EX-03 Pembatalan Tertunda",
  "EX-04": "EX-04 Label Belum Siap",
  "EX-05": "EX-05 Komplain / Retur",
};

export type RawSearchParams = Record<string, string | string[] | undefined>;

function firstString(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function isOneOf<T extends string>(val: string | undefined, list: readonly T[]): val is T {
  return val !== undefined && (list as readonly string[]).includes(val);
}

/** Parsing searchParams URL ke objek QueueQuery yang tervalidasi. */
export function parseQueueSearchParams(raw: RawSearchParams): QueueQuery {
  const statusRaw = firstString(raw.status);
  const priorityRaw = firstString(raw.priority);
  const ruleCodeRaw = firstString(raw.ruleCode);
  const assigneeRaw = firstString(raw.assigneeId)?.trim();
  const deadlineRaw = firstString(raw.deadlineBefore)?.trim();

  const pageNum = Number.parseInt(firstString(raw.page) ?? "", 10);
  const page = Number.isInteger(pageNum) && pageNum >= 1 && pageNum <= 1_000_000 ? pageNum : 1;

  const pageSizeNum = Number.parseInt(firstString(raw.pageSize) ?? "", 10);
  const pageSize =
    Number.isInteger(pageSizeNum) && pageSizeNum >= 1 && pageSizeNum <= 100
      ? pageSizeNum
      : 20;

  return {
    status: isOneOf(statusRaw, VALID_STATUSES) ? statusRaw : undefined,
    priority: isOneOf(priorityRaw, VALID_PRIORITIES) ? priorityRaw : undefined,
    ruleCode: isOneOf(ruleCodeRaw, VALID_RULE_CODES) ? ruleCodeRaw : undefined,
    assigneeId: assigneeRaw && assigneeRaw.length <= 128 ? assigneeRaw : undefined,
    deadlineBefore: deadlineRaw || undefined,
    page,
    pageSize,
  };
}

/** Menyusun query string bersih untuk backend GET /api/exceptions dan navigasi URL. */
export function buildQueueQueryString(query: Partial<QueueQuery>): string {
  const params = new URLSearchParams();
  if (query.status) params.set("status", query.status);
  if (query.priority) params.set("priority", query.priority);
  if (query.ruleCode) params.set("ruleCode", query.ruleCode);
  if (query.assigneeId) params.set("assigneeId", query.assigneeId);
  if (query.deadlineBefore) params.set("deadlineBefore", query.deadlineBefore);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  if (query.pageSize && query.pageSize !== 20) params.set("pageSize", String(query.pageSize));
  return params.toString();
}

export function buildBackendExceptionsPath(query: QueueQuery): string {
  const params = new URLSearchParams();
  if (query.status) params.set("status", query.status);
  if (query.priority) params.set("priority", query.priority);
  if (query.ruleCode) params.set("ruleCode", query.ruleCode);
  if (query.assigneeId) params.set("assigneeId", query.assigneeId);
  if (query.deadlineBefore) params.set("deadlineBefore", query.deadlineBefore);
  params.set("page", String(query.page));
  params.set("pageSize", String(query.pageSize));
  return `/api/exceptions?${params.toString()}`;
}

export function hasActiveQueueFilters(query: QueueQuery): boolean {
  return Boolean(
    query.status ||
      query.priority ||
      query.ruleCode ||
      query.assigneeId ||
      query.deadlineBefore,
  );
}

/** Mengubah ISO UTC menjadi tampilan waktu lokal WIB yang mudah dipindai. */
export function formatDeadlineDisplay(iso: string | null): {
  label: string;
  tone: "critical" | "warning" | "neutral";
} {
  if (!iso) {
    return { label: "Tanpa tenggat", tone: "neutral" };
  }
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) {
    return { label: iso, tone: "neutral" };
  }

  const diffMin = Math.round((target.getTime() - Date.now()) / 60_000);
  const formatted = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(target);

  if (diffMin <= 0) {
    const lateMin = Math.abs(diffMin);
    const lateText =
      lateMin >= 60 ? `${Math.floor(lateMin / 60)}j ${lateMin % 60}m` : `${lateMin} mnt`;
    return { label: `Lewat ${lateText} (${formatted} WIB)`, tone: "critical" };
  }
  if (diffMin <= 120) {
    const leftText =
      diffMin >= 60 ? `${Math.floor(diffMin / 60)}j ${diffMin % 60}m` : `${diffMin} mnt`;
    return { label: `Sisa ${leftText} (${formatted} WIB)`, tone: "warning" };
  }
  return { label: `${formatted} WIB`, tone: "neutral" };
}

/** Konversi nilai ISO string (offset) ke format input datetime-local (YYYY-MM-DDTHH:mm) di WIB. */
export function isoToWibInputValue(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().slice(0, 16);
}

/** Konversi nilai input datetime-local (dianggap WIB +07:00) ke ISO 8601 dengan offset. */
export function wibInputValueToIso(localValue: string): string | undefined {
  const trimmed = localValue.trim();
  if (!trimmed) return undefined;
  const normalized = trimmed.length === 16 ? `${trimmed}:00+07:00` : `${trimmed}+07:00`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return normalized;
}

/** Format timestamp ISO UTC menjadi tanggal dan jam lokal WIB (Asia/Jakarta). */
export function formatWibDateTime(iso: string | null | undefined): string {
  if (!iso) return "Tidak tersedia";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const formatted = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(date);
  return `${formatted} WIB`;
}

export const actionTypeLabels: Record<string, string> = {
  claim: "Klaim Exception",
  assign: "Penugasan Operator",
  status_change: "Perubahan Status",
};

export const orderStatusLabels: Record<string, string> = {
  paid: "Dibayar",
  processing: "Diproses",
  ready_to_ship: "Siap Kirim",
  shipped: "Dikirim",
  cancel_requested: "Ajukan Batal",
  cancelled: "Dibatalkan",
  complaint: "Komplain",
  returned: "Retur",
};

export const notificationKindLabels: Record<string, string> = {
  new: "Exception Baru Terdeteksi",
  escalation: "Prioritas Exception Meningkat",
  claim: "Exception Diambil (Claim)",
  assign: "Penugasan Operator Baru",
  status_change: "Perubahan Status Exception",
  exception_created: "Exception Baru Terdeteksi",
  exception_escalated: "Prioritas Exception Meningkat",
};

export function describeNotification(
  kind: string,
  exceptionId: string,
  priority: ExceptionPriority,
): string {
  switch (kind) {
    case "new":
    case "exception_created":
      return `Exception #${exceptionId} (${priorityLabels[priority]}) baru masuk ke antrean dan perlu ditinjau.`;
    case "escalation":
    case "exception_escalated":
      return `Exception #${exceptionId} mengalami kenaikan ke prioritas ${priorityLabels[priority]}.`;
    case "assign":
      return `Exception #${exceptionId} ditugaskan untuk segera ditangani.`;
    case "claim":
      return `Exception #${exceptionId} telah di-claim dan sedang ditangani.`;
    case "status_change":
      return `Status penanganan Exception #${exceptionId} telah diperbarui.`;
    default:
      return `Aktivitas baru pada Exception #${exceptionId}.`;
  }
}
