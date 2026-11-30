import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge, Card, Empty, Loader, Row, Screen, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { Task } from '@/lib/types';

const FILTERS = ['Pending', 'Completed', 'All'] as const;
type Filter = (typeof FILTERS)[number];

const priorityTone = {
  low: 'muted',
  medium: 'brand',
  high: 'warning',
  urgent: 'danger',
} as const;

export default function Tasks() {
  const router = useRouter();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filter, setFilter] = useState<Filter>('Pending');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const data = await api.get<Task[]>('/api/tasks?limit=200');
      setTasks(Array.isArray(data) ? data : []);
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

  const visible = useMemo(() => {
    const sorted = [...tasks].sort(
      (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
    );
    if (filter === 'All') return sorted;
    if (filter === 'Completed') return sorted.filter((t) => t.status === 'completed');
    return sorted.filter((t) => t.status !== 'completed');
  }, [tasks, filter]);

  const toggle = async (task: Task) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id
          ? { ...t, status: t.status === 'completed' ? 'pending' : 'completed' }
          : t
      )
    );
    try {
      await api.patch(`/api/tasks/${task.id}/complete`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update task');
      void load();
    }
  };

  return (
    <Screen refresh={{ refreshing, onRefresh: () => { setRefreshing(true); void load(); } }}>
      <T variant="title">Tasks</T>

      <Row>
        {FILTERS.map((f) => (
          <Pressable
            key={f}
            onPress={() => setFilter(f)}
            style={[styles.chip, filter === f && styles.chipActive]}>
            <T
              style={{
                fontSize: 13,
                fontWeight: '600',
                color: filter === f ? colors.brand : colors.muted,
              }}>
              {f}
            </T>
          </Pressable>
        ))}
      </Row>

      {error ? <T style={{ color: colors.danger }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && visible.length === 0 ? <Empty message="Nothing here." /> : null}

      {visible.map((task) => {
        const done = task.status === 'completed';
        const overdue = !done && new Date(task.dueDate) < new Date();
        return (
          <Pressable key={task.id} onPress={() => router.push(`/task/${task.id}`)}>
            <Card style={{ paddingVertical: 12 }}>
              <Row style={{ alignItems: 'flex-start' }}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: done }}
                  accessibilityLabel={`Mark ${task.title} ${done ? 'incomplete' : 'complete'}`}
                  hitSlop={10}
                  onPress={() => void toggle(task)}>
                  <Ionicons
                    name={done ? 'checkmark-circle' : 'ellipse-outline'}
                    size={24}
                    color={done ? colors.success : colors.muted}
                  />
                </Pressable>
                <View style={{ flex: 1, gap: 6 }}>
                  <T style={done ? styles.done : undefined}>{task.title}</T>
                  <Row>
                    <Badge label={task.priority} tone={priorityTone[task.priority] ?? 'muted'} />
                    <T variant="muted" style={overdue ? { color: colors.danger } : undefined}>
                      Due {fmtDate(task.dueDate)}
                    </T>
                  </Row>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Row>
            </Card>
          </Pressable>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.brandSoft, borderColor: colors.brandSoft },
  done: { textDecorationLine: 'line-through', color: colors.muted },
});
