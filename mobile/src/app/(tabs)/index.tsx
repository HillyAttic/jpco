import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SidebarButton } from '@/components/sidebar';
import { Badge, Card, Row, Screen, SectionHeader, StatCard, T } from '@/components/ui';
import { useSession } from '@/contexts/auth';
import { useAccess } from '@/hooks/use-access';
import { useAttendance } from '@/hooks/use-attendance';
import { FEATURES, SECTION_LABELS, type FeatureSection } from '@/lib/access';
import { api } from '@/lib/api';
import { fmtDate, fmtDuration, fmtTime } from '@/lib/format';
import { colors, fonts } from '@/lib/theme';
import type { SalarySlip, Task } from '@/lib/types';

type Tile = {
  href: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  color: string;
};

const SECTION_TINTS: Record<FeatureSection, { tint: string; color: string }> = {
  main: { tint: colors.blueSoft, color: colors.blue },
  management: { tint: colors.successSoft, color: colors.success },
  admin: { tint: colors.dangerSoft, color: colors.danger },
};

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function Home() {
  const router = useRouter();
  const { session } = useSession();
  const { can } = useAccess();
  const { status, refresh } = useAttendance();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [unread, setUnread] = useState(0);
  const [docsAvailable, setDocsAvailable] = useState(false);
  const [misAccess, setMisAccess] = useState(false);

  const load = useCallback(async () => {
    if (!session) return;
    const uid = session.user.uid;
    const [taskList, notifications, slips, letters, mis] = await Promise.all([
      api.get<Task[]>('/api/tasks?limit=200').catch(() => [] as Task[]),
      api
        .get<{ unreadCount: number }>(`/api/notifications?userId=${uid}&count=1`)
        .catch(() => ({ unreadCount: 0 })),
      api.get<SalarySlip[]>('/api/payroll/slips').catch(() => [] as SalarySlip[]),
      api.get<unknown[]>('/api/relieving-letters').catch(() => [] as unknown[]),
      api.get<{ data?: { hasSheetAccess?: boolean } }>('/api/mis-config').catch(() => null),
    ]);
    setTasks(Array.isArray(taskList) ? taskList : []);
    setUnread(notifications.unreadCount ?? 0);
    setDocsAvailable(
      (Array.isArray(slips) && slips.length > 0) || (Array.isArray(letters) && letters.length > 0)
    );
    setMisAccess(Boolean(mis?.data?.hasSheetAccess));
  }, [session]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      void load();
    }, [refresh, load])
  );

  const name =
    session?.profile?.displayName || session?.user.displayName || session?.user.email || 'there';
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const open = tasks
    .filter((task) => task.status !== 'completed')
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  const done = tasks.length - open.length;

  const groups: { section: FeatureSection; items: Tile[] }[] = (
    ['main', 'management', 'admin'] as FeatureSection[]
  )
    .map((section) => ({
      section,
      items: Object.values(FEATURES)
        .filter((feature) => {
          if (feature.section !== section || feature.home === false) return false;
          if (!can(feature.key)) return false;
          if (feature.key === 'misTracker') return misAccess;
          return true;
        })
        .map((feature) => ({
          href: feature.href,
          label: feature.title,
          icon: feature.icon,
          ...SECTION_TINTS[section],
        })),
    }))
    .filter((group) => group.items.length > 0);

  if (docsAvailable) {
    const management = groups.find((group) => group.section === 'management');
    management?.items.push({
      href: '/documents',
      label: 'Documents',
      icon: 'folder-open-outline',
      ...SECTION_TINTS.management,
    });
  }

  const header = (
    <View style={styles.top}>
      <SidebarButton />
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="label">
          {greeting()} · {fmtDate(new Date())}
        </T>
        <T variant="title" numberOfLines={1}>
          {name.split(' ')[0]}
        </T>
      </View>
      <Pressable
        onPress={() => router.push('/notifications')}
        style={styles.iconButton}
        accessibilityLabel="Alerts">
        <Ionicons name="notifications-outline" size={21} color={colors.text} />
        {unread > 0 ? <View style={styles.dot} /> : null}
      </Pressable>
      <Pressable
        onPress={() => router.push('/profile')}
        style={styles.avatar}
        accessibilityLabel="Profile">
        <T style={styles.avatarText}>{initials}</T>
      </Pressable>
    </View>
  );

  return (
    <Screen header={header}>
      <View style={styles.hero}>
        <View style={styles.heroCircleA} />
        <View style={styles.heroCircleB} />

        <T style={styles.heroLabel}>TODAY · ATTENDANCE</T>
        <T variant="hero">
          {status?.isClockedIn ? fmtDuration(status.elapsedTime) : 'Off duty'}
        </T>
        <T style={styles.heroSub}>
          {status?.isClockedIn
            ? status.isOnBreak
              ? `On break since ${fmtTime(status.breakStartTime)}`
              : `Clocked in at ${fmtTime(status.clockInTime)}`
            : 'You are not clocked in yet.'}
        </T>

        <Pressable
          onPress={() => router.push('/attendance')}
          style={({ pressed }) => [styles.heroButton, pressed && { opacity: 0.85 }]}>
          <T style={styles.heroButtonText}>
            {status?.isClockedIn ? 'View attendance' : 'Clock in now'}
          </T>
          <Ionicons name="arrow-forward" size={16} color={colors.brand} />
        </Pressable>
      </View>

      <Row style={{ gap: 10, alignItems: 'stretch' }}>
        <StatCard
          title="Open tasks"
          value={open.length}
          icon={<Ionicons name="checkbox-outline" size={17} color={colors.blue} />}
          tint={colors.blueSoft}
          iconColor={colors.text}
        />
        <StatCard
          title="Alerts"
          value={unread}
          icon={<Ionicons name="notifications-outline" size={17} color={colors.warning} />}
          tint={colors.warningSoft}
          iconColor={colors.text}
        />
        <StatCard
          title="Done"
          value={done}
          icon={<Ionicons name="checkmark-done-outline" size={17} color={colors.success} />}
          tint={colors.successSoft}
          iconColor={colors.text}
        />
      </Row>

      {groups.map((group) => (
        <View key={group.section}>
          <SectionHeader title={SECTION_LABELS[group.section]} />
          <View style={styles.tiles}>
            {group.items.map((tile) => (
              <Pressable
                key={`${group.section}-${tile.href}`}
                onPress={() => router.push(tile.href as Href)}
                style={({ pressed }) => [
                  styles.tile,
                  pressed && { opacity: 0.75, transform: [{ scale: 0.98 }] },
                ]}>
                <View style={[styles.tileIcon, { backgroundColor: tile.tint }]}>
                  <Ionicons name={tile.icon} size={20} color={tile.color} />
                </View>
                <T style={styles.tileLabel} numberOfLines={1}>
                  {tile.label}
                </T>
              </Pressable>
            ))}
          </View>
        </View>
      ))}

      <SectionHeader
        title="Up next"
        action={
          <Pressable hitSlop={8} onPress={() => router.push('/tasks')}>
            <T style={styles.seeAll}>See all</T>
          </Pressable>
        }
      />
      <Card style={{ paddingVertical: 4, paddingHorizontal: 0, gap: 0 }}>
        {open.length === 0 ? (
          <T variant="muted" style={{ padding: 16 }}>
            No open tasks. You're all caught up.
          </T>
        ) : (
          open.slice(0, 3).map((task, index) => (
            <Pressable
              key={task.id}
              onPress={() => router.push(`/task/${task.id}`)}
              style={({ pressed }) => [
                styles.taskRow,
                index > 0 && styles.taskRowBorder,
                pressed && { backgroundColor: '#FAFBFC' },
              ]}>
                <View style={styles.taskCheck}>
                  <Ionicons name="ellipse-outline" size={20} color={colors.faint} />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <T numberOfLines={1} style={styles.taskTitle}>
                    {task.title}
                  </T>
                  <Row>
                    <Badge
                      label={task.priority}
                      tone={
                        task.priority === 'urgent'
                          ? 'danger'
                          : task.priority === 'high'
                            ? 'warning'
                            : 'brand'
                      }
                    />
                    <T variant="muted" style={{ fontSize: 12 }}>
                      Due {fmtDate(task.dueDate)}
                    </T>
                  </Row>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.faint} />
            </Pressable>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    position: 'absolute',
    top: 10,
    right: 11,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.danger,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontFamily: fonts.bold, fontSize: 14 },
  hero: {
    backgroundColor: colors.brand,
    borderRadius: 20,
    padding: 20,
    gap: 6,
    overflow: 'hidden',
    shadowColor: colors.brand,
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  heroCircleA: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: 'rgba(255,255,255,0.08)',
    top: -80,
    right: -50,
  },
  heroCircleB: {
    position: 'absolute',
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(255,255,255,0.07)',
    bottom: -70,
    left: -30,
  },
  heroLabel: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 11,
    fontFamily: fonts.medium,
    letterSpacing: 1,
  },
  heroSub: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontFamily: fonts.regular },
  heroButton: {
    marginTop: 10,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  heroButtonText: { color: colors.brand, fontFamily: fonts.medium, fontSize: 14 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  tileIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: { flex: 1, fontFamily: fonts.medium, fontSize: 13.5, color: colors.text },
  seeAll: { color: colors.brand, fontFamily: fonts.medium, fontSize: 13 },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  taskRowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  taskCheck: { width: 22, alignItems: 'center' },
  taskTitle: { fontFamily: fonts.medium, fontSize: 14.5, color: colors.text },
});
