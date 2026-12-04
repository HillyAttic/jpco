import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/contexts/auth';
import { api } from '@/lib/api';
import { colors, fonts } from '@/lib/theme';

export function AlertsButton() {
  const router = useRouter();
  const { session } = useSession();
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    if (!session) return;
    try {
      const res = await api.get<{ unreadCount?: number }>(
        `/api/notifications?userId=${session.user.uid}&count=1`
      );
      setUnread(res?.unreadCount ?? 0);
    } catch {
      // Keep the last known count when the request fails.
    }
  }, [session]);

  useFocusEffect(
    useCallback(() => {
      void load();
      // Match the web bell: poll the unread count while the screen is focused.
      const timer = setInterval(() => void load(), 30_000);
      return () => clearInterval(timer);
    }, [load])
  );

  return (
    <Pressable
      accessibilityLabel={unread > 0 ? `${unread} unread alerts` : 'Alerts'}
      hitSlop={10}
      onPress={() => router.push('/notifications')}
      style={({ pressed }) => [styles.button, pressed && { opacity: 0.6 }]}>
      <View style={styles.wrap}>
        <Ionicons name="notifications-outline" size={22} color={colors.text} />
        {unread > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { paddingHorizontal: 8, paddingVertical: 4 },
  wrap: { padding: 2 },
  badge: {
    position: 'absolute',
    top: -5,
    right: -9,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 9, fontFamily: fonts.bold, lineHeight: 12 },
});
