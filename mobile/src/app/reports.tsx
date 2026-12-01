import { useCallback, useEffect, useState } from 'react';

import { Badge, Card, Empty, Loader, Row, Screen, ScreenHeader, T } from '@/components/ui';
import { AlertsButton } from '@/components/alerts-button';
import { useAccess } from '@/hooks/use-access';
import { api } from '@/lib/api';
import { colors } from '@/lib/theme';

interface Row {
  task: any;
  completions: number;
}

export default function Reports() {
  const { isManager } = useAccess();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isManager) {
      setLoading(false);
      return;
    }
    try {
      setError(null);
      const tasks = await api.get<any[]>('/api/recurring-tasks');
      const list = (Array.isArray(tasks) ? tasks : []).slice(0, 15);
      const counts = await Promise.all(
        list.map((task) =>
          api
            .get<any[]>(`/api/task-completions?recurringTaskId=${task.id}`)
            .then((completions) => (Array.isArray(completions) ? completions.length : 0))
            .catch(() => 0)
        )
      );
      setRows(list.map((task, index) => ({ task, completions: counts[index] })));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load reports');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isManager]);

  useEffect(() => {
    void load();
  }, [load]);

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
          subtitle="Recurring task completions"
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
      {error ? <T style={{ color: colors.danger }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && rows.length === 0 ? <Empty message="No recurring tasks to report." /> : null}
      {rows.map(({ task, completions }) => (
        <Card key={task.id} style={{ paddingVertical: 12, gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T style={{ fontWeight: '600', flex: 1 }} numberOfLines={1}>
              {task.name ?? task.title ?? 'Recurring task'}
            </T>
            <Badge label={`${completions} completions`} tone="success" />
          </Row>
          <T variant="muted" style={{ fontSize: 13 }}>
            {[task.frequency, task.clientFilter].filter(Boolean).join(' · ') || 'No schedule info'}
          </T>
        </Card>
      ))}
    </Screen>
  );
}
