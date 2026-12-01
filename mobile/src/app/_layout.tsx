import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';

import { AuthProvider, useSession } from '@/contexts/auth';
import { AlertsButton } from '@/components/alerts-button';
import { isExpoGo, registerPushToken } from '@/lib/push';
import { colors, fonts } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

function Gate({ children }: { children: ReactNode }) {
  const { session, loading } = useSession();
  const segments = useSegments();
  const router = useRouter();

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
      sub = Notifications.addNotificationResponseReceivedListener((response) => {
        if (!session) return;
        const data = response.notification.request.content.data as { taskId?: string } | undefined;
        if (data?.taskId) router.push(`/task/${data.taskId}`);
        else router.push('/notifications');
      });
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
          <Stack.Screen name="kanban" options={{ headerShown: false }} />
          <Stack.Screen name="mis-tracker" options={{ headerShown: false }} />
          <Stack.Screen name="form-builder" options={{ headerShown: false }} />
          <Stack.Screen name="payroll" options={{ headerShown: false }} />
        </Stack>
      </Gate>
    </AuthProvider>
  );
}
