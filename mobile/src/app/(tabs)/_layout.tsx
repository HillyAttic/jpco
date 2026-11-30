import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';

import { useSession } from '@/contexts/auth';
import { api } from '@/lib/api';
import { colors, fonts } from '@/lib/theme';

export default function TabsLayout() {
  const { session } = useSession();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!session) return;
    let alive = true;
    const load = () =>
      api
        .get<{ unreadCount: number }>(`/api/notifications?userId=${session.user.uid}&count=1`)
        .then((res) => {
          if (alive) setUnread(res.unreadCount ?? 0);
        })
        .catch(() => {});
    void load();
    const id = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [session]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: '#9CA3AF',
        tabBarActiveBackgroundColor: colors.brandSoft,
        tabBarLabelStyle: { fontSize: 10, fontFamily: fonts.medium, marginBottom: 4 },
        tabBarItemStyle: { borderRadius: 14, marginHorizontal: 2, marginVertical: 4 },
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: '#fff',
          borderTopColor: colors.border,
          height: 64,
          paddingHorizontal: 6,
          paddingBottom: 4,
          shadowColor: '#101828',
          shadowOpacity: 0.04,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: -2 },
          elevation: 8,
        },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => (
            <Ionicons name="home-outline" size={21} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="tasks"
        options={{
          title: 'Tasks',
          tabBarIcon: ({ color }) => (
            <Ionicons name="checkbox-outline" size={21} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Alerts',
          tabBarBadge: unread > 0 ? (unread > 99 ? '99+' : unread) : undefined,
          tabBarBadgeStyle: {
            backgroundColor: colors.danger,
            fontSize: 9,
            fontFamily: fonts.medium,
            minWidth: 16,
            height: 16,
            lineHeight: 15,
          },
          tabBarIcon: ({ color }) => (
            <Ionicons name="notifications-outline" size={21} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="attendance"
        options={{
          title: 'Attendance',
          tabBarIcon: ({ color }) => (
            <Ionicons name="clipboard-outline" size={21} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color }) => (
            <Ionicons name="person-outline" size={21} color={color as string} />
          ),
        }}
      />
    </Tabs>
  );
}
