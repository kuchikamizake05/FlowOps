export type UserRole = "owner" | "operator";

export interface SessionUser {
  id: string;
  email: string;
  role: UserRole;
}

export type WorkflowStatus = "open" | "in_progress" | "resolved";
export type ExceptionPriority = "low" | "medium" | "high" | "critical";
export type RuleCode = "EX-01" | "EX-02" | "EX-03" | "EX-04" | "EX-05";

export type TriageCategory =
  | "damaged_item"
  | "wrong_item"
  | "missing_item"
  | "not_as_described"
  | "delivery_problem"
  | "other";

export type TriageUrgency = "low" | "medium" | "high";
export type TriageFailureCode = "timeout" | "unavailable" | "invalid_output";

export interface TriageAnalysis {
  status: "pending" | "succeeded" | "failed";
  errorCode: TriageFailureCode | null;
  provider: string;
  model: string;
}

export interface TriageDto {
  source: "ai" | "manual" | null;
  category: TriageCategory | string | null;
  summary: string | null;
  urgency: TriageUrgency | string | null;
  suggestedAction: string | null;
  confidence: number | null;
  needsReview: boolean;
  correctedBy: string | null;
  updatedAt: string;
  analysis: TriageAnalysis | null;
}

export interface ExceptionItem {
  id: string;
  orderId: string;
  marketplaceOrderId: string;
  ruleCode: RuleCode | string;
  priority: ExceptionPriority;
  status: WorkflowStatus;
  reason: string;
  assigneeId: string | null;
  version: number;
  processingDeadline: string | null;
  createdAt: string;
  updatedAt: string;
  triage?: TriageDto | null;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ValidationFieldError {
  field: string;
  message: string;
}

export interface QueueQuery {
  status?: WorkflowStatus;
  priority?: ExceptionPriority;
  ruleCode?: RuleCode;
  assigneeId?: string;
  deadlineBefore?: string;
  page: number;
  pageSize: number;
}

export interface OrderSummary {
  id: string;
  marketplaceOrderId?: string;
  assigneeId: string | null;
  status?: string;
  processingDeadline?: string | null;
  lastEventAt?: string | null;
}

export interface OrderEventItem {
  id: string;
  orderId: string;
  source: string;
  sourceEventId: string;
  eventType: string;
  occurredAt: string;
  payload: unknown;
}

export interface ActionLogItem {
  id: string;
  exceptionId: string;
  orderId: string;
  actorId: string;
  action: string;
  note: string | null;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  createdAt: string;
}

export interface OrderDetailResponse {
  order: OrderSummary;
  events?: OrderEventItem[];
  exceptions?: ExceptionItem[];
  actions?: ActionLogItem[];
}

export type IngestionEventType =
  | "order_created"
  | "order_updated"
  | "complaint_received"
  | "return_requested";

export type IngestionOrderStatus =
  | "new"
  | "processing"
  | "ready_to_ship"
  | "shipped"
  | "completed"
  | "cancelled"
  | "cancellation_pending"
  | "return_pending";

export interface NormalizedIngestionEvent {
  source: "csv" | "webhook";
  sourceEventId: string;
  marketplaceOrderId: string;
  eventType: IngestionEventType;
  status: IngestionOrderStatus;
  occurredAt: string;
  processingDeadline: string | null;
  handoffDeadline?: string;
  requiresShippingLabel?: boolean;
  shippingLabelReady?: boolean;
  complaintText?: string;
}

export interface CsvRowError {
  line: number;
  fields: ValidationFieldError[];
}

export interface CsvPreviewResponse {
  persisted: false;
  total: number;
  valid: number;
  invalid: number;
  events: NormalizedIngestionEvent[];
  errors: CsvRowError[];
}

export interface CsvPersistResponse {
  persisted: true;
  total: number;
  valid: number;
  invalid: number;
  errors: CsvRowError[];
  accepted: number;
  duplicates: number;
  stale: number;
}

export interface WebhookPreviewResponse {
  persisted: false;
  event: NormalizedIngestionEvent;
}

export interface WebhookPersistResponse {
  persisted: true;
  total: number;
  valid: number;
  invalid: number;
  errors: CsvRowError[];
  accepted: number;
  duplicates: number;
  stale: number;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  exceptionId: string;
  kind: string;
  priority: ExceptionPriority;
  readAt: string | null;
  createdAt: string;
}

export type DashboardMetricTone = "default" | "critical" | "attention" | "done";

export interface DashboardMetricItem {
  id: string;
  label: string;
  value: number;
  footer: string;
  footerAside?: string;
  tag?: string;
  tone: DashboardMetricTone;
  href: string;
}
