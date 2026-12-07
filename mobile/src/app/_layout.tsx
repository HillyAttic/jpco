import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, type ReactNode } from 'react';

import { AuthProvider, useSession } from '@/contexts/auth';
import { AnimatedSplash } from '@/components/animated-splash';
import { AlertsButton } from '@/components/alerts-button';
import type { NotificationResponse } from 'expo-notifications';
import { isExpoGo, registerPushToken } from '@/lib/push';
import { notificationHref } from '@/lib/notification-route';
import { prefetch } from '@/lib/api';
import { colors, fonts } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

function Gate({ children }: { children: ReactNode }) {
  const { session, loading } = useSession();
  const segments = useSegments();
  const router = useRouter();
  const handledResponse = useRef<string | null>(null);

  useEffect(() => {
    if (loading) return;
    void SplashScreen.hideAsync();
    const onSignIn = segments[0] === 'sign-in';
    if (!session && !onSignIn) router.replace('/sign-in');
    if (session && onSignIn) router.replace('/');
  }, [loading, session, segments, router]);

  useEffect(() => {
    if (session) void registerPushToken();
  }, [session]);

  useEffect(() => {
    if (!session) return;
    const now = new Date();
    const uid = session.user.uid;
    // Warm the screens users open first so they paint without a spinner.
    prefetch([
      '/api/tasks?limit=200',
      '/api/users/names',
      `/api/roster?month=${now.getMonth() + 1}&year=${now.getFullYear()}&userId=${encodeURIComponent(uid)}`,
      '/api/mis-config',
      '/api/forms/templates?status=published',
    ]);
  }, [session]);

  useEffect(() => {
    // Expo Go on Android has no notifications module — loading it crashes the app.
    if (isExpoGo) return;

    let sub: { remove: () => void } | undefined;
    let cancelled = false;
    void (async () => {
      let Notifications: typeof import('expo-notifications');
      try {
        Notifications = await import('expo-notifications');
      } catch (e) {
        // Native module missing (e.g. Expo Go) — the app works without push.
        console.log('[push] Notifications unavailable:', e instanceof Error ? e.message : e);
        return;
      }
      if (cancelled) return;
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: false,
          shouldSetBadge: false,
        }),
      });

      const route = (response: NotificationResponse) => {
        // Session is still loading on a cold start — the effect re-runs once it exists.
        if (!session) return;
        const id = response.notification.request.identifier;
        if (handledResponse.current === id) return;
        handledResponse.current = id;
        const data = response.notification.request.content.data as
          | { taskId?: string; url?: string; type?: string }
          | undefined;
        const href = notificationHref(
          { data },
          { manager: session.role === 'admin' || session.role === 'manager' }
        );
        router.push((href ?? '/notifications') as Href);
      };

      sub = Notifications.addNotificationResponseReceivedListener(route);

      // Cold start: the tap that launched the app happened before this listener existed.
      const last = await Notifications.getLastNotificationResponseAsync();
      if (last && !cancelled) route(last);
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [router, session]);

  if (loading) return null;
  return <>{children}</>;
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    'Satoshi-Regular': require('../../assets/fonts/Satoshi-Regular.ttf'),
    'Satoshi-Medium': require('../../assets/fonts/Satoshi-Medium.ttf'),
    'Satoshi-Bold': require('../../assets/fonts/Satoshi-Bold.ttf'),
  });

  useEffect(() => {
    if (fontsLoaded) void SplashScreen.hideAsync();
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <AnimatedSplash />
      <Gate>
        <Stack
          screenOptions={{
            headerShadowVisible: false,
            headerStyle: { backgroundColor: '#fff' },
            headerTintColor: colors.text,
            headerTitleStyle: { fontFamily: fonts.bold, fontSize: 17 },
            headerRight: () => <AlertsButton />,
          }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
          <Stack.Screen name="task/[id]" options={{ title: 'Task' }} />
          <Stack.Screen
            name="notifications"
            options={{ title: 'Alerts', headerRight: () => null }}
          />
          <Stack.Screen name="leave" options={{ title: 'Leave' }} />
          <Stack.Screen name="documents" options={{ title: 'Documents' }} />
          <Stack.Screen name="vault" options={{ title: 'Access Vault' }} />
          <Stack.Screen name="feature/[key]" options={{ headerShown: false }} />
          <Stack.Screen name="attendance-tray" options={{ headerShown: false }} />
          <Stack.Screen name="attendance-sheet" options={{ headerShown: false }} />
          <Stack.Screen name="reports" options={{ headerShown: false }} />
          <Stack.Screen name="compliance" options={{ headerShown: false }} />
          <Stack.Screen name="roster" options={{ headerShown: false }} />
          <Stack.Screen name="kanban" options={{ headerShown: false }} />
          <Stack.Screen name="mis-tracker" options={{ headerShown: false }} />
          <Stack.Screen name="form-builder" options={{ headerShown: false }} />
          <Stack.Screen name="payroll" options={{ headerShown: false }} />
        </Stack>
      </Gate>
    </AuthProvider>
  );
}
