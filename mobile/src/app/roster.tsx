import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertsButton } from '@/components/alerts-button';
import { Card, Empty, Loader, Row, Screen, ScreenHeader, T } from '@/components/ui';
import { useAccess } from '@/hooks/use-access';
import { api } from '@/lib/api';
import { colors, fonts, shadow } from '@/lib/theme';

interface Activity {
  id?: string;
  taskType?: 'single' | 'multi';
  clientName?: string;
  activityName?: string;
  taskDetail?: string;
  startDate?: string;
  endDate?: string;
  startDay: number;
  endDay: number;
  notes?: string;
}

interface EmployeeRow {
  userId: string;
  userName: string;
  activities: Activity[];
}

interface MonthlyView {
  month: number;
  year: number;
  employees: EmployeeRow[];
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const CELL = 34;
const NAME_WIDTH = 118;

function activityColor(activity: Activity) {
  if (activity.taskDetail?.startsWith('OFF:')) return '#A855F7';
  const start = activity.startDate ? new Date(activity.startDate) : null;
  const end = activity.endDate ? new Date(activity.endDate) : null;
  const hours =
    start && end && !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())
      ? (end.getTime() - start.getTime()) / 36e5
      : undefined;
  if (!hours) return '#34D399';
  return hours < 8 ? '#FBBF24' : '#EA580C';
}

const activityLabel = (activity: Activity) =>
  activity.activityName || activity.clientName || activity.taskDetail || 'Task';

export default function Roster() {
  const insets = useSafeAreaInsets();
  const { isManager } = useAccess();
  const today = new Date();
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [year, setYear] = useState(today.getFullYear());
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ employee: EmployeeRow; day: number } | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const view = await api.get<MonthlyView>(
        `/api/roster/monthly-view?month=${month}&year=${year}`
      );
      setEmployees(Array.isArray(view?.employees) ? view.employees : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load roster');
      setEmployees([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [month, year]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const daysInMonth = new Date(year, month, 0).getDate();
  const days = useMemo(
    () => Array.from({ length: daysInMonth }, (_, i) => i + 1),
    [daysInMonth]
  );

  const activitiesOn = (employee: EmployeeRow, day: number) =>
    employee.activities.filter((activity) => day >= activity.startDay && day <= activity.endDay);

  const shiftMonth = (delta: number) => {
    const next = new Date(year, month - 1 + delta, 1);
    setMonth(next.getMonth() + 1);
    setYear(next.getFullYear());
  };

  const selectedActivities = selected
    ? activitiesOn(selected.employee, selected.day)
    : [];

  if (!isManager) {
    return (
      <Screen header={<ScreenHeader title="View Roster" right={<AlertsButton />} />}>
        <Empty message="Only managers and admins can view the roster." />
      </Screen>
    );
  }

  return (
    <Screen
      header={<ScreenHeader title="View Roster" subtitle="Organization-wide roster view" right={<AlertsButton />} />}
      refresh={{
        refreshing,
        onRefresh: () => {
          setRefreshing(true);
          void load();
        },
      }}>
      <Card style={{ paddingHorizontal: 8, paddingVertical: 8, gap: 6 }}>
        <Row style={styles.monthBar}>
          <Pressable hitSlop={8} onPress={() => shiftMonth(-1)} style={styles.monthButton}>
            <Ionicons name="chevron-back" size={18} color={colors.text2} />
          </Pressable>
          <Pressable
            hitSlop={6}
            onPress={() => {
              const now = new Date();
              setMonth(now.getMonth() + 1);
              setYear(now.getFullYear());
            }}>
            <T variant="h2">
              {MONTHS[month - 1]} {year}
            </T>
          </Pressable>
          <Pressable hitSlop={8} onPress={() => shiftMonth(1)} style={styles.monthButton}>
            <Ionicons name="chevron-forward" size={18} color={colors.text2} />
          </Pressable>
        </Row>

        {error ? <T style={{ color: colors.danger, fontSize: 13 }}>{error}</T> : null}
        {loading ? <Loader /> : null}
        {!loading && employees.length === 0 ? (
          <Empty message="No roster entries for this month." />
        ) : null}

        {employees.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View>
              <View style={styles.gridRow}>
                <View style={styles.nameCell}>
                  <T style={styles.headerText}>EMP NAME</T>
                </View>
                {days.map((day) => (
                  <View key={day} style={styles.headerDayCell}>
                    <T style={styles.headerText}>{day}</T>
                  </View>
                ))}
              </View>

              {employees.map((employee) => (
                <View key={employee.userId} style={styles.gridRow}>
                  <View style={styles.nameCell}>
                    <T numberOfLines={1} style={styles.nameText}>
                      {employee.userName || 'Employee'}
                    </T>
                  </View>
                  {days.map((day) => {
                    const activities = activitiesOn(employee, day);
                    const color = activities.length
                      ? activityColor(
                          activities.find(
                            (a) => !a.taskDetail?.startsWith('OFF:')
                          ) ?? activities[0]
                        )
                      : '#34D399';
                    return (
                      <Pressable
                        key={day}
                        onPress={() => setSelected({ employee, day })}
                        style={[styles.dayCell, { backgroundColor: color }]}
                      />
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        ) : null}

        <Row style={styles.legend}>
          <Legend color="#34D399" text="No task" />
          <Legend color="#FBBF24" text="< 8h" />
          <Legend color="#EA580C" text="8h+" />
          <Legend color="#A855F7" text="Leave" />
        </Row>
      </Card>

      <Modal
        visible={selected !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}>
        <View style={styles.modal}>
          <Pressable style={styles.backdrop} onPress={() => setSelected(null)} />
          <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
            <View style={styles.grabber} />
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="h2">{selected?.employee.userName ?? 'Employee'}</T>
                <T variant="muted">
                  {selected ? `${selected.day} ${MONTHS[month - 1]} ${year}` : ''}
                </T>
              </View>
              <Pressable hitSlop={10} onPress={() => setSelected(null)}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 8 }}>
              {selectedActivities.length === 0 ? (
                <Empty message="No task assigned for this day." />
              ) : (
                selectedActivities.map((activity, index) => (
                  <View key={activity.id ?? index} style={styles.activityRow}>
                    <View
                      style={[styles.activityBar, { backgroundColor: activityColor(activity) }]}
                    />
                    <View style={{ flex: 1, gap: 2 }}>
                      <T style={styles.activityTitle} numberOfLines={2}>
                        {activityLabel(activity)}
                      </T>
                      <T variant="muted" style={{ fontSize: 12 }} numberOfLines={1}>
                        {[
                          activity.taskType === 'multi'
                            ? `${new Date(activity.startDate ?? '').getDate()} – ${new Date(
                                activity.endDate ?? ''
                              ).getDate()}`
                            : null,
                          activity.clientName,
                        ]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </T>
                      {activity.notes ? (
                        <T variant="muted" style={{ fontSize: 12 }}>
                          {activity.notes}
                        </T>
                      ) : null}
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function Legend({ color, text }: { color: string; text: string }) {
  return (
    <Row style={{ alignItems: 'center', gap: 5 }}>
      <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: color }} />
      <T style={{ fontSize: 10, color: colors.muted }}>{text}</T>
    </Row>
  );
}

const styles = StyleSheet.create({
  monthBar: { justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 },
  monthButton: { padding: 6, borderRadius: 999, backgroundColor: colors.bg },
  gridRow: { flexDirection: 'row' },
  nameCell: {
    width: NAME_WIDTH,
    height: CELL,
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: '#fff',
  },
  nameText: { fontSize: 11, fontFamily: fonts.medium, color: colors.text },
  headerText: { fontSize: 9, fontFamily: fonts.medium, color: colors.muted },
  headerDayCell: {
    width: CELL,
    height: CELL,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  dayCell: {
    width: CELL,
    height: CELL,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#fff',
  },
  legend: { gap: 12, alignItems: 'center', justifyContent: 'center', paddingTop: 6, flexWrap: 'wrap' },
  modal: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(16, 24, 40, 0.45)' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 20,
    gap: 10,
    maxHeight: '88%',
    ...shadow,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bg,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  activityBar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  activityTitle: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.text },
});
