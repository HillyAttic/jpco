import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, Empty, Loader, Row, Screen, T } from '@/components/ui';
import { useSession } from '@/contexts/auth';
import { useAccess } from '@/hooks/use-access';
import { api } from '@/lib/api';
import { fmtDate, fmtTime, toDate } from '@/lib/format';
import { notificationHref } from '@/lib/notification-route';
import { colors, fonts } from '@/lib/theme';
import type { AppNotification } from '@/lib/types';

const TYPE_STYLES: Record<
  string,
  { icon: keyof typeof Ionicons.glyphMap; tint: string; color: string }
> = {
  task: { icon: 'checkmark-circle-outline', tint: colors.blueSoft, color: colors.blue },
  attendance: { icon: 'time-outline', tint: colors.successSoft, color: colors.success },
  team: { icon: 'people-outline', tint: colors.brandSoft, color: colors.brand },
  employee: { icon: 'people-outline', tint: colors.warningSoft, color: '#B45309' },
  leave_request: { icon: 'calendar-outline', tint: colors.blueSoft, color: colors.blue },
  leave_approved: { icon: 'checkmark-circle-outline', tint: colors.successSoft, color: colors.success },
  leave_rejected: { icon: 'close-circle-outline', tint: colors.dangerSoft, color: colors.danger },
};

const typeStyle = (type?: string) =>
  TYPE_STYLES[type ?? ''] ?? {
    icon: 'notifications-outline' as const,
    tint: colors.brandSoft,
    color: colors.brand,
  };

function relativeTime(value?: string) {
  const date = toDate(value);
  if (!date) return '';
  const minutes = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  if (hours < 48) return 'Yesterday';
  return `${fmtDate(value)} · ${fmtTime(value)}`;
}

export default function Notifications() {
  const { session } = useSession();
  const { isManager } = useAccess();
  const router = useRouter();
  const uid = session?.user.uid;
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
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
      setRefreshing(false);
    }
  }, [uid]);

  useFocusEffect(
    useCallback(() => {
      void load();
      // Keep the list fresh while the screen is open, like the web bell panel.
      const timer = setInterval(() => void load(), 30_000);
      return () => clearInterval(timer);
    }, [load])
  );

  const open = (item: AppNotification) => {
    void markRead(item);
    const href = notificationHref(item, { manager: isManager });
    if (href) router.push(href as Href);
  };

  const remove = async (item: AppNotification) => {
    const previous = items;
    setItems((prev) => prev.filter((n) => n.id !== item.id));
    try {
      await api.post('/api/notifications', { action: 'delete', notificationId: item.id });
    } catch (e) {
      setItems(previous);
      setError(e instanceof Error ? e.message : 'Could not delete notification');
    }
  };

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
    <Screen
      header={
        unread > 0 ? (
          <Row
            style={{
              justifyContent: 'space-between',
              alignItems: 'center',
              paddingHorizontal: 16,
              paddingBottom: 8,
            }}>
            <T variant="muted">{unread} unread</T>
            <Pressable onPress={() => void markAll()} disabled={marking} hitSlop={8}>
              <T style={styles.markAll}>{marking ? 'Marking…' : 'Mark all read'}</T>
            </Pressable>
          </Row>
        ) : undefined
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
      {!loading && items.length === 0 ? (
        <Empty
          message="No notifications."
          icon={<Ionicons name="notifications-off-outline" size={34} color={colors.faint} />}
        />
      ) : null}

      {items.length > 0 ? (
        <Card style={{ paddingVertical: 2, paddingHorizontal: 0, gap: 0 }}>
          {items.map((item, index) => {
            const style = typeStyle(item.type);
            return (
            <Pressable
              key={item.id}
              onPress={() => open(item)}
              style={({ pressed }) => [
                styles.row,
                index > 0 && styles.border,
                pressed && { backgroundColor: '#FAFBFC' },
              ]}>
              <View style={[styles.iconTile, { backgroundColor: item.read ? '#F3F4F6' : style.tint }]}>
                <Ionicons
                  name={style.icon}
                  size={18}
                  color={item.read ? colors.muted : style.color}
                />
              </View>

              <View style={{ flex: 1, gap: 3 }}>
                <Row style={{ justifyContent: 'space-between', gap: 8 }}>
                  <T
                    numberOfLines={1}
                    style={[styles.title, { fontFamily: item.read ? fonts.regular : fonts.medium }]}>
                    {item.title}
                  </T>
                  <T variant="muted" style={styles.time}>
                    {relativeTime(item.createdAt)}
                  </T>
                </Row>
                {item.message || item.body ? (
                  <T variant="muted" numberOfLines={2} style={{ fontSize: 13 }}>
                    {item.message || item.body}
                  </T>
                ) : null}
              </View>

              {!item.read ? <View style={styles.dot} /> : null}

              <Pressable
                accessibilityLabel="Delete notification"
                hitSlop={8}
                onPress={() => void remove(item)}
                style={styles.deleteButton}>
                <Ionicons name="trash-outline" size={16} color={colors.danger} />
              </Pressable>
            </Pressable>
            );
          })}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  markAll: { color: colors.brand, fontFamily: fonts.medium, fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  border: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  iconTile: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: 14, color: colors.text },
  time: { fontSize: 11 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand, marginTop: 6 },
  deleteButton: { padding: 4, marginTop: 2 },
});
