import { useCallback, useEffect, useState } from 'react';

import { Badge, Card, Empty, Loader, Row, Screen, ScreenHeader, T } from '@/components/ui';
import { AlertsButton } from '@/components/alerts-button';
import { useAccess } from '@/hooks/use-access';
import { api } from '@/lib/api';
import { colors } from '@/lib/theme';
import type { Credential } from '@/lib/types';

export default function PasswordManager() {
  const { isAdmin } = useAccess();
  const [items, setItems] = useState<Credential[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    try {
      setError(null);
      const res = await api.get<{ data: Credential[] }>('/api/password-manager/credentials');
      setItems(res.data ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load credentials');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isAdmin) {
    return (
      <Screen header={<ScreenHeader title="Password Manager" right={<AlertsButton />} />}>
        <Empty message="Only admins can manage credentials." />
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <ScreenHeader
          title="Password Manager"
          subtitle={`${items.length} credential(s)`}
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
      {!loading && items.length === 0 ? <Empty message="No credentials found." /> : null}
      {items.map((item) => (
        <Card key={item.id} style={{ paddingVertical: 12, gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T style={{ fontWeight: '600', flex: 1 }} numberOfLines={1}>
              {item.clientName}
            </T>
            <Badge label={item.category.toUpperCase()} tone="brand" />
          </Row>
          <T variant="muted" style={{ fontSize: 13 }}>
            {item.username}
            {item.serialNumber ? ` · ${item.serialNumber}` : ''}
          </T>
          {item.gstNumber ? (
            <T variant="muted" style={{ fontSize: 12 }}>
              GST {item.gstNumber}
            </T>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
