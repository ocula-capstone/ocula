import { api } from '@/api/client';
import type { Notice } from '@/types/clinic';

// The signed-in person's own notifications (`/me/notifications`, any role).

interface ApiNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

// shortcut: only the newest 50; add "Show older" if people keep more than that.
export const listNotifications = () =>
  api<{ items: ApiNotification[] }>('/me/notifications?pageSize=50').then((res) =>
    res.items.map((n): Notice => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      read: n.readAt !== null,
      at: n.createdAt,
    })),
  );

// How many are still unread, for the number on the bell.
export const countUnread = () =>
  api<{ count: number }>('/me/notifications/unread-count').then((res) => res.count);

export const markRead = (id: string) => api(`/me/notifications/${id}/read`, { method: 'POST' });

export const markAllRead = () => api('/me/notifications/read-all', { method: 'POST' });
