export interface NotificationTarget {
  type?: string;
  actionUrl?: string;
  data?: { url?: string; taskId?: string; type?: string; [key: string]: unknown };
}

/**
 * Map a notification to an in-app route. Null = stay put.
 * `manager` decides where a pending leave/WFH request opens: Approvals or Leave.
 */
export function notificationHref(
  item: NotificationTarget,
  { manager = false }: { manager?: boolean } = {}
): string | null {
  const taskId = item.data?.taskId;
  if (taskId) return `/task/${taskId}`;

  // Leave/WFH notifications link to /attendance on the web; route by type instead.
  const type = item.type ?? item.data?.type;
  if (type === 'wfh_request') return manager ? '/approvals?tab=wfh' : '/leave';
  if (type === 'leave_request') return manager ? '/approvals?tab=leave' : '/leave';
  if (type === 'leave_approved' || type === 'leave_rejected') return '/leave';

  return mapUrl(item.actionUrl || item.data?.url);
}

function mapUrl(url?: string): string | null {
  if (!url) return null;
  if (url.startsWith('/task/')) return url;
  if (url.startsWith('/tasks/recurring')) return '/feature/recurring';
  if (url.startsWith('/tasks')) return '/tasks';
  if (url.startsWith('/approvals')) return url;
  if (url.startsWith('/leave')) return '/leave';
  if (url.startsWith('/salary-slip') || url.startsWith('/payroll')) return '/payroll';
  if (url.startsWith('/relieving-letter') || url.startsWith('/documents')) return '/documents';
  if (url.startsWith('/attendance')) return '/attendance';
  if (url.startsWith('/roster')) return '/roster';
  if (url.startsWith('/kanban')) return '/kanban';
  if (url.startsWith('/reports')) return '/reports';
  if (url.startsWith('/vault')) return '/vault';
  return null;
}
