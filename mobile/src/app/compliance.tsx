import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertsButton } from '@/components/alerts-button';
import { Badge, Card, Empty, Loader, Row, Screen, ScreenHeader, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { completionRate, occurrencesBetween, taskClientIds } from '@/lib/recurring';
import { colors, fonts, shadow } from '@/lib/theme';
import type { Task } from '@/lib/types';

interface RecurringTask {
  id: string;
  title?: string;
  description?: string;
  dueDate?: string;
  startDate?: string;
  priority?: string;
  status?: string;
  recurrencePattern?: string;
  isPaused?: boolean;
  completionHistory?: { date: string }[];
  contactIds?: string[];
  teamMemberMappings?: { clientIds: string[] }[];
  clientProgress?: Record<string, { completedStepIds?: string[] }>;
  reportTypes?: any[];
  tarEnabled?: boolean;
  statEnabled?: boolean;
  tarSteps?: any[];
  statSteps?: any[];
}

interface Occurrence {
  key: string;
  date: Date;
  title: string;
  pattern?: string;
  priority?: string;
  completed: boolean;
  task: RecurringTask;
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const sameDay = (a: Date, b: Date) =>
  a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();

function priorityTone(priority?: string) {
  if (priority === 'urgent') return 'danger' as const;
  if (priority === 'high') return 'warning' as const;
  return 'brand' as const;
}

export default function Compliance() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const today = new Date();
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [year, setYear] = useState(today.getFullYear());
  const [recurring, setRecurring] = useState<RecurringTask[]>([]);
  const [oneOff, setOneOff] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [tasksRes, ordinaryRes] = await Promise.all([
        api.get<RecurringTask[]>('/api/recurring-tasks').catch(() => []),
        api.get<Task[]>('/api/tasks?limit=200').catch(() => []),
      ]);
      setRecurring(Array.isArray(tasksRes) ? tasksRes : []);
      setOneOff(Array.isArray(ordinaryRes) ? ordinaryRes : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load compliance tasks');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const monthStart = new Date(year, month - 1, 1);
  const monthEnd = new Date(year, month, 0, 23, 59, 59);

  const occurrences = useMemo(() => {
    const list: Occurrence[] = [];
    recurring.forEach((task) => {
      if (task.isPaused) return;
      const base = task.dueDate || task.startDate;
      if (!base) return;
      const start = new Date(base);
      if (Number.isNaN(start.getTime())) return;
      occurrencesBetween(start, monthEnd, task.recurrencePattern ?? '').forEach((date) => {
        if (date < monthStart) return;
        const completed = (task.completionHistory ?? []).some((entry) =>
          sameDay(new Date(entry.date), date)
        );
        list.push({
          key: `${task.id}-${date.getTime()}`,
          date,
          title: task.title ?? 'Recurring task',
          pattern: task.recurrencePattern,
          priority: task.priority,
          completed,
          task,
        });
      });
    });
    return list;
  }, [recurring, month, year, monthStart, monthEnd]);

  const dayItems = useMemo(() => {
    if (!selected) return { occurrences: [] as Occurrence[], tasks: [] as Task[] };
    const key = selected;
    return {
      occurrences: occurrences.filter((entry) => dateKey(entry.date) === key),
      tasks: oneOff.filter((task) => task.dueDate && dateKey(new Date(task.dueDate)) === key),
    };
  }, [selected, occurrences, oneOff]);

  const cells = useMemo(() => {
    const first = new Date(year, month - 1, 1);
    const days = new Date(year, month, 0).getDate();
    const list: (Date | null)[] = Array(first.getDay()).fill(null);
    for (let day = 1; day <= days; day++) list.push(new Date(year, month - 1, day));
    while (list.length % 7) list.push(null);
    const rows: (Date | null)[][] = [];
    for (let i = 0; i < list.length; i += 7) rows.push(list.slice(i, i + 7));
    return rows;
  }, [month, year]);

  const tasksOn = (date: Date) =>
    occurrences.filter((entry) => sameDay(entry.date, date)).length +
    oneOff.filter((task) => task.dueDate && sameDay(new Date(task.dueDate), date)).length;

  const selectedDate = selected ? new Date(`${selected}T00:00:00`) : null;

  const shiftMonth = (delta: number) => {
    const next = new Date(year, month - 1 + delta, 1);
    setMonth(next.getMonth() + 1);
    setYear(next.getFullYear());
  };

  return (
    <Screen
      header={
        <ScreenHeader
          title="Compliance"
          subtitle={`${occurrences.length} recurring occurrence(s)`}
          right={
            <Row style={{ gap: 6, alignItems: 'center' }}>
              <Pressable
                accessibilityLabel="Manage recurring tasks"
                hitSlop={8}
                onPress={() => router.push('/feature/compliance' as never)}
                style={{ padding: 6 }}>
                <Ionicons name="add" size={22} color={colors.brand} />
              </Pressable>
              <AlertsButton />
            </Row>
          }
        />
      }
      refresh={{
        refreshing,
        onRefresh: () => {
          setRefreshing(true);
          void load();
        },
      }}>
      <Card style={{ paddingHorizontal: 8, paddingVertical: 10, gap: 6 }}>
        <Row style={styles.monthBar}>
          <Pressable hitSlop={8} onPress={() => shiftMonth(-1)} style={styles.monthButton}>
            <Ionicons name="chevron-back" size={18} color={colors.text2} />
          </Pressable>
          <Pressable
            hitSlop={6}
            onPress={() => {
              const now = new Date();
              setMonth(now.getMonth() + 1);
              setYear(now.getFullYear());
            }}
            style={{ alignItems: 'center', gap: 1 }}>
            <T variant="h2">
              {MONTHS[month - 1]} {year}
            </T>
            <T variant="label" style={{ color: colors.brand }}>
              Today
            </T>
          </Pressable>
          <Pressable hitSlop={8} onPress={() => shiftMonth(1)} style={styles.monthButton}>
            <Ionicons name="chevron-forward" size={18} color={colors.text2} />
          </Pressable>
        </Row>

        <Row style={{ gap: 0 }}>
          {WEEKDAYS.map((day) => (
            <View key={day} style={styles.weekday}>
              <T style={styles.weekdayText}>{day}</T>
            </View>
          ))}
        </Row>

        {cells.map((row, rowIndex) => (
          <Row key={rowIndex} style={styles.weekRow}>
            {row.map((date, colIndex) => {
              if (!date) return <View key={colIndex} style={styles.cell} />;
              const key = dateKey(date);
              const count = tasksOn(date);
              const isToday = key === dateKey(today);
              const isSelected = key === selected;
              return (
                <Pressable
                  key={colIndex}
                  onPress={() => setSelected(key)}
                  style={[styles.cell, isSelected && styles.cellSelected]}>
                  <View style={[styles.dayCircle, isToday && styles.dayCircleToday]}>
                    <T
                      style={[
                        styles.dayText,
                        date.getDay() === 0 && { color: colors.danger },
                        isToday && { color: '#fff' },
                      ]}>
                      {date.getDate()}
                    </T>
                  </View>
                  {count > 0 ? (
                    <View style={styles.dots}>
                      {Array.from({ length: Math.min(count, 3) }).map((_, index) => (
                        <View key={index} style={styles.dot} />
                      ))}
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </Row>
        ))}
      </Card>

      {error ? <T style={{ color: colors.danger, fontSize: 13 }}>{error}</T> : null}
      {loading ? <Loader /> : null}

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
                <T variant="h2">
                  {selectedDate
                    ? selectedDate.toLocaleDateString('en-GB', {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                      })
                    : ''}
                </T>
                <T variant="muted">
                  {dayItems.occurrences.length + dayItems.tasks.length} task(s)
                </T>
              </View>
              <Pressable hitSlop={10} onPress={() => setSelected(null)}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            <ScrollView style={{ maxHeight: 400 }} contentContainerStyle={{ gap: 8 }}>
              {dayItems.occurrences.length === 0 && dayItems.tasks.length === 0 ? (
                <Empty message="Nothing scheduled for this day." />
              ) : null}

              {dayItems.occurrences.map((entry) => (
                <View key={entry.key} style={styles.taskRow}>
                  <View
                    style={[
                      styles.taskBar,
                      { backgroundColor: entry.completed ? colors.success : colors.brand },
                    ]}
                  />
                  <View style={{ flex: 1, gap: 3 }}>
                    <T
                      numberOfLines={2}
                      style={[
                        styles.taskTitle,
                        entry.completed && { textDecorationLine: 'line-through', color: colors.muted },
                      ]}>
                      {entry.title}
                    </T>
                    <T variant="muted" style={{ fontSize: 12 }}>
                      {[
                        entry.pattern,
                        `${taskClientIds(entry.task).length} client(s)`,
                        `${completionRate(entry.task, taskClientIds(entry.task))}% complete`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </T>
                  </View>
                  {entry.priority ? (
                    <Badge label={entry.priority} tone={priorityTone(entry.priority)} />
                  ) : null}
                </View>
              ))}

              {dayItems.tasks.map((task) => (
                <Pressable
                  key={task.id}
                  onPress={() => {
                    setSelected(null);
                    router.push(`/task/${task.id}`);
                  }}
                  style={styles.taskRow}>
                  <View style={[styles.taskBar, { backgroundColor: colors.blue }]} />
                  <View style={{ flex: 1, gap: 3 }}>
                    <T numberOfLines={2} style={styles.taskTitle}>
                      {task.title}
                    </T>
                    <T variant="muted" style={{ fontSize: 12 }}>
                      One-off · Due {fmtDate(task.dueDate)}
                    </T>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.faint} />
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  monthBar: { justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 },
  monthButton: { padding: 6, borderRadius: 999, backgroundColor: colors.bg },
  weekday: { flex: 1, alignItems: 'center', paddingVertical: 6 },
  weekdayText: { fontSize: 10, fontFamily: fonts.medium, color: colors.faint, letterSpacing: 0.6 },
  weekRow: {
    alignItems: 'stretch',
    gap: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  cell: {
    flex: 1,
    minHeight: 58,
    alignItems: 'center',
    paddingTop: 6,
    paddingBottom: 4,
    gap: 4,
  },
  cellSelected: { backgroundColor: colors.brandSoft, borderRadius: 8 },
  dayCircle: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  dayCircleToday: { backgroundColor: colors.brand },
  dayText: { fontSize: 12, fontFamily: fonts.medium, color: colors.text2 },
  dots: { flexDirection: 'row', gap: 2 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.brand },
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
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bg,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  taskBar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  taskTitle: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.text },
});
