import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { Page, pageArgs } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ListNotificationsQueryDto } from './notifications.dto.js';

export const NOTIFICATION_TYPES = [
  'appointment_confirmed',
  'appointment_cancelled',
  'appointment_rescheduled',
  'appointment_reminder',
  'job_order_ready',
  'recall_due',
  // For staff (in-app only, no email):
  'online_booking',
  'low_stock',
  'recalls_due',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NewNotification {
  type: NotificationType;
  title: string;
  body: string;
  /** Ids the frontend needs to open the right page. */
  data?: Record<string, string | null>;
}

/** A stock row that just dropped to its reorder level or below. */
export interface LowStockHit {
  productId: string;
  branchId: string;
}

export interface NotificationView {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  readAt: Date | null;
  createdAt: Date;
}

const select = {
  id: true,
  type: true,
  title: true,
  body: true,
  data: true,
  readAt: true,
  createdAt: true,
} as const;

/** "Tue, Dec 8, 9:30 AM", always in clinic (Manila) time. */
export const clinicWhen = (date: Date) =>
  new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);

/**
 * In-app notifications, plus an email when the person has an email address.
 * A failed email is logged and never breaks the action that caused it.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  async notify(
    userId: string | null | undefined,
    n: NewNotification,
  ): Promise<void> {
    if (!userId) return; // patient file without a login: nothing to send
    try {
      await this.prisma.notification.create({
        data: {
          userId,
          type: n.type,
          title: n.title,
          body: n.body,
          data: (n.data ?? null) as Prisma.InputJsonValue,
        },
      });
      const user = (await this.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, fullName: true, isActive: true },
      })) as {
        email: string | null;
        fullName: string;
        isActive: boolean;
      } | null;
      if (user?.email && user.isActive) {
        await this.mail.send({
          to: user.email,
          subject: `OCULA: ${n.title}`,
          text: `Hi ${user.fullName},\n\n${n.body}\n\nMRB Optical Clinic`,
        });
      }
    } catch (error) {
      this.logger.error(
        `Could not notify ${userId} (${n.type}): ${String(error)}`,
      );
    }
  }

  /**
   * In-app notice for the staff of a branch and every admin. No email, so the
   * desk isn't flooded. Never breaks the action that caused it.
   */
  async notifyStaff(branchId: string, n: NewNotification): Promise<number> {
    try {
      const people = (await this.prisma.user.findMany({
        where: { isActive: true, role: { in: ['admin', 'staff'] } },
        select: {
          id: true,
          role: true,
          branches: { select: { branchId: true } },
        },
      })) as { id: string; role: string; branches: { branchId: string }[] }[];
      const to = people.filter(
        (p) =>
          p.role === 'admin' || p.branches.some((b) => b.branchId === branchId),
      );
      if (!to.length) return 0;
      await this.prisma.notification.createMany({
        data: to.map((p) => ({
          userId: p.id,
          type: n.type,
          title: n.title,
          body: n.body,
          data: (n.data ?? null) as Prisma.InputJsonValue,
        })),
      });
      return to.length;
    } catch (error) {
      this.logger.error(
        `Could not notify staff of ${branchId} (${n.type}): ${String(error)}`,
      );
      return 0;
    }
  }

  /** Tells the branch when a sale or adjustment just took stock to its reorder level or below. */
  async lowStock(hits: LowStockHit[]): Promise<void> {
    for (const hit of hits) {
      const row = (await this.prisma.inventoryItem.findUnique({
        where: {
          productId_branchId: {
            productId: hit.productId,
            branchId: hit.branchId,
          },
        },
        select: {
          quantity: true,
          product: { select: { name: true, sku: true } },
          branch: { select: { name: true } },
        },
      })) as {
        quantity: number;
        product: { name: string; sku: string };
        branch: { name: string };
      } | null;
      if (!row) continue;
      await this.notifyStaff(hit.branchId, {
        type: 'low_stock',
        title: 'Low stock',
        body: `${row.product.name} (${row.product.sku}) is down to ${row.quantity} at ${row.branch.name}.`,
        data: { productId: hit.productId, branchId: hit.branchId },
      });
    }
  }

  async list(
    query: ListNotificationsQueryDto,
    user: AuthUser,
  ): Promise<Page<NotificationView>> {
    const where = {
      userId: user.id,
      ...(query.unread ? { readAt: null } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        select,
        orderBy: { createdAt: 'desc' },
        ...pageArgs(query),
      }),
      this.prisma.notification.count({ where }),
    ]);
    return {
      items: rows as NotificationView[],
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async unreadCount(user: AuthUser): Promise<{ count: number }> {
    const count = await this.prisma.notification.count({
      where: { userId: user.id, readAt: null },
    });
    return { count };
  }

  async markRead(id: string, user: AuthUser): Promise<NotificationView> {
    await this.prisma.notification.updateMany({
      where: { id, userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    const row = (await this.prisma.notification.findUnique({
      where: { id },
      select: { ...select, userId: true },
    })) as (NotificationView & { userId: string }) | null;
    // Someone else's notification reads as not found.
    if (!row || row.userId !== user.id) {
      throw new NotFoundException({
        error: { code: 'not_found', message: 'Notification not found.' },
      });
    }
    const { userId: _userId, ...view } = row;
    void _userId;
    return view;
  }

  async markAllRead(user: AuthUser): Promise<{ updated: number }> {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: count };
  }
}
