import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AlertsButton } from '@/components/alerts-button';
import { Button, Card, Empty, Loader, Row, Screen, ScreenHeader, T } from '@/components/ui';
import { useAccess } from '@/hooks/use-access';
import { api } from '@/lib/api';
import { shareCsv, type CsvCell } from '@/lib/export';
import { sharePdf } from '@/lib/pdf';
import { colors, fonts } from '@/lib/theme';

type DayStatus =
  | 'present'
  | 'absent'
  | 'approved-leave'
  | 'unapproved-leave'
  | 'half-day'
  | 'holiday'
  | 'pending'
  | 'wfh';

interface RosterDay {
  day: number;
  status: DayStatus;
  hours: number;
  leaveType?: string;
}

interface RosterStats {
  present: number;
  absent: number;
  approvedLeave: number;
  unapprovedLeave: number;
  unapprovedWfh: number;
  halfDay: number;
  wfh: number;
  holiday: number;
  totalHours: number;
}

interface RosterEmployee {
  id: string;
  name: string;
  email: string;
  days: RosterDay[];
  stats: RosterStats;
}

interface RawEmployee {
  id?: string;
  employeeId: string;
  name: string;
  email: string;
  role?: string;
  status?: string;
}

interface RawRecord {
  employeeId: string;
  clockIn: string;
  totalHours?: number;
}

interface RawLeave {
  employeeId: string;
  startDate: string;
  endDate: string;
  status: string;
  leaveType?: string;
  leaveTypeId?: string;
  halfDay?: boolean;
}

interface RawHoliday {
  date: string;
  appliesTo?: string[] | string;
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const DAY_SOLID: Record<DayStatus, string> = {
  present: '#22C55E',
  absent: '#EF4444',
  'approved-leave': '#A855F7',
  'unapproved-leave': '#EF4444',
  'half-day': '#F97316',
  holiday: '#3B82F6',
  pending: '#D1D5DB',
  wfh: '#111928',
};

const DAY_SOFT: Record<DayStatus, string> = {
  present: '#DCFCE7',
  absent: '#FEE2E2',
  'approved-leave': '#F3E8FF',
  'unapproved-leave': '#FEE2E2',
  'half-day': '#FFEDD5',
  holiday: '#DBEAFE',
  pending: '#F3F4F6',
  wfh: '#E5E7EB',
};

const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const isoKey = (value: string) => String(value).slice(0, 10);

function statusLabel(status: DayStatus, leaveType?: string) {
  switch (status) {
    case 'approved-leave':
      return 'Leave';
    case 'unapproved-leave':
      return leaveType === 'wfh' ? 'Unapproved WFH' : 'Unapproved Leave';
    case 'half-day':
      return 'Half Day';
    case 'wfh':
      return 'WFH';
    case 'holiday':
      return 'Holiday';
    case 'present':
      return 'Present';
    case 'absent':
      return 'Absent';
    default:
      return 'Pending';
  }
}

function buildRoster(
  employees: RawEmployee[],
  records: RawRecord[],
  leaves: RawLeave[],
  holidays: RawHoliday[],
  year: number,
  month: number
): RosterEmployee[] {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = new Date();

  const globalHolidays = new Set<string>();
  const scopedHolidays = new Map<string, Set<string>>();
  holidays.forEach((holiday) => {
    if (!holiday.date) return;
    const date = new Date(holiday.date);
    if (Number.isNaN(date.getTime())) return;
    const key = dateKey(date);
    if (Array.isArray(holiday.appliesTo)) {
      const covered = scopedHolidays.get(key) ?? new Set<string>();
      holiday.appliesTo.forEach((id) => covered.add(id));
      scopedHolidays.set(key, covered);
    } else {
      globalHolidays.add(key);
    }
  });

  // Index once so the day loop stays cheap.
  const attendanceByKey = new Map<string, RawRecord>();
  records.forEach((record) => {
    const date = new Date(record.clockIn);
    if (!Number.isNaN(date.getTime())) {
      attendanceByKey.set(`${record.employeeId}|${dateKey(date)}`, record);
    }
  });

  const leavesByEmployee = new Map<string, RawLeave[]>();
  leaves.forEach((leave) => {
    const list = leavesByEmployee.get(leave.employeeId) ?? [];
    list.push(leave);
    leavesByEmployee.set(leave.employeeId, list);
  });

  return employees
    .filter((employee) => employee.status !== 'resigned')
    .map((employee) => {
      const id = employee.id ?? employee.employeeId;
      const stats: RosterStats = {
        present: 0,
        absent: 0,
        approvedLeave: 0,
        unapprovedLeave: 0,
        unapprovedWfh: 0,
        halfDay: 0,
        wfh: 0,
        holiday: 0,
        totalHours: 0,
      };
      const days: RosterDay[] = [];

      for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(year, month, day);
        const key = dateKey(date);
        const isSunday = date.getDay() === 0;
        const isHoliday = globalHolidays.has(key) || scopedHolidays.get(key)?.has(id) === true;

        const attendance = attendanceByKey.get(`${id}|${key}`);
        const dayLeaves = (leavesByEmployee.get(id) ?? []).filter(
          (leave) => isoKey(leave.startDate) <= key && isoKey(leave.endDate) >= key
        );
        const approved = dayLeaves.find((leave) => leave.status === 'approved');
        const pending = dayLeaves.find((leave) => leave.status === 'pending');

        let status: DayStatus = 'pending';
        let hours = 0;
        let leaveType: string | undefined;

        if (approved) {
          const type = approved.leaveType ?? approved.leaveTypeId;
          if (type === 'wfh') {
            status = 'wfh';
            stats.wfh++;
          } else if (type === 'half-day' || approved.halfDay) {
            status = 'half-day';
            stats.halfDay++;
          } else {
            status = 'approved-leave';
            stats.approvedLeave++;
          }
          leaveType = type;
        } else if (pending) {
          leaveType = pending.leaveType ?? pending.leaveTypeId;
          status = 'unapproved-leave';
          if (leaveType === 'wfh') stats.unapprovedWfh++;
          else stats.unapprovedLeave++;
        } else if (attendance) {
          status = 'present';
          hours = attendance.totalHours ?? 0;
          stats.present++;
          stats.totalHours += hours;
        } else if (isSunday || isHoliday) {
          status = 'holiday';
          stats.holiday++;
        } else if (date < today) {
          status = 'absent';
          stats.absent++;
        }

        days.push({ day, status, hours, leaveType });
      }

      return { id, name: employee.name, email: employee.email, days, stats };
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
}

export default function AttendanceSheet() {
  const { can } = useAccess();
  const allowed = can('attendanceSheet');

  const [month, setMonth] = useState(new Date().getMonth());
  const [year, setYear] = useState(new Date().getFullYear());
  const [employees, setEmployees] = useState<RawEmployee[]>([]);
  const [records, setRecords] = useState<RawRecord[]>([]);
  const [leaves, setLeaves] = useState<RawLeave[]>([]);
  const [holidays, setHolidays] = useState<RawHoliday[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!allowed) {
      setLoading(false);
      return;
    }
    try {
      setError(null);
      const start = new Date(year, month, 1);
      const end = new Date(year, month + 1, 0);
      end.setHours(23, 59, 59, 999);
      const range = `startDate=${start.toISOString()}&endDate=${end.toISOString()}`;

      const [employeesRes, recordsRes, leavesRes, holidaysRes] = await Promise.all([
        api.get<{ data: RawEmployee[] }>('/api/employees').catch(() => ({ data: [] })),
        api.get<RawRecord[]>(`/api/attendance/records?${range}`).catch(() => []),
        api.get<RawLeave[]>(`/api/leave-requests?${range}&includeAll=true`).catch(() => []),
        api.get<RawHoliday[]>('/api/holidays').catch(() => []),
      ]);

      setEmployees(Array.isArray(employeesRes.data) ? employeesRes.data : []);
      setRecords(Array.isArray(recordsRes) ? recordsRes : []);
      setLeaves(Array.isArray(leavesRes) ? leavesRes : []);
      setHolidays(Array.isArray(holidaysRes) ? holidaysRes : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load attendance sheet');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [allowed, month, year]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const roster = useMemo(
    () => buildRoster(employees, records, leaves, holidays, year, month),
    [employees, records, leaves, holidays, year, month]
  );

  const selected = selectedId ? roster.find((employee) => employee.id === selectedId) ?? null : null;

  const goToMonth = (delta: number) => {
    const next = new Date(year, month + delta, 1);
    setMonth(next.getMonth());
    setYear(next.getFullYear());
  };

  const goToToday = () => {
    const now = new Date();
    setMonth(now.getMonth());
    setYear(now.getFullYear());
  };

  const exportCsv = async () => {
    const dayCount = roster[0]?.days.length ?? 0;
    const header: CsvCell[] = [
      'Employee',
      'Email',
      ...Array.from({ length: dayCount }, (_, index) => String(index + 1)),
      'Present',
      'Absent',
      'Approved Leave',
      'Half Day',
      'WFH',
      'Unapproved Leave',
      'Unapproved WFH',
      'Holiday',
      'Total Hours',
    ];
    const rows: CsvCell[][] = [
      header,
      ...roster.map((employee) => [
        employee.name,
        employee.email,
        ...employee.days.map((day) => statusLabel(day.status, day.leaveType)),
        employee.stats.present,
        employee.stats.absent,
        employee.stats.approvedLeave,
        employee.stats.halfDay,
        employee.stats.wfh,
        employee.stats.unapprovedLeave,
        employee.stats.unapprovedWfh,
        employee.stats.holiday,
        employee.stats.totalHours.toFixed(1),
      ]),
    ];
    try {
      await shareCsv(`attendance-sheet-${year}-${pad(month + 1)}.csv`, rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export CSV');
    }
  };

  const exportPdf = async () => {
    const esc = (value: string) =>
      value.replace(/[&<>"]/g, (char) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char
      );
    const dayCount = roster[0]?.days.length ?? 0;
    const head = ['Employee', ...Array.from({ length: dayCount }, (_, i) => String(i + 1)), 'Stats']
      .map((label) => `<th>${label}</th>`)
      .join('');
    const body = roster
      .map(
        (employee) => `<tr><td class="name">${esc(employee.name)}<br/><span>${esc(
          employee.email
        )}</span></td>${employee.days
          .map((day) => `<td style="background:${DAY_SOLID[day.status]}"></td>`)
          .join('')}<td class="stats">P:${employee.stats.present} A:${employee.stats.absent} AL:${
          employee.stats.approvedLeave
        } HD:${employee.stats.halfDay} WFH:${employee.stats.wfh} UL:${
          employee.stats.unapprovedLeave
        } UWFH:${employee.stats.unapprovedWfh} H:${employee.stats.holiday} Hrs:${employee.stats.totalHours.toFixed(
          1
        )}</td></tr>`
      )
      .join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"/><style>
      @page{size:A4 landscape;margin:8mm}
      body{font-family:Helvetica,Arial,sans-serif;font-size:8px;color:#111}
      h2{margin:0 0 8px;font-size:14px}
      table{border-collapse:collapse;width:100%}
      th,td{border:1px solid #ddd;padding:2px;text-align:center}
      th{background:#f3f4f6}
      .name{text-align:left;white-space:nowrap}
      .name span{color:#6b7280;font-size:6px}
      .stats{text-align:left;white-space:nowrap;font-size:6px}
    </style></head><body><h2>Attendance Sheet — ${MONTHS[month]} ${year}</h2>
    <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`;
    try {
      await sharePdf(html);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export PDF');
    }
  };

  const chooseExport = () =>
    Alert.alert('Export attendance sheet', 'Choose a format', [
      { text: 'CSV (opens in Excel)', onPress: () => void exportCsv() },
      { text: 'PDF', onPress: () => void exportPdf() },
      { text: 'Cancel', style: 'cancel' },
    ]);

  if (!allowed) {
    return (
      <Screen header={<ScreenHeader title="Attendance Sheet" right={<AlertsButton />} />}>
        <Empty message="Only managers and admins can view the attendance sheet." />
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <ScreenHeader
          title="Attendance Sheet"
          subtitle="Monthly attendance overview for all employees"
          right={<AlertsButton />}
        />
      }
      refresh={{
        refreshing,
        onRefresh: () => {
          setRefreshing(true);
          void load();
        },
      }}>
      <Card style={styles.monthCard}>
        <Pressable onPress={() => goToMonth(-1)} hitSlop={10} style={styles.monthArrow}>
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </Pressable>
        <View style={styles.monthCenter}>
          <T style={styles.monthTitle}>
            {MONTHS[month]} {year}
          </T>
          <Pressable onPress={goToToday} hitSlop={8}>
            <T style={styles.today}>Back to today</T>
          </Pressable>
        </View>
        <Pressable onPress={() => goToMonth(1)} hitSlop={10} style={styles.monthArrow}>
          <Ionicons name="chevron-forward" size={20} color={colors.text} />
        </Pressable>
      </Card>

      <Button title="Export sheet" variant="secondary" onPress={chooseExport} />

      <Card style={{ gap: 10 }}>
        <T variant="label">Legend</T>
        <View style={styles.legend}>
          <Legend status="present" label="Present" />
          <Legend status="absent" label="Absent" />
          <Legend status="approved-leave" label="Approved Leave" />
          <Legend status="half-day" label="Half Day" />
          <Legend status="unapproved-leave" label="Unapproved" />
          <Legend status="holiday" label="Sunday / Holiday" />
          <Legend status="wfh" label="WFH" />
          <Legend status="pending" label="Pending / Future" />
        </View>
      </Card>

      {error ? <T style={{ color: colors.danger, fontSize: 13 }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && !error && roster.length === 0 ? (
        <Empty message="No employees found for this month." />
      ) : null}

      {roster.map((employee) => (
        <Pressable key={employee.id} onPress={() => setSelectedId(employee.id)}>
          {({ pressed }) => (
            <Card style={[styles.employeeCard, pressed && { opacity: 0.8 }]}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T style={styles.name} numberOfLines={1}>
                    {employee.name}
                  </T>
                  <T variant="muted" style={{ fontSize: 12 }} numberOfLines={1}>
                    {employee.email}
                  </T>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.faint} />
              </Row>

              <View style={styles.strip}>
                {employee.days.map((day) => (
                  <View
                    key={day.day}
                    style={[styles.stripCell, { backgroundColor: DAY_SOLID[day.status] }]}
                  />
                ))}
              </View>

              <View style={styles.stats}>
                <T style={styles.statGreen}>P: {employee.stats.present}</T>
                <T style={styles.statRed}>A: {employee.stats.absent}</T>
                <T style={styles.statGreen}>AL: {employee.stats.approvedLeave}</T>
                <T style={styles.statGreen}>HD: {employee.stats.halfDay}</T>
                <T style={styles.statText}>WFH: {employee.stats.wfh}</T>
                <T style={styles.statRed}>UL: {employee.stats.unapprovedLeave}</T>
                <T style={styles.statRed}>UWFH: {employee.stats.unapprovedWfh}</T>
                <T style={styles.statBlue}>H: {employee.stats.holiday}</T>
                <T style={styles.statMuted}>Hrs: {employee.stats.totalHours.toFixed(1)}</T>
              </View>
            </Card>
          )}
        </Pressable>
      ))}

      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedId(null)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <T variant="h2" numberOfLines={1}>
                  {selected?.name}
                </T>
                <T variant="muted" style={{ fontSize: 12 }} numberOfLines={1}>
                  {selected?.email}
                </T>
              </View>
              <Pressable onPress={() => setSelectedId(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            <Row style={styles.detailNav}>
              <Pressable onPress={() => goToMonth(-1)} hitSlop={10} style={styles.monthArrow}>
                <Ionicons name="chevron-back" size={18} color={colors.text} />
              </Pressable>
              <T style={styles.detailMonth}>
                {MONTHS[month]} {year}
              </T>
              <Pressable onPress={goToToday} hitSlop={8}>
                <T style={styles.today}>Today</T>
              </Pressable>
              <Pressable onPress={() => goToMonth(1)} hitSlop={10} style={styles.monthArrow}>
                <Ionicons name="chevron-forward" size={18} color={colors.text} />
              </Pressable>
            </Row>

            {loading || !selected ? (
              <Loader />
            ) : (
              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={styles.detailStats}>
                  <DetailStat value={selected.stats.present} label="Present" tint={colors.successSoft} color={colors.success} />
                  <DetailStat value={selected.stats.absent} label="Absent" tint={colors.dangerSoft} color={colors.danger} />
                  <DetailStat value={selected.stats.approvedLeave} label="Approved Leave" tint={colors.successSoft} color={colors.success} />
                  <DetailStat value={selected.stats.halfDay} label="Half Day" tint={colors.successSoft} color={colors.success} />
                  <DetailStat value={selected.stats.wfh} label="WFH" tint="#F3F4F6" color={colors.text} />
                  <DetailStat value={selected.stats.unapprovedLeave} label="Unapproved Leave" tint={colors.dangerSoft} color={colors.danger} />
                  <DetailStat value={selected.stats.unapprovedWfh} label="Unapproved WFH" tint={colors.dangerSoft} color={colors.danger} />
                  <DetailStat value={selected.stats.holiday} label="Holidays" tint={colors.blueSoft} color={colors.blue} />
                  <DetailStat value={selected.stats.totalHours.toFixed(1)} label="Total Hours" tint="#F3F4F6" color={colors.text} />
                </View>

                <View style={styles.calendar}>
                  {selected.days.map((day) => (
                    <View key={day.day} style={styles.calendarCell}>
                      <View style={[styles.calendarDay, { backgroundColor: DAY_SOFT[day.status] }]}>
                        <T style={styles.calendarNum}>{day.day}</T>
                        <T style={styles.calendarLabel} numberOfLines={2}>
                          {statusLabel(day.status, day.leaveType)}
                        </T>
                        {day.hours > 0 ? (
                          <T style={styles.calendarHours}>{day.hours.toFixed(1)}h</T>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function Legend({ status, label }: { status: DayStatus; label: string }) {
  return (
    <Row style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: DAY_SOLID[status] }]} />
      <T variant="muted" style={{ fontSize: 12 }}>
        {label}
      </T>
    </Row>
  );
}

function DetailStat({
  value,
  label,
  tint,
  color,
}: {
  value: number | string;
  label: string;
  tint: string;
  color: string;
}) {
  return (
    <View style={[styles.detailStat, { backgroundColor: tint }]}>
      <T style={[styles.detailStatValue, { color }]}>{value}</T>
      <T variant="muted" style={{ fontSize: 11 }} numberOfLines={2}>
        {label}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  monthCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  monthArrow: { padding: 6 },
  monthCenter: { flex: 1, alignItems: 'center', gap: 2 },
  monthTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  today: { color: colors.brand, fontFamily: fonts.medium, fontSize: 12 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, rowGap: 8 },
  legendItem: { gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 3 },
  employeeCard: { gap: 12 },
  name: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  strip: { flexDirection: 'row', gap: 1 },
  stripCell: { flex: 1, height: 16, borderRadius: 2 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 4 },
  statGreen: { fontSize: 11.5, fontFamily: fonts.medium, color: colors.success },
  statRed: { fontSize: 11.5, fontFamily: fonts.medium, color: colors.danger },
  statBlue: { fontSize: 11.5, fontFamily: fonts.medium, color: colors.blue },
  statText: { fontSize: 11.5, fontFamily: fonts.medium, color: colors.text },
  statMuted: { fontSize: 11.5, fontFamily: fonts.medium, color: colors.muted },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 24, 40, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  sheet: {
    width: '100%',
    maxHeight: '88%',
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 16,
    gap: 14,
  },
  detailNav: { justifyContent: 'space-between', gap: 8 },
  detailMonth: { flex: 1, textAlign: 'center', fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  detailStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  detailStat: {
    width: '31%',
    borderRadius: 10,
    padding: 10,
    gap: 2,
    flexGrow: 1,
  },
  detailStatValue: { fontFamily: fonts.bold, fontSize: 18 },
  calendar: { flexDirection: 'row', flexWrap: 'wrap' },
  calendarCell: { width: '14.28%', padding: 2 },
  calendarDay: {
    borderRadius: 8,
    padding: 4,
    minHeight: 56,
    gap: 1,
  },
  calendarNum: { fontFamily: fonts.medium, fontSize: 12, color: colors.text },
  calendarLabel: { fontSize: 8.5, fontFamily: fonts.regular, color: colors.text2 },
  calendarHours: { fontSize: 8.5, fontFamily: fonts.regular, color: colors.muted },
});
