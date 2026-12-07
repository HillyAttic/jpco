import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertsButton } from '@/components/alerts-button';
import {
  Badge,
  Button,
  Card,
  Empty,
  Loader,
  Row,
  Screen,
  ScreenHeader,
  T,
} from '@/components/ui';
import { useAccess } from '@/hooks/use-access';
import { api } from '@/lib/api';
import { shareCsv } from '@/lib/export';
import {
  clientStepIds,
  completionRate,
  reportTypes,
  taskClientIds,
  type ReportTypeConfig,
} from '@/lib/recurring';
import { colors, fonts, shadow } from '@/lib/theme';

interface Client {
  id: string;
  clientName?: string;
  businessName?: string;
}

interface RecurringTask {
  id: string;
  title?: string;
  status?: string;
  priority?: string;
  dueDate?: string;
  startDate?: string;
  recurrencePattern?: string;
  contactIds?: string[];
  teamMemberMappings?: { clientIds: string[] }[];
  clientProgress?: Record<string, { completedStepIds?: string[] }>;
  reportTypes?: ReportTypeConfig[];
  tarEnabled?: boolean;
  statEnabled?: boolean;
  tarSteps?: any[];
  statSteps?: any[];
  completionHistory?: { date: string }[];
  isPaused?: boolean;
}

const MONTH_NAMES = [
  'All', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar',
];

const clientName = (client?: Client) =>
  client?.clientName || client?.businessName || 'Client';

function currentFY() {
  const now = new Date();
  const start = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}

function fiscalYears() {
  const list: string[] = [];
  for (let start = 2025; start <= 2035; start++) {
    list.push(`${start}-${String(start + 1).slice(-2)}`);
  }
  return list;
}

function priorityTone(priority?: string) {
  if (priority === 'urgent') return 'danger' as const;
  if (priority === 'high') return 'warning' as const;
  return 'brand' as const;
}

export default function Reports() {
  const insets = useSafeAreaInsets();
  const { isManager } = useAccess();
  const [tasks, setTasks] = useState<RecurringTask[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fy, setFy] = useState(currentFY());
  const [month, setMonth] = useState('All');
  const [selected, setSelected] = useState<RecurringTask | null>(null);
  const [activeType, setActiveType] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!isManager) {
      setLoading(false);
      return;
    }
    try {
      setError(null);
      const [tasksRes, clientsRes] = await Promise.all([
        api.get<RecurringTask[]>('/api/recurring-tasks').catch(() => []),
        api.get<{ data?: Client[] }>('/api/clients').catch(() => ({ data: [] })),
      ]);
      setTasks(Array.isArray(tasksRes) ? tasksRes : []);
      setClients(Array.isArray(clientsRes?.data) ? clientsRes.data : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load reports');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isManager]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const clientById = useMemo(() => {
    const map = new Map<string, Client>();
    clients.forEach((client) => map.set(client.id, client));
    return map;
  }, [clients]);

  const displayClientIds = (task: RecurringTask) => taskClientIds(task);

  const rateFor = (task: RecurringTask) => {
    const ids = displayClientIds(task);
    if (reportTypes(task).length > 0) return completionRate(task, ids);
    // No workflow: fall back to completed cycles as a rough percentage.
    const completed = task.completionHistory?.length ?? 0;
    if (ids.length === 0 && completed === 0) return 0;
    return Math.min(100, completed * 10);
  };

  const selectedTypes = selected ? reportTypes(selected) : [];
  const activeReportType =
    selectedTypes.find((type) => type.id === activeType) ?? selectedTypes[0];

  const openTask = (task: RecurringTask) => {
    setSelected(task);
    setActiveType(reportTypes(task)[0]?.id ?? '');
  };

  const toggleStep = async (task: RecurringTask, clientId: string, stepId: string) => {
    if (!activeReportType) return;
    const done = clientStepIds(task, clientId, activeReportType.id).includes(stepId);
    setSaving(true);
    try {
      const res = await api.put<{ clientProgress?: Record<string, { completedStepIds?: string[] }> }>(
        `/api/workflow/${task.id}`,
        { clientId, stepId, completed: !done }
      );
      const clientProgress = res?.clientProgress ?? {
        ...(task.clientProgress ?? {}),
        [clientId]: {
          completedStepIds: done
            ? (task.clientProgress?.[clientId]?.completedStepIds ?? []).filter((id) => id !== stepId)
            : [...(task.clientProgress?.[clientId]?.completedStepIds ?? []), stepId],
        },
      };
      setTasks((prev) =>
        prev.map((entry) => (entry.id === task.id ? { ...entry, clientProgress } : entry))
      );
      setSelected((prev) => (prev ? { ...prev, clientProgress } : prev));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update workflow step');
    } finally {
      setSaving(false);
    }
  };

  const exportReport = async () => {
    try {
      await shareCsv(`compliance-report-${new Date().toISOString().slice(0, 10)}.csv`, [
        ['Recurring task', 'Schedule', 'Clients', 'Completion %'],
        ...tasks.map((task) => [
          task.title ?? 'Recurring task',
          task.recurrencePattern ?? '',
          displayClientIds(task).length,
          rateFor(task),
        ]),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export report');
    }
  };

  if (!isManager) {
    return (
      <Screen header={<ScreenHeader title="Reports" right={<AlertsButton />} />}>
        <Empty message="Only managers and admins can access reports." />
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <ScreenHeader
          title="Reports"
          subtitle="Task completion across all clients"
          right={<AlertsButton />}
        />
      }
      refresh={{
        refreshing,
        onRefresh: () => {
          setRefreshing(true);
          void load();
        },
      }}>
      <Button title="Export summary (CSV)" variant="secondary" onPress={() => void exportReport()} />

      {error ? <T style={{ color: colors.danger, fontSize: 13 }}>{error}</T> : null}

      <View style={{ gap: 6 }}>
        <T variant="label">Financial year</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Row style={{ gap: 6 }}>
            {fiscalYears().map((option) => {
              const active = option === fy;
              return (
                <Pressable
                  key={option}
                  onPress={() => {
                    setFy(option);
                    setMonth('All');
                  }}
                  style={[styles.chip, active && styles.chipActive]}>
                  <T
                    style={{
                      fontSize: 12,
                      fontFamily: fonts.medium,
                      color: active ? colors.brand : colors.muted,
                    }}>
                    FY {option}
                  </T>
                </Pressable>
              );
            })}
          </Row>
        </ScrollView>
      </View>

      <View style={{ gap: 6 }}>
        <T variant="label">Month</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Row style={{ gap: 6 }}>
            {MONTH_NAMES.map((option) => {
              const active = option === month;
              return (
                <Pressable
                  key={option}
                  onPress={() => setMonth(option)}
                  style={[styles.chip, active && styles.chipActive]}>
                  <T
                    style={{
                      fontSize: 12,
                      fontFamily: fonts.medium,
                      color: active ? colors.brand : colors.muted,
                    }}>
                    {option}
                  </T>
                </Pressable>
              );
            })}
          </Row>
        </ScrollView>
      </View>

      {loading ? <Loader /> : null}
      {!loading && tasks.length === 0 ? (
        <Empty message="No recurring tasks to report." />
      ) : null}

      {tasks.map((task) => {
        const ids = displayClientIds(task);
        const rate = rateFor(task);
        const mappedCount = (task.teamMemberMappings ?? []).reduce(
          (sum, mapping) => sum + (mapping.clientIds?.length ?? 0),
          0
        );
        const hasMapping = (task.teamMemberMappings?.length ?? 0) > 0;
        return (
          <Card key={task.id} style={{ paddingVertical: 14, gap: 8 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <T style={{ flex: 1, fontFamily: fonts.medium, fontSize: 14.5 }} numberOfLines={2}>
                {task.title ?? 'Recurring task'}
              </T>
              <Badge label={task.recurrencePattern ?? 'schedule'} tone="brand" />
            </Row>

            <Row style={{ gap: 6, flexWrap: 'wrap' }}>
              {task.priority ? <Badge label={task.priority} tone={priorityTone(task.priority)} /> : null}
              {hasMapping ? <Badge label="Mapped" tone="muted" /> : null}
              {task.isPaused ? <Badge label="Paused" tone="warning" /> : null}
              {reportTypes(task).map((type) => (
                <Badge key={type.id} label={type.id.toUpperCase()} tone="success" />
              ))}
            </Row>

            <T variant="muted" style={{ fontSize: 12 }}>
              {hasMapping ? `${mappedCount} mapped · ` : ''}
              {ids.length} {ids.length === 1 ? 'client' : 'clients'}
            </T>

            <Row style={{ gap: 8, alignItems: 'center' }}>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.max(0, Math.min(rate, 100))}%` }]} />
              </View>
              <T style={styles.percent}>{rate}%</T>
            </Row>

            <Button
              title="View details"
              variant="secondary"
              onPress={() => openTask(task)}
            />
          </Card>
        );
      })}

      <Modal
        visible={selected !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}>
        <View style={styles.modal}>
          <Pressable style={styles.backdrop} onPress={() => setSelected(null)} />
          <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
            <View style={styles.grabber} />
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="h2">{selected?.title ?? 'Recurring task'}</T>
                <T variant="muted">
                  {selected
                    ? `${selected.recurrencePattern ?? 'schedule'} · ${displayClientIds(selected).length} client(s)`
                    : ''}
                </T>
              </View>
              <Pressable hitSlop={10} onPress={() => setSelected(null)}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            {selectedTypes.length > 1 ? (
              <Row style={{ gap: 6 }}>
                {selectedTypes.map((type) => {
                  const active = type.id === activeReportType?.id;
                  return (
                    <Pressable
                      key={type.id}
                      onPress={() => setActiveType(type.id)}
                      style={[styles.chip, active && styles.chipActive]}>
                      <T
                        style={{
                          fontSize: 12,
                          fontFamily: fonts.medium,
                          color: active ? colors.brand : colors.muted,
                        }}>
                        {type.id.toUpperCase()}
                      </T>
                    </Pressable>
                  );
                })}
              </Row>
            ) : null}

            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 10 }}>
              {!selected || !activeReportType || !activeReportType.steps?.length ? (
                <Empty message="No workflow steps configured for this task." />
              ) : (
                displayClientIds(selected).map((clientId) => {
                  const client = clientById.get(clientId);
                  const completed = clientStepIds(selected, clientId, activeReportType.id);
                  return (
                    <View key={clientId} style={styles.clientBlock}>
                      <Row style={{ justifyContent: 'space-between', gap: 8 }}>
                        <T numberOfLines={1} style={styles.clientName}>
                          {clientName(client)}
                        </T>
                        <T variant="muted" style={{ fontSize: 11 }}>
                          {completed.filter((id) =>
                            (activeReportType.steps ?? []).some((step) => step.id === id)
                          ).length}
                          /{activeReportType.steps?.length ?? 0}
                        </T>
                      </Row>
                      <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                        {(activeReportType.steps ?? []).map((step) => {
                          const done = completed.includes(step.id);
                          return (
                            <Pressable
                              key={step.id}
                              disabled={saving}
                              onPress={() => void toggleStep(selected, clientId, step.id)}
                              style={[styles.step, done && styles.stepDone]}>
                              <Ionicons
                                name={done ? 'checkmark-circle' : 'ellipse-outline'}
                                size={13}
                                color={done ? colors.success : colors.faint}
                              />
                              <T
                                numberOfLines={1}
                                style={{
                                  fontSize: 10.5,
                                  color: done ? colors.success : colors.muted,
                                }}>
                                {step.shortName ?? step.name}
                              </T>
                            </Pressable>
                          );
                        })}
                      </Row>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
  },
  chipActive: { backgroundColor: colors.brandSoft, borderColor: colors.brandSoft },
  track: { flex: 1, height: 7, borderRadius: 4, backgroundColor: '#E5E7EB', overflow: 'hidden' },
  fill: { height: 7, borderRadius: 4, backgroundColor: colors.success },
  percent: { fontSize: 12, fontFamily: fonts.medium, color: colors.text },
  modal: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(16, 24, 40, 0.45)' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 20,
    gap: 10,
    maxHeight: '88%',
    ...shadow,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border },
  clientBlock: {
    gap: 7,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.bg,
  },
  clientName: { flex: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.text },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
    maxWidth: '100%',
  },
  stepDone: { borderColor: colors.successSoft, backgroundColor: colors.successSoft },
});
