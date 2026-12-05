import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SidebarProvider } from '@/components/sidebar';
import { useSession } from '@/contexts/auth';
import { colors, fonts } from '@/lib/theme';

export default function TabsLayout() {
  const { session } = useSession();
  const insets = useSafeAreaInsets();
  const canApprove = session?.role === 'admin' || session?.role === 'manager';

  return (
    <SidebarProvider>
      <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: '#9CA3AF',
        tabBarActiveBackgroundColor: colors.brandSoft,
        tabBarLabelStyle: { fontSize: 10, fontFamily: fonts.medium, marginBottom: 4 },
        tabBarItemStyle: { borderRadius: 14, marginHorizontal: 2, marginVertical: 4 },
        tabBarHideOnKeyboard: true,
        // Static tab buttons: no ripple/press animation on the icons.
        tabBarButton: ({ android_ripple: _ripple, ref: _ref, ...props }) => <Pressable {...props} />,
        tabBarStyle: {
          backgroundColor: '#fff',
          borderTopColor: colors.border,
          height: 64 + insets.bottom,
          paddingHorizontal: 6,
          paddingBottom: insets.bottom + 4,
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
        name="attendance"
        options={
          session?.role === 'admin'
            ? { href: null }
            : {
                title: 'Attendance',
                tabBarIcon: ({ color }) => (
                  <Ionicons name="clipboard-outline" size={21} color={color as string} />
                ),
              }
        }
      />
      <Tabs.Screen
        name="meeting"
        options={
          session?.role === 'admin'
            ? {
                title: 'Meeting',
                tabBarIcon: ({ color }) => (
                  <Ionicons name="calendar-outline" size={21} color={color as string} />
                ),
              }
            : { href: null }
        }
      />
      <Tabs.Screen
        name="approvals"
        options={
          canApprove
            ? {
                title: 'Approvals',
                tabBarIcon: ({ color }) => (
                  <Ionicons name="checkmark-done-outline" size={21} color={color as string} />
                ),
              }
            : { href: null }
        }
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
    </SidebarProvider>
  );
}
