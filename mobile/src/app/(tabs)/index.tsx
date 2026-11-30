import Ionicons from '@expo/vector-icons/Ionicons';
import { Link, useFocusEffect, type Href } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge, Card, Row, Screen, T } from '@/components/ui';
import { useSession } from '@/contexts/auth';
import { useAttendance } from '@/hooks/use-attendance';
import { fmtDuration, fmtTime } from '@/lib/format';
import { colors } from '@/lib/theme';

export default function Home() {
  const { session } = useSession();
  const { status, refresh } = useAttendance();

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const name =
    session?.profile?.displayName || session?.user.displayName || session?.user.email || 'there';

  const links: { href: Href; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { href: '/tasks', label: 'Tasks', icon: 'checkbox-outline' },
    { href: '/clients', label: 'Clients', icon: 'business-outline' },
    { href: '/leave', label: 'Leave', icon: 'calendar-outline' },
    { href: '/documents', label: 'Documents', icon: 'document-text-outline' },
    { href: '/vault', label: 'Access Vault', icon: 'key-outline' },
  ];
  if (session?.role === 'admin' || session?.role === 'manager') {
    links.push({ href: '/team', label: 'Team', icon: 'people-outline' });
  }

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <T variant="title">Hello, {name.split(' ')[0]}</T>
        <Row>
          <Badge label={session?.role ?? 'employee'} tone="brand" />
          <T variant="muted">{session?.user.email}</T>
        </Row>
      </View>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T variant="h2">Attendance</T>
          {status ? (
            <Badge
              label={status.isClockedIn ? (status.isOnBreak ? 'On break' : 'Clocked in') : 'Not clocked in'}
              tone={status.isClockedIn ? (status.isOnBreak ? 'warning' : 'success') : 'muted'}
            />
          ) : null}
        </Row>
        {status?.isClockedIn ? (
          <>
            <T variant="muted">
              Since {fmtTime(status.clockInTime)} · {fmtDuration(status.elapsedTime)} worked
            </T>
            <Link href="/attendance" asChild>
              <Pressable style={styles.cta}>
                <T style={{ color: colors.brand, fontWeight: '600' }}>Open attendance</T>
              </Pressable>
            </Link>
          </>
        ) : (
          <T variant="muted">Clock in from the Attendance tab to start your day.</T>
        )}
      </Card>

      <Card style={{ paddingVertical: 4 }}>
        {links.map((link, i) => (
          <Link key={link.href as string} href={link.href} asChild>
            <Pressable style={[styles.row, i > 0 && styles.rowBorder]}>
              <View style={styles.iconWrap}>
                <Ionicons name={link.icon} size={18} color={colors.brand} />
              </View>
              <T style={{ flex: 1, fontWeight: '600' }}>{link.label}</T>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          </Link>
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cta: { paddingTop: 4 },
});
