import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AlertsButton } from '@/components/alerts-button';
import { Badge, Card, Empty, Loader, Row, Screen, ScreenHeader, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { colors, fonts } from '@/lib/theme';
import type { Task } from '@/lib/types';

const COLUMNS = [
  { key: 'pending', title: 'Pending', statuses: ['pending', 'todo'] },
  { key: 'in-progress', title: 'In progress', statuses: ['in-progress'] },
  { key: 'completed', title: 'Completed', statuses: ['completed'] },
];

export default function Kanban() {
  const router = useRouter();
  const [tasks, setTasks] = useState<Task[]>([]);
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

  const groups = useMemo(
    () =>
      COLUMNS.map((column) => ({
        ...column,
        items: tasks.filter((task) => column.statuses.includes(task.status)),
      })),
    [tasks]
  );

  return (
    <Screen
      header={
        <ScreenHeader
          title="Kanban"
          subtitle="Tasks by status — tap a card to open it"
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
      {error ? <T style={{ color: colors.danger, fontSize: 13 }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && tasks.length === 0 ? <Empty message="No tasks on the board." /> : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.board}>
        {groups.map((column) => (
          <View key={column.key} style={styles.column}>
            <Row style={styles.columnHeader}>
              <T variant="h2">{column.title}</T>
              <Badge label={String(column.items.length)} />
            </Row>

            {column.items.length === 0 ? (
              <T variant="muted" style={styles.emptyColumn}>
                Nothing here
              </T>
            ) : (
              column.items.map((task) => {
                const done = task.status === 'completed';
                return (
                  <Pressable key={task.id} onPress={() => router.push(`/task/${task.id}`)}>
                    {({ pressed }) => (
                      <Card style={[styles.card, pressed && { opacity: 0.8 }]}>
                        <T numberOfLines={2} style={[styles.title, done && styles.doneTitle]}>
                          {task.title}
                        </T>
                        <Row style={{ justifyContent: 'space-between' }}>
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
                          <Row style={{ gap: 3 }}>
                            <Ionicons name="calendar-outline" size={11} color={colors.faint} />
                            <T variant="muted" style={{ fontSize: 11 }}>
                              {fmtDate(task.dueDate)}
                            </T>
                          </Row>
                        </Row>
                      </Card>
                    )}
                  </Pressable>
                );
              })
            )}
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  board: { gap: 12, paddingBottom: 8 },
  column: { width: 260, gap: 10 },
  columnHeader: { justifyContent: 'space-between', paddingHorizontal: 2 },
  emptyColumn: { paddingVertical: 24, textAlign: 'center' },
  card: { gap: 10, padding: 12 },
  title: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  doneTitle: { textDecorationLine: 'line-through', color: colors.muted },
});
