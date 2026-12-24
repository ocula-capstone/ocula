import { api } from '@/api/client';
import type { Role } from '@/types/auth';

// The audit log (GET /audit-logs, admin only): who changed what, newest first, as the server sends
// it. `user` is null for the nightly jobs.
export interface AuditEntry {
  id: string;
  // "user.reset_password", "auth.login", "order.confirm", …
  action: string;
  entity: string;
  entityId: string | null;
  // What the action recorded; an edit sends { field: { from, to } }.
  data?: unknown;
  createdAt: string;
  user: { id: string; fullName: string; email: string; role: Role } | null;
}

export interface AuditQuery {
  // An action or its start ("user." for every account change).
  action?: string;
  userId?: string;
  // Manila days, both inclusive.
  from?: string;
  to?: string;
  page: number;
}

export const AUDIT_PAGE_SIZE = 50;

export const listAuditLog = (q: AuditQuery) =>
  api<{ items: AuditEntry[]; total: number }>(
    `/audit-logs?${new URLSearchParams({
      page: String(q.page),
      pageSize: String(AUDIT_PAGE_SIZE),
      ...(q.action && { action: q.action }),
      ...(q.userId && { userId: q.userId }),
      ...(q.from && { from: `${q.from}T00:00:00+08:00` }),
      ...(q.to && { to: `${q.to}T23:59:59.999+08:00` }),
    })}`,
  );
