export type RecurrencePattern = 'monthly' | 'quarterly' | 'half-yearly' | 'yearly' | string;

export interface WorkflowStep {
  id: string;
  name: string;
  shortName?: string;
}

export interface ReportTypeConfig {
  id: string;
  name?: string;
  badgeLabel?: string;
  description?: string;
  enabled: boolean;
  steps?: WorkflowStep[];
}

export interface RecurringLike {
  id?: string;
  title?: string;
  recurrencePattern?: string;
  contactIds?: string[];
  teamMemberMappings?: { clientIds: string[] }[];
  clientFilter?: string;
  clientProgress?: Record<string, { completedStepIds?: string[] }>;
  reportTypes?: ReportTypeConfig[];
  tarEnabled?: boolean;
  statEnabled?: boolean;
  tarSteps?: WorkflowStep[];
  statSteps?: WorkflowStep[];
}

const TAR_STEPS: WorkflowStep[] = [
  { id: 'tar-step-1', name: 'Statutory Reconciliation', shortName: 'Stat Recon' },
  { id: 'tar-step-2', name: 'Financial Review', shortName: 'Fin Review' },
  { id: 'tar-step-3', name: 'Profit Evaluation', shortName: 'Profit Eval' },
  { id: 'tar-step-4', name: 'Supervisor Sign-off', shortName: 'Sign-off' },
  { id: 'tar-step-5', name: 'Financials Ready', shortName: 'Fins Ready' },
  { id: 'tar-step-6', name: 'TAR Ready', shortName: 'TAR Ready' },
  { id: 'tar-step-7', name: 'TAR Filed', shortName: 'TAR Filed' },
];

const STAT_STEPS: WorkflowStep[] = [
  { id: 'stat-step-1', name: 'Statutory Reconciliation', shortName: 'Stat Recon' },
  { id: 'stat-step-2', name: 'Financial Review', shortName: 'Fin Review' },
  { id: 'stat-step-3', name: 'Profit Evaluation', shortName: 'Profit Eval' },
  { id: 'stat-step-4', name: 'Supervisor Sign-off', shortName: 'Sign-off' },
  { id: 'stat-step-5', name: 'Financials Ready', shortName: 'Fins Ready' },
  { id: 'stat-step-6', name: 'Audit Report Ready', shortName: 'Audit Rep' },
  { id: 'stat-step-7', name: 'AOC-4 Ready', shortName: 'AOC-4 Rdy' },
  { id: 'stat-step-8', name: 'AOC-4 Filed', shortName: 'AOC-4 Filed' },
  { id: 'stat-step-9', name: 'MGT-7 Ready', shortName: 'MGT-7 Rdy' },
  { id: 'stat-step-10', name: 'MGT-7 Filed', shortName: 'MGT-7 Filed' },
];

/** Enabled report types for a task, with steps (legacy fallback included). */
export function reportTypes(task: RecurringLike): ReportTypeConfig[] {
  if (task.reportTypes && task.reportTypes.length > 0) {
    return task.reportTypes.filter((type) => type.enabled);
  }
  const types: ReportTypeConfig[] = [];
  if (task.tarEnabled) {
    types.push({
      id: 'tar',
      description: 'Tax Audit Report',
      enabled: true,
      steps: task.tarSteps && task.tarSteps.length > 0 ? task.tarSteps : TAR_STEPS,
    });
  }
  if (task.statEnabled) {
    types.push({
      id: 'stat',
      description: 'Statutory Audit',
      enabled: true,
      steps: task.statSteps && task.statSteps.length > 0 ? task.statSteps : STAT_STEPS,
    });
  }
  return types;
}

/** Steps done for one client under one report type (per-client progress only). */
export function clientStepIds(task: RecurringLike, clientId: string, typeId: string) {
  const reportType = reportTypes(task).find(
    (type) => type.id.toLowerCase() === typeId.toLowerCase()
  );
  const steps = reportType?.steps ?? [];
  if (task.clientProgress?.[clientId]) {
    return task.clientProgress[clientId].completedStepIds ?? [];
  }
  if (task.clientProgress && Object.keys(task.clientProgress).length > 0) return [];
  // Genuine legacy task: shared task-level step flags.
  const legacy =
    typeId.toLowerCase() === 'tar'
      ? task.tarSteps
      : taskIdIsStat(typeId)
        ? task.statSteps
        : undefined;
  return (legacy ?? []).filter((step: any) => step.completed).map((step) => step.id);
}

const taskIdIsStat = (typeId: string) => typeId.toLowerCase() === 'stat';

/** Overall completion % across enabled report types for the task's clients. */
export function completionRate(task: RecurringLike, clientIds: string[]): number {
  const types = reportTypes(task);
  if (types.length === 0 || clientIds.length === 0) return 0;
  let sum = 0;
  for (const type of types) {
    const steps = type.steps ?? [];
    if (steps.length === 0) continue;
    const done = clientIds.filter((clientId) => {
      const completed = clientStepIds(task, clientId, type.id);
      return steps.every((step) => completed.includes(step.id));
    }).length;
    sum += (done / clientIds.length) * 100;
  }
  return Math.round(sum / types.length);
}

export function taskClientIds(task: RecurringLike): string[] {
  const ids = new Set<string>();
  (task.contactIds ?? []).forEach((id) => ids.add(id));
  (task.teamMemberMappings ?? []).forEach((mapping) =>
    (mapping.clientIds ?? []).forEach((id) => ids.add(id))
  );
  return [...ids];
}

function stepDate(date: Date, pattern: RecurrencePattern): Date {
  const next = new Date(date);
  const day = next.getDate();
  switch (pattern) {
    case 'monthly':
      next.setMonth(next.getMonth() + 1);
      break;
    case 'quarterly':
      next.setMonth(next.getMonth() + 3);
      break;
    case 'half-yearly':
      next.setMonth(next.getMonth() + 6);
      break;
    case 'yearly':
      next.setFullYear(next.getFullYear() + 1);
      break;
    default:
      break;
  }
  if (next.getDate() !== day) next.setDate(0);
  return next;
}

/** Occurrence dates between start and end (inclusive), capped defensively. */
export function occurrencesBetween(
  start: Date,
  end: Date,
  pattern: RecurrencePattern
): Date[] {
  const dates: Date[] = [];
  let current = new Date(start);
  for (let i = 0; i < 400 && current <= end; i++) {
    if (current >= start) dates.push(new Date(current));
    const next = stepDate(current, pattern);
    if (next.getTime() <= current.getTime()) break;
    current = next;
  }
  return dates;
}
