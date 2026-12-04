export interface NotificationTarget {
  actionUrl?: string;
  data?: { url?: string; taskId?: string; [key: string]: unknown };
}

/** Map a notification's web URL (or push data) to an in-app route. Null = stay put. */
export function notificationHref(item: NotificationTarget): string | null {
  const taskId = item.data?.taskId;
  if (taskId) return `/task/${taskId}`;
  return mapUrl(item.actionUrl || item.data?.url);
}

function mapUrl(url?: string): string | null {
  if (!url) return null;
  if (url.startsWith('/task/')) return url;
  if (url.startsWith('/leave')) return '/leave';
  if (url.startsWith('/salary-slip') || url.startsWith('/payroll')) return '/payroll';
  if (url.startsWith('/relieving-letter') || url.startsWith('/documents')) return '/documents';
  if (url.startsWith('/attendance')) return '/attendance';
  if (url.startsWith('/kanban')) return '/kanban';
  if (url.startsWith('/reports')) return '/reports';
  if (url.startsWith('/vault')) return '/vault';
  return null;
}
