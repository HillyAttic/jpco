import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  Empty,
  Loader,
  Row,
  Screen,
  ScreenHeader,
  Segmented,
  T,
} from '@/components/ui';
import { AlertsButton } from '@/components/alerts-button';
import { TaskFormModal } from '@/components/task-form';
import { useAccess } from '@/hooks/use-access';
import { api, peekCache } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { colors, fonts } from '@/lib/theme';
import type { Task } from '@/lib/types';

const FILTERS = ['Pending', 'Completed', 'All'] as const;
type Filter = (typeof FILTERS)[number];

const DATE_FILTERS = ['Any date', 'Today', 'Next 7 days', 'Overdue'] as const;
type DateFilter = (typeof DATE_FILTERS)[number];

const TASKS_PATH = '/api/tasks?limit=200';
const NAMES_PATH = '/api/users/names';

export default function Tasks() {
  const router = useRouter();
  const { isManager } = useAccess();
  const [tasks, setTasks] = useState<Task[]>(() => peekCache<Task[]>(TASKS_PATH) ?? []);
  const [names, setNames] = useState<Record<string, string>>(
    () => peekCache<Record<string, string>>(NAMES_PATH) ?? {}
  );
  const [filter, setFilter] = useState<Filter>('Pending');
  const [dateFilter, setDateFilter] = useState<DateFilter>('Any date');
  const [loading, setLoading] = useState(() => peekCache(TASKS_PATH) === undefined);
  const [refreshing, setRefreshing] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const cached = peekCache<Task[]>(TASKS_PATH);
    if (cached) setTasks(cached);
    try {
      setError(null);
      const [data, nameMap] = await Promise.all([
        api.get<Task[]>(TASKS_PATH),
        api.get<Record<string, string>>(NAMES_PATH).catch(() => ({})),
      ]);
      setTasks(Array.isArray(data) ? data : []);
      setNames(nameMap ?? {});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load tasks');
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

  // Latest due date first.
  const sorted = useMemo(
    () =>
      [...tasks].sort((a, b) => new Date(b.dueDate).getTime() - new Date(a.dueDate).getTime()),
    [tasks]
  );

  const visible = useMemo(() => {
    const statusList =
      filter === 'All'
        ? sorted
        : sorted.filter((t) => (filter === 'Completed' ? t.status === 'completed' : t.status !== 'completed'));

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);
    const inSevenDays = new Date(now);
    inSevenDays.setDate(now.getDate() + 7);

    return statusList.filter((t) => {
      const due = new Date(t.dueDate);
      if (dateFilter === 'Today') return due >= startOfToday && due <= endOfToday;
      if (dateFilter === 'Next 7 days') return due >= startOfToday && due <= inSevenDays;
      if (dateFilter === 'Overdue') return due < now && t.status !== 'completed';
      return true;
    });
  }, [sorted, filter, dateFilter]);

  const openCount = tasks.filter((t) => t.status !== 'completed').length;
  const doneCount = tasks.length - openCount;

  const toggle = async (task: Task) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id ? { ...t, status: t.status === 'completed' ? 'pending' : 'completed' } : t
      )
    );
    try {
      await api.patch(`/api/tasks/${task.id}/complete`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update task');
      void load();
    }
  };

  const assigneeLabel = (task: Task) => {
    const ids = Array.isArray(task.assignedTo) ? task.assignedTo : [];
    if (ids.length === 0) return null;
    const first = names[ids[0]] || 'Unknown user';
    return ids.length > 1 ? `${first} +${ids.length - 1}` : first;
  };

  return (
    <Screen
      header={
        <ScreenHeader
          title="Tasks"
          subtitle={`${openCount} open · ${doneCount} completed`}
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
      {isManager ? (
        <Button title="New task" variant="secondary" onPress={() => setFormOpen(true)} />
      ) : null}

      <Segmented options={[...FILTERS]} value={filter} onChange={(value) => setFilter(value as Filter)} />
      <Segmented
        options={[...DATE_FILTERS]}
        value={dateFilter}
        onChange={(value) => setDateFilter(value as DateFilter)}
      />

      {error ? <T style={{ color: colors.danger, fontSize: 13 }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && visible.length === 0 ? (
        <Empty
          message={filter === 'Completed' ? 'Nothing completed yet.' : 'No tasks here. Nice and clear.'}
          icon={<Ionicons name="checkmark-done-circle-outline" size={34} color={colors.faint} />}
        />
      ) : null}

      {visible.length > 0 ? (
        <Card style={{ paddingVertical: 2, paddingHorizontal: 0, gap: 0 }}>
          {visible.map((task, index) => {
            const done = task.status === 'completed';
            const overdue = !done && new Date(task.dueDate) < new Date();
            const assignee = assigneeLabel(task);
            return (
              <Pressable
                key={task.id}
                onPress={() => router.push(`/task/${task.id}`)}
                style={({ pressed }) => [
                  styles.row,
                  index > 0 && styles.border,
                  pressed && { backgroundColor: '#FAFBFC' },
                ]}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: done }}
                  accessibilityLabel={`Mark ${task.title} ${done ? 'incomplete' : 'complete'}`}
                  hitSlop={12}
                  onPress={() => void toggle(task)}>
                  <Ionicons
                    name={done ? 'checkmark-circle' : 'ellipse-outline'}
                    size={23}
                    color={done ? colors.success : colors.faint}
                  />
                </Pressable>

                <View style={{ flex: 1, gap: 4 }}>
                  <T numberOfLines={1} style={[styles.title, done && styles.doneTitle]}>
                    {task.title}
                  </T>
                  <Row>
                    <Badge
                      label={task.priority}
                      tone={
                        task.priority === 'urgent'
                          ? 'danger'
                          : task.priority === 'high'
                            ? 'warning'
                            : 'brand'
                      }
                    />
                    <T
                      variant="muted"
                      style={[styles.meta, overdue && { color: colors.danger }]}>
                      Due {fmtDate(task.dueDate)}
                    </T>
                    {assignee ? (
                      <T
                        variant="muted"
                        numberOfLines={1}
                        style={[styles.meta, { flexShrink: 1 }]}>
                        To {assignee}
                      </T>
                    ) : null}
                    {task.commentCount ? (
                      <Row style={{ gap: 3 }}>
                        <Ionicons name="chatbubble-outline" size={12} color={colors.faint} />
                        <T variant="muted" style={styles.meta}>
                          {task.commentCount}
                        </T>
                      </Row>
                    ) : null}
                  </Row>
                </View>

                <Ionicons name="chevron-forward" size={16} color={colors.faint} />
              </Pressable>
            );
          })}
        </Card>
      ) : null}

      <TaskFormModal
        visible={formOpen}
        task={null}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false);
          void load();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  border: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  title: { fontFamily: fonts.medium, fontSize: 14.5, color: colors.text },
  doneTitle: { textDecorationLine: 'line-through', color: colors.muted },
  meta: { fontSize: 12 },
});
