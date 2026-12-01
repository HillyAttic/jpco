import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { Badge, Card, Empty, Loader, Row, Screen, ScreenHeader, T } from '@/components/ui';
import { AlertsButton } from '@/components/alerts-button';
import { useAccess } from '@/hooks/use-access';
import { FEATURES, type FeatureKey } from '@/lib/access';
import { api } from '@/lib/api';
import { colors } from '@/lib/theme';

export default function FeatureScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { can, uid } = useAccess();
  const feature = key ? FEATURES[key as FeatureKey] : undefined;
  const allowed = feature ? can(feature.key) : false;

  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(Boolean(feature?.endpoint));
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!feature?.endpoint) return;
    try {
      setError(null);
      const res = await api.get<any>(feature.endpoint());
      const list = feature.map
        ? feature.map(res)
        : feature.unwrap
          ? feature.unwrap(res)
          : Array.isArray(res)
            ? res
            : [];
      setItems(feature.filter ? list.filter((item) => feature.filter!(item, uid)) : list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [feature, uid]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  if (!feature) {
    return (
      <Screen>
        <Empty message="Unknown feature." />
      </Screen>
    );
  }

  if (!allowed) {
    return (
      <Screen>
        <Empty message="You don't have access to this feature." />
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <ScreenHeader
          title={feature.title}
          subtitle={loading ? undefined : `${items.length} item(s)`}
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
      {!loading && !error && items.length === 0 ? (
        <Empty message={`No ${feature.title.toLowerCase()} found.`} />
      ) : null}
      {items.map((item, index) => {
        const row = feature.row?.(item) ?? { title: 'Item' };
        return (
          <Card key={item?.id ?? index} style={{ paddingVertical: 12, gap: 4 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <T style={{ fontWeight: '600', flex: 1 }} numberOfLines={2}>
                {row.title}
              </T>
              {row.badge ? <Badge label={String(row.badge)} /> : null}
            </Row>
            {row.subtitle ? (
              <T variant="muted" style={{ fontSize: 13 }}>
                {row.subtitle}
              </T>
            ) : null}
            {row.meta ? (
              <T variant="muted" style={{ fontSize: 12 }}>
                {row.meta}
              </T>
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}
