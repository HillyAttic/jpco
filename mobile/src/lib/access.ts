import type Ionicons from '@expo/vector-icons/Ionicons';

import type { Role } from './types';

export type FeatureKey =
  | 'tasks'
  | 'personalTasks'
  | 'compliance'
  | 'categories'
  | 'kanban'
  | 'clients'
  | 'nonRecurring'
  | 'recurring'
  | 'teams'
  | 'employees'
  | 'vault'
  | 'attendance'
  | 'salarySlip'
  | 'relievingLetter'
  | 'attendanceTray'
  | 'applyLeave'
  | 'viewRoster'
  | 'updateRoster'
  | 'reports'
  | 'misTracker'
  | 'leaveApprovals'
  | 'wfhApprovals'
  | 'attendanceSheet'
  | 'clientVisits'
  | 'managerHierarchy'
  | 'passwordManager'
  | 'clientAccess'
  | 'pendingInvoices'
  | 'formBuilder'
  | 'misAccessibility'
  | 'payrollPanel'
  | 'adminRelievingLetters';

export type FeatureSection = 'main' | 'management' | 'admin';

export interface FeatureRow {
  title: string;
  subtitle?: string;
  meta?: string;
  badge?: string;
}

export interface FeatureDef {
  key: FeatureKey;
  title: string;
  section: FeatureSection;
  href: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** Roles allowed to see this feature. Omitted = every authenticated role. */
  roles?: Role[];
  /** Mirrors web `dynamicVisibility`: rendered only when the data check passes. */
  dynamic?: boolean;
  /** Hide the quick-action tile on Home (still routable). */
  home?: boolean;
  /** Generic data-driven screen config. */
  endpoint?: () => string;
  unwrap?: (res: any) => any[];
  map?: (res: any) => any[];
  filter?: (item: any, uid: string) => boolean;
  row?: (item: any) => FeatureRow;
}

const array = (res: any): any[] => {
  if (Array.isArray(res)) return res;
  return res?.data ?? res?.templates ?? [];
};

export const FEATURES: Record<FeatureKey, FeatureDef> = {
  tasks: {
    key: 'tasks',
    title: 'Tasks',
    section: 'main',
    href: '/tasks',
    icon: 'checkbox-outline',
  },
  personalTasks: {
    key: 'personalTasks',
    title: 'Personal Tasks',
    section: 'main',
    href: '/feature/personalTasks',
    icon: 'person-outline',
    endpoint: () => '/api/tasks?limit=200',
    filter: (task, uid) =>
      Array.isArray(task.assignedTo) ? task.assignedTo.includes(uid) : false,
    row: (task) => ({
      title: task.title ?? 'Task',
      subtitle: task.dueDate ? `Due ${String(task.dueDate).slice(0, 10)}` : undefined,
      badge: task.status,
    }),
  },
  compliance: {
    key: 'compliance',
    title: 'Compliance',
    section: 'main',
    href: '/feature/compliance',
    icon: 'calendar-outline',
    endpoint: () => '/api/recurring-tasks',
    row: (task) => ({
      title: task.name ?? task.title ?? 'Recurring task',
      subtitle: [task.frequency, task.clientFilter].filter(Boolean).join(' · ') || undefined,
    }),
  },
  categories: {
    key: 'categories',
    title: 'Categories',
    section: 'main',
    href: '/feature/categories',
    icon: 'albums-outline',
    endpoint: () => '/api/categories',
    row: (item) => ({
      title: item.name ?? 'Category',
      subtitle: item.description ?? undefined,
    }),
  },
  kanban: {
    key: 'kanban',
    title: 'Kanban',
    section: 'main',
    href: '/feature/kanban',
    icon: 'grid-outline',
    endpoint: () => '/api/tasks?limit=200',
    row: (task) => ({
      title: task.title ?? 'Task',
      subtitle: Array.isArray(task.assignedTo) && task.assignedTo.length
        ? `${task.assignedTo.length} assignee(s)`
        : undefined,
      badge: task.status,
    }),
  },
  clients: {
    key: 'clients',
    title: 'Clients',
    section: 'main',
    href: '/clients',
    icon: 'business-outline',
  },
  nonRecurring: {
    key: 'nonRecurring',
    title: 'Non-Recurring',
    section: 'main',
    href: '/feature/nonRecurring',
    icon: 'list-outline',
    endpoint: () => '/api/tasks?limit=200',
    row: (task) => ({
      title: task.title ?? 'Task',
      subtitle: task.dueDate ? `Due ${String(task.dueDate).slice(0, 10)}` : undefined,
      badge: task.status,
    }),
  },
  recurring: {
    key: 'recurring',
    title: 'Recurring',
    section: 'main',
    href: '/feature/recurring',
    icon: 'repeat-outline',
    endpoint: () => '/api/recurring-tasks',
    row: (task) => ({
      title: task.name ?? task.title ?? 'Recurring task',
      subtitle: [task.frequency, task.clientFilter].filter(Boolean).join(' · ') || undefined,
    }),
  },
  teams: {
    key: 'teams',
    title: 'Teams',
    section: 'management',
    href: '/feature/teams',
    icon: 'people-outline',
    roles: ['admin', 'manager'],
    endpoint: () => '/api/teams',
    unwrap: array,
    row: (team) => ({
      title: team.name ?? 'Team',
      subtitle: [team.department, team.leaderName].filter(Boolean).join(' · ') || undefined,
      meta: Array.isArray(team.memberIds) ? `${team.memberIds.length} members` : undefined,
    }),
  },
  employees: {
    key: 'employees',
    title: 'Employees',
    section: 'management',
    href: '/team',
    icon: 'people-circle-outline',
    roles: ['admin', 'manager'],
  },
  vault: {
    key: 'vault',
    title: 'Access Vault',
    section: 'management',
    href: '/vault',
    icon: 'key-outline',
  },
  attendance: {
    key: 'attendance',
    title: 'Attendance',
    section: 'management',
    href: '/attendance',
    icon: 'clipboard-outline',
  },
  salarySlip: {
    key: 'salarySlip',
    title: 'Salary Slip',
    section: 'management',
    href: '/documents',
    icon: 'document-text-outline',
    dynamic: true,
    home: false,
  },
  relievingLetter: {
    key: 'relievingLetter',
    title: 'Relieving Letter',
    section: 'management',
    href: '/documents',
    icon: 'document-outline',
    dynamic: true,
    home: false,
  },
  attendanceTray: {
    key: 'attendanceTray',
    title: 'Attendance Tray',
    section: 'management',
    href: '/attendance-tray',
    icon: 'time-outline',
    roles: ['admin', 'manager'],
  },
  applyLeave: {
    key: 'applyLeave',
    title: 'Apply Leave',
    section: 'management',
    href: '/leave',
    icon: 'mail-outline',
  },
  viewRoster: {
    key: 'viewRoster',
    title: 'View Roster',
    section: 'management',
    href: '/feature/viewRoster',
    icon: 'calendar-number-outline',
    roles: ['admin', 'manager'],
    endpoint: () => {
      const now = new Date();
      return `/api/roster?month=${now.getMonth() + 1}&year=${now.getFullYear()}`;
    },
    row: (entry) => ({
      title: entry.activityName ?? entry.taskDetail ?? 'Roster entry',
      subtitle: [entry.clientName, entry.userId].filter(Boolean).join(' · ') || undefined,
      meta: [entry.startDate, entry.endDate].filter(Boolean).join(' → ') || undefined,
    }),
  },
  updateRoster: {
    key: 'updateRoster',
    title: 'Update Roster',
    section: 'management',
    href: '/feature/updateRoster',
    icon: 'calendar-outline',
    endpoint: () => {
      const now = new Date();
      return `/api/roster?month=${now.getMonth() + 1}&year=${now.getFullYear()}`;
    },
    row: (entry) => ({
      title: entry.activityName ?? entry.taskDetail ?? 'Roster entry',
      subtitle: [entry.clientName, entry.userId].filter(Boolean).join(' · ') || undefined,
      meta: [entry.startDate, entry.endDate].filter(Boolean).join(' → ') || undefined,
    }),
  },
  reports: {
    key: 'reports',
    title: 'Reports',
    section: 'management',
    href: '/reports',
    icon: 'stats-chart-outline',
    roles: ['admin', 'manager'],
  },
  misTracker: {
    key: 'misTracker',
    title: 'MIS Tracker',
    section: 'management',
    href: '/feature/misTracker',
    icon: 'document-text-outline',
    dynamic: true,
    endpoint: () => '/api/forms/templates',
    unwrap: (res) => res?.templates ?? array(res),
    row: (template) => ({
      title: template.name ?? template.title ?? 'Form',
      subtitle: template.category ?? undefined,
      badge: template.status,
    }),
  },
  leaveApprovals: {
    key: 'leaveApprovals',
    title: 'Leave Approvals',
    section: 'admin',
    href: '/approvals',
    icon: 'checkmark-circle-outline',
    roles: ['admin', 'manager'],
  },
  wfhApprovals: {
    key: 'wfhApprovals',
    title: 'WFH Approvals',
    section: 'admin',
    href: '/approvals?tab=wfh',
    icon: 'home-outline',
    roles: ['admin', 'manager'],
  },
  attendanceSheet: {
    key: 'attendanceSheet',
    title: 'Attendance Sheet',
    section: 'admin',
    href: '/feature/attendanceSheet',
    icon: 'calendar-clear-outline',
    roles: ['admin', 'manager'],
    endpoint: () => {
      const now = new Date();
      const start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
      return `/api/attendance/records?startDate=${start}`;
    },
    row: (record) => ({
      title: record.employeeName ?? record.employeeId ?? 'Employee',
      subtitle: record.clockIn ? String(record.clockIn).replace('T', ' ').slice(0, 16) : undefined,
      meta: record.clockOut ? String(record.clockOut).replace('T', ' ').slice(0, 16) : 'Open',
      badge: record.status,
    }),
  },
  clientVisits: {
    key: 'clientVisits',
    title: 'Client Visits',
    section: 'admin',
    href: '/feature/clientVisits',
    icon: 'map-outline',
    roles: ['admin'],
    endpoint: () => '/api/client-visits',
    row: (visit) => ({
      title: visit.clientName ?? 'Client',
      subtitle: [visit.employeeName, visit.taskTitle].filter(Boolean).join(' · ') || undefined,
      meta: visit.visitDate ? String(visit.visitDate).slice(0, 10) : undefined,
    }),
  },
  managerHierarchy: {
    key: 'managerHierarchy',
    title: 'Manager Hierarchy',
    section: 'admin',
    href: '/feature/managerHierarchy',
    icon: 'git-network-outline',
    roles: ['admin'],
    endpoint: () => '/api/manager-hierarchy',
    row: (hierarchy) => ({
      title: hierarchy.managerName ?? hierarchy.managerId ?? 'Manager',
      subtitle: hierarchy.managerEmail ?? undefined,
      meta: Array.isArray(hierarchy.employeeIds)
        ? `${hierarchy.employeeIds.length} member(s)`
        : undefined,
    }),
  },
  passwordManager: {
    key: 'passwordManager',
    title: 'Password Manager',
    section: 'admin',
    href: '/password-manager',
    icon: 'lock-closed-outline',
    roles: ['admin'],
  },
  clientAccess: {
    key: 'clientAccess',
    title: 'Client Access',
    section: 'admin',
    href: '/feature/clientAccess',
    icon: 'link-outline',
    roles: ['admin'],
    endpoint: () => '/api/client-access',
    unwrap: array,
    row: (access) => ({
      title: access.userName ?? access.userEmail ?? 'User',
      subtitle: access.userEmail ?? undefined,
      meta: access.allClients
        ? 'All clients'
        : Array.isArray(access.allowedClientIds)
          ? `${access.allowedClientIds.length} client(s)`
          : undefined,
    }),
  },
  pendingInvoices: {
    key: 'pendingInvoices',
    title: 'Pending Invoices',
    section: 'admin',
    href: '/feature/pendingInvoices',
    icon: 'receipt-outline',
    roles: ['admin'],
    endpoint: () => '/api/admin/pending-invoices?status=pending',
    row: (invoice) => ({
      title: invoice.clientName ?? 'Invoice',
      subtitle: invoice.services ?? invoice.description ?? undefined,
      meta: invoice.amount != null ? `₹${Number(invoice.amount).toLocaleString('en-IN')}` : undefined,
    }),
  },
  formBuilder: {
    key: 'formBuilder',
    title: 'Form Builder',
    section: 'admin',
    href: '/feature/formBuilder',
    icon: 'create-outline',
    roles: ['admin', 'manager'],
    endpoint: () => '/api/forms/templates',
    unwrap: (res) => res?.templates ?? array(res),
    row: (template) => ({
      title: template.name ?? template.title ?? 'Form',
      subtitle: template.category ?? undefined,
      badge: template.status,
    }),
  },
  misAccessibility: {
    key: 'misAccessibility',
    title: 'MIS Accessibility',
    section: 'admin',
    href: '/feature/misAccessibility',
    icon: 'settings-outline',
    roles: ['admin'],
    endpoint: () => '/api/mis-config',
    map: (res) => (res?.data ? [res.data] : []),
    row: (config) => ({
      title: 'MIS access configuration',
      subtitle: `${(config.formAssignedUsers ?? []).length} form user(s)`,
      meta: `${(config.sheetAssignedUsers ?? []).length} sheet user(s)`,
    }),
  },
  payrollPanel: {
    key: 'payrollPanel',
    title: 'Payroll Panel',
    section: 'admin',
    href: '/feature/payrollPanel',
    icon: 'wallet-outline',
    roles: ['admin', 'manager'],
    endpoint: () => '/api/payroll/slips?includeAll=true',
    row: (slip) => ({
      title: slip.name ?? slip.employeeId ?? 'Salary slip',
      subtitle: slip.month && slip.year ? `${slip.month}/${slip.year}` : undefined,
      meta: slip.slipNumber ?? undefined,
    }),
  },
  adminRelievingLetters: {
    key: 'adminRelievingLetters',
    title: 'Relieving Letters',
    section: 'admin',
    href: '/feature/adminRelievingLetters',
    icon: 'document-outline',
    roles: ['admin', 'manager'],
    endpoint: () => '/api/relieving-letters?includeAll=true',
    row: (letter) => ({
      title: letter.letterNumber ?? 'Relieving letter',
      subtitle: letter.employeeName ?? letter.employeeId ?? undefined,
      meta: letter.issueDate ? String(letter.issueDate).slice(0, 10) : undefined,
    }),
  },
};

export const SECTION_LABELS: Record<FeatureSection, string> = {
  main: 'Main menu',
  management: 'Management',
  admin: 'Admin',
};
