export type UserRole = "owner" | "operator";

export interface SessionUser {
  id: string;
  email: string;
  role: UserRole;
}

export type WorkflowStatus = "open" | "in_progress" | "resolved";
export type ExceptionPriority = "low" | "medium" | "high" | "critical";
export type RuleCode = "EX-01" | "EX-02" | "EX-03" | "EX-04" | "EX-05";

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
