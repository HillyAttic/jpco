import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable } from 'react-native';

import { Badge, Button, Card, Empty, Loader, Row, Screen, T } from '@/components/ui';
import { useSession } from '@/contexts/auth';
import { api } from '@/lib/api';
import { fmtDate, fmtTime } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { AppNotification } from '@/lib/types';

export default function Notifications() {
  const { session } = useSession();
  const uid = session?.user.uid;
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);

  const load = useCallback(async () => {
    if (!uid) return;
    try {
      setError(null);
      const res = await api.get<{ notifications: AppNotification[] }>(
        `/api/notifications?userId=${uid}`
      );
      setItems(res.notifications ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const markRead = async (item: AppNotification) => {
    if (item.read) return;
    setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
    try {
      await api.post('/api/notifications', { action: 'markAsRead', notificationId: item.id });
    } catch {
      void load();
    }
  };

  const markAll = async () => {
    if (!uid) return;
    setMarking(true);
    try {
      await api.post('/api/notifications', { action: 'markAllAsRead', userId: uid });
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to mark all read');
    } finally {
      setMarking(false);
    }
  };

  const unread = items.filter((n) => !n.read).length;

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="title">Alerts</T>
        {unread > 0 ? <Badge label={`${unread} new`} tone="brand" /> : null}
      </Row>

      {unread > 0 ? (
        <Button title="Mark all as read" variant="secondary" onPress={() => void markAll()} loading={marking} />
      ) : null}

      {error ? <T style={{ color: colors.danger }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && items.length === 0 ? <Empty message="No notifications." /> : null}

      {items.map((item) => (
        <Pressable key={item.id} onPress={() => void markRead(item)}>
          <Card style={{ paddingVertical: 12, opacity: item.read ? 0.65 : 1 }}>
            <Row style={{ alignItems: 'flex-start' }}>
              <Ionicons
                name={item.read ? 'notifications-outline' : 'notifications'}
                size={20}
                color={item.read ? colors.muted : colors.brand}
              />
              <T style={{ flex: 1, fontWeight: item.read ? '400' : '600' }}>{item.title}</T>
              {!item.read ? <Badge label="New" tone="brand" /> : null}
            </Row>
            <T variant="muted">{item.message}</T>
            <T variant="muted" style={{ fontSize: 12 }}>
              {fmtDate(item.createdAt)} · {fmtTime(item.createdAt)}
            </T>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
