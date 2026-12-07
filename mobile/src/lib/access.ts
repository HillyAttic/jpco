import type Ionicons from '@expo/vector-icons/Ionicons';

import { api } from './api';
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

export interface FormOption {
  label: string;
  value: string;
  /** Extra values copied into the payload via FormField.derive. */
  meta?: Record<string, string>;
}

export interface FormField {
  key: string;
  label: string;
  type?: 'text' | 'textarea' | 'number' | 'date' | 'select' | 'multiselect' | 'boolean';
  placeholder?: string;
  required?: boolean;
  /** Required only when creating (e.g. a password on a credential). */
  requiredOnCreate?: boolean;
  /** Hidden when editing an existing item. */
  createOnly?: boolean;
  options?: FormOption[];
  /** Options fetched on demand by the resource screen. */
  optionsSource?: 'employees' | 'users' | 'clients' | 'categories' | 'teams';
  /** For select fields: payload key -> option.meta key. */
  derive?: Record<string, string>;
  /** Preselect the signed-in user (multiselect values become [uid]). */
  defaultSelf?: boolean;
  defaultValue?: string | number | boolean | string[];
}

export interface ManageConfig {
  /** Restrict create/edit/delete even when the feature itself is visible. */
  mutateRoles?: Role[];
  fields: FormField[];
  create?: string;
  update?: (item: any) => string;
  updateMethod?: 'PUT' | 'PATCH' | 'POST';
  remove?: (item: any) => string;
  /** Map a stored item onto the flat form field keys when editing. */
  toValues?: (item: any) => Record<string, any>;
  toPayload?: (values: Record<string, any>, item: any | null) => Record<string, any>;
  /** Extra write after a successful update (e.g. credential access list). */
  afterSave?: (payload: Record<string, any>, item: any) => Promise<void>;
  details?: (item: any) => FeatureRow;
}

export interface FeatureDef {
  key: FeatureKey;
  title: string;
  /** Singular label for create/edit headings (defaults to title minus trailing "s"). */
  singular?: string;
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
  manage?: ManageConfig;
}

const array = (res: any): any[] => {
  if (Array.isArray(res)) return res;
  return res?.data ?? res?.templates ?? [];
};

const PRIORITIES: FormOption[] = [
  { label: 'Low', value: 'low' },
  { label: 'Medium', value: 'medium' },
  { label: 'High', value: 'high' },
  { label: 'Urgent', value: 'urgent' },
];

const TASK_STATUSES: FormOption[] = [
  { label: 'Pending', value: 'pending' },
  { label: 'In progress', value: 'in-progress' },
  { label: 'Completed', value: 'completed' },
];

const ROSTER_MONTH = () => {
  const now = new Date();
  return { month: now.getMonth() + 1, year: now.getFullYear() };
};

const taskManage: ManageConfig = {
  mutateRoles: ['admin', 'manager'],
  create: '/api/tasks',
  update: (item) => `/api/tasks/${item.id}`,
  remove: (item) => `/api/tasks/${item.id}`,
  fields: [
    { key: 'title', label: 'Title', required: true },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'dueDate', label: 'Due date (YYYY-MM-DD)', type: 'date', required: true },
    { key: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, defaultValue: 'medium' },
    { key: 'status', label: 'Status', type: 'select', options: TASK_STATUSES, defaultValue: 'pending' },
    { key: 'assignedTo', label: 'Assignees', type: 'multiselect', optionsSource: 'employees' },
    { key: 'categoryId', label: 'Category', type: 'select', optionsSource: 'categories' },
  ],
};

const personalTaskManage: ManageConfig = {
  ...taskManage,
  fields: taskManage.fields.map((field) =>
    field.key === 'assignedTo' ? { ...field, defaultSelf: true } : field
  ),
};

const recurringManage: ManageConfig = {
  mutateRoles: ['admin', 'manager'],
  create: '/api/recurring-tasks',
  update: (item) => `/api/recurring-tasks/${item.id}`,
  remove: (item) => `/api/recurring-tasks/${item.id}`,
  fields: [
    { key: 'title', label: 'Title', required: true },
    { key: 'description', label: 'Description', type: 'textarea' },
    {
      key: 'recurrencePattern',
      label: 'Repeats',
      type: 'select',
      required: true,
      defaultValue: 'monthly',
      options: [
        { label: 'Monthly', value: 'monthly' },
        { label: 'Quarterly', value: 'quarterly' },
        { label: 'Half-yearly', value: 'half-yearly' },
        { label: 'Yearly', value: 'yearly' },
      ],
    },
    { key: 'startDate', label: 'Start date (YYYY-MM-DD)', type: 'date', required: true },
    { key: 'dueDate', label: 'Due date (YYYY-MM-DD)', type: 'date' },
    { key: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, defaultValue: 'medium' },
    { key: 'status', label: 'Status', type: 'select', options: TASK_STATUSES, defaultValue: 'pending' },
    {
      key: 'clientFilter',
      label: 'Client filter',
      type: 'select',
      options: [
        { label: 'All', value: 'all' },
        { label: 'ROC', value: 'roc' },
        { label: 'GSTR-1', value: 'gstr1' },
        { label: 'GST-3B', value: 'gst3b' },
        { label: 'IFF', value: 'iff' },
        { label: 'ITR', value: 'itr' },
        { label: 'Tax audit', value: 'taxAudit' },
        { label: 'Accounting', value: 'accounting' },
        { label: 'Client visit', value: 'clientVisit' },
        { label: 'Bank', value: 'bank' },
        { label: 'TCS', value: 'tcs' },
        { label: 'TDS', value: 'tds' },
        { label: 'Statutory audit', value: 'statutoryAudit' },
      ],
    },
  ],
};

const invoiceManage: ManageConfig = {
  create: '/api/admin/pending-invoices',
  update: (item) => `/api/admin/pending-invoices/${item.id}`,
  remove: (item) => `/api/admin/pending-invoices/${item.id}`,
  fields: [
    { key: 'clientName', label: 'Client name', required: true },
    { key: 'services', label: 'Services' },
    { key: 'amount', label: 'Amount (₹)', type: 'number' },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'remark', label: 'Remark', type: 'textarea' },
  ],
};

const relievingManage: ManageConfig = {
  create: '/api/relieving-letters',
  update: (item) => `/api/relieving-letters/${item.id}`,
  remove: (item) => `/api/relieving-letters/${item.id}`,
  fields: [
    {
      key: 'employeeId',
      label: 'Employee',
      type: 'select',
      required: true,
      optionsSource: 'employees',
      derive: {
        employeeName: 'name',
        employeeDesignation: 'designation',
        employeeDepartment: 'department',
      },
    },
    { key: 'employeeName', label: 'Employee name', required: true },
    { key: 'employeeDesignation', label: 'Designation', required: true },
    { key: 'employeeDepartment', label: 'Department', required: true },
    { key: 'dateOfJoining', label: 'Date of joining (YYYY-MM-DD)', type: 'date', required: true },
    { key: 'dateOfLeaving', label: 'Date of leaving (YYYY-MM-DD)', type: 'date', required: true },
    { key: 'issueDate', label: 'Issue date (YYYY-MM-DD)', type: 'date', required: true },
    { key: 'companyName', label: 'Company name', required: true },
    { key: 'signatoryName', label: 'Signatory name', required: true },
    { key: 'signatoryDesignation', label: 'Signatory designation', required: true },
    { key: 'accessGranted', label: 'Grant employee access', type: 'boolean', defaultValue: true },
  ],
};

const rosterManage: ManageConfig = {
  mutateRoles: ['admin', 'manager'],
  create: '/api/roster',
  update: () => '/api/roster',
  updateMethod: 'PUT',
  remove: (item) => `/api/roster?id=${item.id}`,
  fields: [
    {
      key: 'userId',
      label: 'Employee',
      type: 'select',
      required: true,
      optionsSource: 'employees',
      derive: { userName: 'name' },
    },
    { key: 'activityName', label: 'Activity', required: true },
    { key: 'startDate', label: 'Start date (YYYY-MM-DD)', type: 'date', required: true },
    { key: 'endDate', label: 'End date (YYYY-MM-DD)', type: 'date', required: true },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ],
  toPayload: (values, item) => {
    const { month, year } = ROSTER_MONTH();
    const start = new Date(values.startDate);
    return {
      ...(item ? { id: item.id } : {}),
      taskType: 'multi',
      userId: values.userId,
      userName: values.userName,
      activityName: values.activityName,
      startDate: start.toISOString(),
      endDate: new Date(values.endDate).toISOString(),
      month,
      year,
      ...(values.notes ? { notes: values.notes } : {}),
    };
  },
};

const hierarchyManage: ManageConfig = {
  create: '/api/manager-hierarchy',
  update: () => '/api/manager-hierarchy',
  updateMethod: 'POST',
  remove: (item) => `/api/manager-hierarchy/${item.managerId}`,
  fields: [
    {
      key: 'managerId',
      label: 'Manager',
      type: 'select',
      required: true,
      optionsSource: 'users',
      derive: { managerName: 'name', managerEmail: 'email' },
    },
    { key: 'employeeIds', label: 'Assigned employees', type: 'multiselect', optionsSource: 'employees' },
  ],
};

const clientAccessManage: ManageConfig = {
  create: '/api/client-access',
  update: () => '/api/client-access',
  updateMethod: 'POST',
  fields: [
    {
      key: 'userId',
      label: 'User',
      type: 'select',
      required: true,
      optionsSource: 'users',
      derive: { userName: 'name', userEmail: 'email' },
    },
    { key: 'allClients', label: 'Access to all clients', type: 'boolean' },
    { key: 'allowedClientIds', label: 'Allowed clients', type: 'multiselect', optionsSource: 'clients' },
  ],
};

const misConfigManage: ManageConfig = {
  update: () => '/api/mis-config',
  updateMethod: 'PUT',
  fields: [
    { key: 'formAssignedUsers', label: 'Form users', type: 'multiselect', optionsSource: 'users' },
    { key: 'sheetAssignedUsers', label: 'Sheet users', type: 'multiselect', optionsSource: 'users' },
    { key: 'formRequiredForClockout', label: 'Form required before clock-out', type: 'boolean' },
  ],
};

const CLIENT_COMPLIANCE: [string, string][] = [
  ['roc', 'ROC'],
  ['gstr1', 'GSTR-1'],
  ['gst3b', 'GST-3B'],
  ['iff', 'IFF'],
  ['itr', 'ITR'],
  ['itrAudit', 'ITR Audit'],
  ['taxAudit', 'Tax Audit'],
  ['accounting', 'Accounting'],
  ['clientVisit', 'Client Visit'],
  ['bank', 'Bank'],
  ['tcs', 'TCS'],
  ['tds', 'TDS'],
  ['statutoryAudit', 'Statutory Audit'],
];

const clientManage: ManageConfig = {
  create: '/api/clients',
  update: (item) => `/api/clients/${item.id}`,
  remove: (item) => `/api/clients/${item.id}`,
  fields: [
    { key: 'clientName', label: 'Client name', required: true },
    { key: 'businessName', label: 'Business name' },
    { key: 'contactEmail', label: 'Contact email' },
    { key: 'contactPhone', label: 'Contact phone' },
    { key: 'addressLine1', label: 'Address line 1' },
    { key: 'city', label: 'City' },
    { key: 'state', label: 'State' },
    { key: 'zipCode', label: 'PIN code' },
    { key: 'status', label: 'Status', type: 'select', options: [
      { label: 'Active', value: 'active' },
      { label: 'Inactive', value: 'inactive' },
    ], defaultValue: 'active' },
    ...CLIENT_COMPLIANCE.map(([key, label]) => ({
      key: `comp_${key}`,
      label,
      type: 'boolean' as const,
    })),
  ],
  toValues: (client) => ({
    clientName: client.clientName,
    businessName: client.businessName,
    contactEmail: client.contact?.email,
    contactPhone: client.contact?.phone,
    addressLine1: client.address?.line1,
    city: client.address?.city,
    state: client.address?.state,
    zipCode: client.address?.zipCode,
    status: client.status,
    ...Object.fromEntries(CLIENT_COMPLIANCE.map(([key]) => [`comp_${key}`, !!client.compliance?.[key]])),
  }),
  toPayload: (values, item) => {
    const compact = (record: Record<string, string | undefined>) =>
      Object.fromEntries(
        Object.entries(record).filter(([, value]) => value !== undefined && value !== '')
      );
    const contact = compact({ email: values.contactEmail, phone: values.contactPhone });
    const address = compact({
      line1: values.addressLine1,
      city: values.city,
      state: values.state,
      zipCode: values.zipCode,
    });
    return {
      clientName: values.clientName,
      ...(values.businessName ? { businessName: values.businessName } : {}),
      ...(Object.keys(contact).length ? { contact } : {}),
      ...(Object.keys(address).length ? { address } : {}),
      status: values.status,
      compliance: Object.fromEntries(
        CLIENT_COMPLIANCE.map(([key]) => [key, Boolean(values[`comp_${key}`])])
      ),
    };
  },
};

const employeeManage: ManageConfig = {
  create: '/api/employees',
  update: (item) => `/api/employees/${item.id}`,
  remove: (item) => `/api/employees/${item.id}`,
  fields: [
    { key: 'employeeId', label: 'Employee ID', required: true },
    { key: 'name', label: 'Name', required: true },
    { key: 'email', label: 'Email', required: true },
    { key: 'phone', label: 'Phone (10 digits)', required: true },
    { key: 'role', label: 'Role', type: 'select', required: true, defaultValue: 'Employee', options: [
      { label: 'Employee', value: 'Employee' },
      { label: 'Manager', value: 'Manager' },
      { label: 'Admin', value: 'Admin' },
    ] },
    { key: 'department', label: 'Department' },
    { key: 'designation', label: 'Designation' },
    { key: 'status', label: 'Status', type: 'select', defaultValue: 'active', options: [
      { label: 'Active', value: 'active' },
      { label: 'On leave', value: 'on-leave' },
      { label: 'Resigned', value: 'resigned' },
    ] },
    { key: 'password', label: 'Temporary password', createOnly: true },
  ],
};

const categoryManage: ManageConfig = {
  mutateRoles: ['admin', 'manager'],
  create: '/api/categories',
  update: (item) => `/api/categories/${item.id}`,
  remove: (item) => `/api/categories/${item.id}`,
  fields: [
    { key: 'name', label: 'Name', required: true },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'color', label: 'Color (hex)', defaultValue: '#5750F1', required: true },
    { key: 'isActive', label: 'Active', type: 'boolean', defaultValue: true },
  ],
};

const teamManage: ManageConfig = {
  create: '/api/teams',
  update: (item) => `/api/teams/${item.id}`,
  remove: (item) => `/api/teams/${item.id}`,
  fields: [
    { key: 'name', label: 'Team name', required: true },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'leaderId', label: 'Team leader', type: 'select', optionsSource: 'employees' },
    { key: 'memberIds', label: 'Members', type: 'multiselect', optionsSource: 'employees' },
    { key: 'status', label: 'Status', type: 'select', defaultValue: 'active', options: [
      { label: 'Active', value: 'active' },
      { label: 'Inactive', value: 'inactive' },
      { label: 'Archived', value: 'archived' },
    ] },
  ],
};

const credentialManage: ManageConfig = {
  create: '/api/password-manager/credentials',
  update: (item) => `/api/password-manager/credentials/${item.id}`,
  remove: (item) => `/api/password-manager/credentials/${item.id}`,
  afterSave: async (payload, item) => {
    if (Array.isArray(payload.allowedUserIds)) {
      await api.put(`/api/password-manager/credentials/${item.id}/access`, {
        allowedUserIds: payload.allowedUserIds,
      });
    }
  },
  fields: [
    { key: 'category', label: 'Category', type: 'select', required: true, createOnly: true, defaultValue: 'gst', options: [
      { label: 'GST', value: 'gst' },
      { label: 'Income Tax', value: 'income-tax' },
      { label: 'MCA', value: 'mca' },
    ] },
    { key: 'clientName', label: 'Client name', required: true },
    { key: 'username', label: 'Username', required: true },
    { key: 'plainPassword', label: 'Password', requiredOnCreate: true },
    { key: 'gstNumber', label: 'GST number' },
    { key: 'panNumber', label: 'PAN number' },
    { key: 'membershipDin', label: 'Membership / DIN' },
    { key: 'serialNumber', label: 'Serial number' },
    { key: 'dateOfBirth', label: 'Date of birth (YYYY-MM-DD)', type: 'date' },
    { key: 'allowedUserIds', label: 'Users with access', type: 'multiselect', optionsSource: 'users' },
  ],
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
    manage: personalTaskManage,
  },
  compliance: {
    key: 'compliance',
    title: 'Compliance',
    section: 'main',
    href: '/compliance',
    icon: 'calendar-outline',
    endpoint: () => '/api/recurring-tasks',
    row: (task) => ({
      title: task.name ?? task.title ?? 'Recurring task',
      subtitle:
        [task.recurrencePattern ?? task.frequency, task.clientFilter].filter(Boolean).join(' · ') ||
        undefined,
    }),
    manage: recurringManage,
  },
  categories: {
    key: 'categories',
    title: 'Categories',
    singular: 'Category',
    section: 'main',
    href: '/feature/categories',
    icon: 'albums-outline',
    endpoint: () => '/api/categories',
    row: (item) => ({
      title: item.name ?? 'Category',
      subtitle: item.description ?? undefined,
    }),
    manage: categoryManage,
  },
  kanban: {
    key: 'kanban',
    title: 'Kanban',
    section: 'main',
    href: '/kanban',
    icon: 'grid-outline',
  },
  clients: {
    key: 'clients',
    title: 'Clients',
    section: 'main',
    href: '/feature/clients',
    icon: 'business-outline',
    endpoint: () => '/api/clients',
    unwrap: array,
    row: (client) => ({
      title: client.clientName ?? client.businessName ?? 'Client',
      subtitle: client.businessName && client.businessName !== client.clientName ? client.businessName : undefined,
      meta: [client.contact?.email, client.contact?.phone].filter(Boolean).join(' · ') || undefined,
      badge: client.status,
    }),
    manage: clientManage,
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
    manage: taskManage,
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
      subtitle:
        [task.recurrencePattern ?? task.frequency, task.clientFilter].filter(Boolean).join(' · ') ||
        undefined,
    }),
    manage: recurringManage,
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
    manage: teamManage,
  },
  employees: {
    key: 'employees',
    title: 'Employees',
    section: 'management',
    href: '/feature/employees',
    icon: 'people-circle-outline',
    roles: ['admin', 'manager'],
    endpoint: () => '/api/employees',
    unwrap: array,
    row: (employee) => ({
      title: employee.name || employee.email || 'Employee',
      subtitle: [employee.employeeId, employee.designation, employee.department]
        .filter(Boolean)
        .join(' · ') || undefined,
      meta: employee.email || undefined,
      badge: employee.status,
    }),
    manage: employeeManage,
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
    href: '/roster',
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
      subtitle: [entry.clientName, entry.userName, entry.userId].filter(Boolean).join(' · ') || undefined,
      meta: [entry.startDate, entry.endDate].filter(Boolean).join(' → ') || undefined,
    }),
    manage: rosterManage,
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
    href: '/mis-tracker',
    icon: 'document-text-outline',
    dynamic: true,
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
    href: '/attendance-sheet',
    icon: 'calendar-clear-outline',
    roles: ['admin', 'manager'],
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
    manage: hierarchyManage,
  },
  passwordManager: {
    key: 'passwordManager',
    title: 'Password Manager',
    section: 'admin',
    href: '/feature/passwordManager',
    icon: 'lock-closed-outline',
    roles: ['admin'],
    endpoint: () => '/api/password-manager/credentials',
    unwrap: array,
    row: (credential) => ({
      title: credential.clientName ?? 'Credential',
      subtitle: [credential.category, credential.username].filter(Boolean).join(' · ') || undefined,
      meta: credential.gstNumber ?? credential.panNumber ?? credential.membershipDin ?? undefined,
    }),
    manage: credentialManage,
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
    manage: clientAccessManage,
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
      badge: invoice.status,
    }),
    manage: invoiceManage,
  },
  formBuilder: {
    key: 'formBuilder',
    title: 'Form Builder',
    section: 'admin',
    href: '/form-builder',
    icon: 'create-outline',
    roles: ['admin', 'manager'],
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
    manage: misConfigManage,
  },
  payrollPanel: {
    key: 'payrollPanel',
    title: 'Payroll Panel',
    section: 'admin',
    href: '/payroll',
    icon: 'wallet-outline',
    roles: ['admin', 'manager'],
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
      badge: letter.accessGranted ? 'access' : undefined,
    }),
    manage: relievingManage,
  },
};

export const SECTION_LABELS: Record<FeatureSection, string> = {
  main: 'Main menu',
  management: 'Management',
  admin: 'Admin',
};
