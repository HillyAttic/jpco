import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AlertsButton } from '@/components/alerts-button';
import { LocationMap } from '@/components/location-map';
import {
  Badge,
  Button,
  Card,
  Empty,
  Input,
  Loader,
  Row,
  Screen,
  ScreenHeader,
  Segmented,
  T,
} from '@/components/ui';
import { useAccess } from '@/hooks/use-access';
import { api } from '@/lib/api';
import { shareCsv } from '@/lib/export';
import { fmtDate, fmtDuration, fmtTime } from '@/lib/format';
import { colors, fonts } from '@/lib/theme';
import type { AttendanceRecord, Employee } from '@/lib/types';

interface TrayRecord extends AttendanceRecord {
  employeeName?: string;
  status?: string;
  location?: {
    clockIn?: { latitude: number; longitude: number };
    clockOut?: { latitude: number; longitude: number };
  };
}

interface Holiday {
  id: string;
  date: string;
  name?: string;
}

const RANGES = ['All', 'Today', '7 days', '30 days'];
const STATUSES = ['All', 'Active', 'Completed'];
const PAGE_SIZE = 20;

function rangeStart(range: string): string | undefined {
  const now = new Date();
  if (range === 'Today') {
    now.setHours(0, 0, 0, 0);
    return now.toISOString();
  }
  if (range === '7 days') {
    now.setDate(now.getDate() - 7);
    return now.toISOString();
  }
  if (range === '30 days') {
    now.setMonth(now.getMonth() - 1);
    return now.toISOString();
  }
  return undefined;
}

const employeeKey = (employee: Employee) =>
  (employee as any).id ?? employee.employeeId ?? employee.email;

const pad2 = (value: number) => String(value).padStart(2, '0');

/** ISO string → local `YYYY-MM-DDTHH:mm` for the edit inputs. */
const toInputValue = (value?: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(
    date.getHours()
  )}:${pad2(date.getMinutes())}`;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

export default function AttendanceTray() {
  const { can, uid, isAdmin } = useAccess();
  const allowed = can('attendanceTray');

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [records, setRecords] = useState<TrayRecord[]>([]);
  const [range, setRange] = useState('All');
  const [status, setStatus] = useState('All');
  const [employeeId, setEmployeeId] = useState('all');
  const [employeePickerOpen, setEmployeePickerOpen] = useState(false);
  const [employeeQuery, setEmployeeQuery] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editRecord, setEditRecord] = useState<TrayRecord | null>(null);
  const [editIn, setEditIn] = useState('');
  const [editOut, setEditOut] = useState('');
  const [editStatus, setEditStatus] = useState('active');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!allowed) {
      setLoading(false);
      return;
    }
    try {
      setError(null);
      const params = new URLSearchParams();
      const start = rangeStart(range);
      if (start) params.set('startDate', start);
      if (employeeId !== 'all') params.set('employeeId', employeeId);
      const qs = params.toString();

      const [empRes, data] = await Promise.all([
        api.get<{ data: Employee[] }>('/api/employees').catch(() => ({ data: [] as Employee[] })),
        api
          .get<TrayRecord[]>(`/api/attendance/records${qs ? `?${qs}` : ''}`)
          .catch(() => [] as TrayRecord[]),
      ]);
      setEmployees(Array.isArray(empRes.data) ? empRes.data : []);
      setRecords(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load attendance');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [allowed, range, employeeId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const nameFor = useCallback(
    (record: TrayRecord) => {
      const emp = employees.find((item) => employeeKey(item) === record.employeeId);
      return emp?.name || record.employeeName || record.employeeId;
    },
    [employees]
  );

  const selectedEmployeeName =
    employeeId === 'all'
      ? 'All Employees'
      : employees.find((employee) => employeeKey(employee) === employeeId)?.name ?? 'Employee';

  const employeeOptions = useMemo(() => {
    const query = employeeQuery.trim().toLowerCase();
    if (!query) return employees;
    return employees.filter((employee) =>
      `${employee.name} ${employee.email}`.toLowerCase().includes(query)
    );
  }, [employees, employeeQuery]);

  const filtered = useMemo(
    () =>
      records.filter((record) => {
        if (status === 'Active') return !record.clockOut;
        if (status === 'Completed') return Boolean(record.clockOut);
        return true;
      }),
    [records, status]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const pageItems = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const duration = (record: TrayRecord) => {
    if (!record.clockIn || !record.clockOut) return '—';
    const start = new Date(record.clockIn).getTime();
    const end = new Date(record.clockOut).getTime();
    return fmtDuration(Math.max(0, (end - start) / 1000));
  };

  const openEdit = (record: TrayRecord) => {
    setEditRecord(record);
    setEditIn(toInputValue(record.clockIn));
    setEditOut(toInputValue(record.clockOut));
    setEditStatus(record.status || (record.clockOut ? 'completed' : 'active'));
    setEditError(null);
  };

  const saveEdit = async () => {
    if (!editRecord) return;
    const clockIn = new Date(editIn);
    if (!editIn || Number.isNaN(clockIn.getTime())) {
      setEditError('Clock in must be a valid date/time.');
      return;
    }
    let clockOut: Date | null = null;
    if (editOut) {
      clockOut = new Date(editOut);
      if (Number.isNaN(clockOut.getTime())) {
        setEditError('Clock out must be a valid date/time.');
        return;
      }
      if (clockOut < clockIn) {
        setEditError('Clock out must be after clock in.');
        return;
      }
    }

    const breakMs = (editRecord.breaks ?? []).reduce((sum, entry) => {
      if (!entry.startTime || !entry.endTime) return sum;
      const start = new Date(entry.startTime).getTime();
      const end = new Date(entry.endTime).getTime();
      return end > start ? sum + (end - start) : sum;
    }, 0);
    const total = clockOut ? Math.max(0, (clockOut.getTime() - clockIn.getTime() - breakMs) / 3600000) : 0;

    setEditSaving(true);
    setEditError(null);
    try {
      await api.patch(`/api/attendance/${editRecord.id}`, {
        clockIn: clockIn.toISOString(),
        clockOut: clockOut ? clockOut.toISOString() : null,
        status: editStatus,
        totalHours: round2(total),
        regularHours: round2(Math.min(total, 8)),
        overtimeHours: round2(Math.max(total - 8, 0)),
      });
      setEditRecord(null);
      await load();
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Could not update attendance');
    } finally {
      setEditSaving(false);
    }
  };

  const exportRecords = async () => {
    try {
      await shareCsv(
        `attendance-records-${range.toLowerCase().replace(/\s+/g, '-')}.csv`,
        [
          [
            'Employee',
            'Employee ID',
            'Clock in',
            'Clock out',
            'Duration',
            'Status',
            'In latitude',
            'In longitude',
            'Out latitude',
            'Out longitude',
          ],
          ...filtered.map((record) => [
            nameFor(record),
            record.employeeId,
            record.clockIn ?? '',
            record.clockOut ?? '',
            duration(record),
            record.status ?? (record.clockOut ? 'completed' : 'active'),
            record.location?.clockIn?.latitude ?? '',
            record.location?.clockIn?.longitude ?? '',
            record.location?.clockOut?.latitude ?? '',
            record.location?.clockOut?.longitude ?? '',
          ]),
        ]
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export records');
    }
  };

  // Map access gate + in-app map
  const [pendingMap, setPendingMap] = useState<{ latitude: number; longitude: number } | null>(null);
  const [mapUnlocked, setMapUnlocked] = useState(false);
  const [rememberMap, setRememberMap] = useState(false);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    AsyncStorage.getItem(`map-unlock:${uid}`)
      .then((value) => {
        if (active && value === '1') setMapUnlocked(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [uid]);
  const [password, setPassword] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapLocation, setMapLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [mapAddress, setMapAddress] = useState<string | null>(null);
  const [mapAddrLoading, setMapAddrLoading] = useState(false);
  const { width: windowWidth } = useWindowDimensions();
  const mapWidth = Math.round(windowWidth * 0.94);

  const showMap = (latitude: number, longitude: number) => {
    setMapLocation({ latitude, longitude });
    setMapAddress(null);
    setMapAddrLoading(true);
    // Server-side reverse geocode (proper User-Agent), same source as the web export.
    api
      .get<{ address?: string }>(`/api/geocode/reverse?lat=${latitude}&lon=${longitude}`)
      .then((res) => {
        if (res?.address) setMapAddress(res.address);
      })
      .catch(() => {})
      .finally(() => setMapAddrLoading(false));
  };

  const requestMap = (latitude: number, longitude: number) => {
    if (mapUnlocked) {
      showMap(latitude, longitude);
      return;
    }
    setPassword('');
    setMapError(null);
    setPendingMap({ latitude, longitude });
  };

  const unlockMap = async () => {
    if (!pendingMap) return;
    setUnlocking(true);
    setMapError(null);
    try {
      await api.post('/api/map/verify-access', { password });
      setMapUnlocked(true);
      if (rememberMap && uid) {
        await AsyncStorage.setItem(`map-unlock:${uid}`, '1').catch(() => {});
      }
      const location = pendingMap;
      setPendingMap(null);
      showMap(location.latitude, location.longitude);
    } catch (e) {
      setMapError(e instanceof Error ? e.message : 'Incorrect password');
    } finally {
      setUnlocking(false);
    }
  };

  // Calendar overview modal
  const [calendarFor, setCalendarFor] = useState<{ id: string; name: string } | null>(null);
  const [calRecords, setCalRecords] = useState<TrayRecord[]>([]);
  const [calHolidays, setCalHolidays] = useState<Set<string>>(new Set());
  const [calLoading, setCalLoading] = useState(false);

  const openCalendar = async (record: TrayRecord) => {
    setCalendarFor({ id: record.employeeId, name: nameFor(record) });
    setCalLoading(true);
    setCalRecords([]);
    setCalHolidays(new Set());
    try {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59).toISOString();
      const query = `employeeId=${encodeURIComponent(record.employeeId)}&startDate=${start}&endDate=${end}`;
      const [recs, holidays] = await Promise.all([
        api.get<TrayRecord[]>(`/api/attendance/records?${query}`).catch(() => [] as TrayRecord[]),
        api.get<Holiday[]>(`/api/holidays?startDate=${start}&endDate=${end}`).catch(() => [] as Holiday[]),
      ]);
      setCalRecords(Array.isArray(recs) ? recs : []);
      setCalHolidays(
        new Set((Array.isArray(holidays) ? holidays : []).map((h) => new Date(h.date).toDateString()))
      );
    } finally {
      setCalLoading(false);
    }
  };

  const calendar = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const presentDays = new Set(calRecords.map((r) => new Date(r.clockIn).toDateString()));
    const cells: ({ day: number; status: string } | null)[] = Array(
      new Date(year, month, 1).getDay()
    ).fill(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(year, month, day);
      const isWeekend = date.getDay() === 0 || date.getDay() === 6;
      let cellStatus = 'future';
      if (presentDays.has(date.toDateString())) cellStatus = 'present';
      else if (calHolidays.has(date.toDateString())) cellStatus = 'holiday';
      else if (isWeekend) cellStatus = 'weekend';
      else if (date > now) cellStatus = 'future';
      else cellStatus = 'absent';
      cells.push({ day, status: cellStatus });
    }
    const counts = cells.reduce(
      (acc, cell) => {
        if (!cell) return acc;
        if (cell.status === 'present') acc.present += 1;
        if (cell.status === 'absent') acc.absent += 1;
        if (cell.status === 'holiday') acc.holiday += 1;
        return acc;
      },
      { present: 0, absent: 0, holiday: 0 }
    );
    return { cells, counts, title: `${MONTH_NAMES[month]} ${year}` };
  }, [calRecords, calHolidays]);

  if (!allowed) {
    return (
      <Screen header={<ScreenHeader title="Attendance Tray" right={<AlertsButton />} />}>
        <Empty message="Only managers and admins can view the attendance tray." />
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1 }}>
    <Screen
      header={
        <ScreenHeader
          title="Attendance Tray"
          subtitle="View attendance history for all employees"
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
      <Card style={{ gap: 10 }}>
        <T variant="label">Employee</T>
        <Pressable
          onPress={() => {
            setEmployeeQuery('');
            setEmployeePickerOpen(true);
          }}
          style={styles.select}>
          <T style={styles.selectText} numberOfLines={1}>
            {selectedEmployeeName}
          </T>
          <Ionicons name="chevron-down" size={18} color={colors.muted} />
        </Pressable>

        <T variant="label">Date range</T>
        <Segmented
          options={RANGES}
          value={range}
          onChange={(value) => {
            setRange(value);
            setPage(1);
          }}
        />

        <T variant="label">Status</T>
        <Segmented
          options={STATUSES}
          value={status}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
      </Card>

      <Button title="Export filtered records (CSV)" variant="secondary" onPress={() => void exportRecords()} />

      {error ? <T style={{ color: colors.danger }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && filtered.length === 0 ? (
        <Empty message="No attendance records found matching your filters." />
      ) : null}

      {pageItems.map((record) => {
        const completed = Boolean(record.clockOut);
        return (
          <Card key={record.id} style={{ gap: 10 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row style={{ gap: 10, flex: 1 }}>
                <View style={styles.avatar}>
                  <Ionicons name="person" size={18} color={colors.brand} />
                </View>
                <View style={{ flex: 1 }}>
                  <T style={styles.name} numberOfLines={1}>
                    {nameFor(record)}
                  </T>
                  <T variant="muted" style={{ fontSize: 12 }}>
                    {fmtDate(record.clockIn)}
                  </T>
                </View>
              </Row>
              <Badge label={completed ? 'Completed' : 'Active'} tone={completed ? 'success' : 'brand'} />
            </Row>

            <Row style={{ justifyContent: 'space-between' }}>
              <Metric label="Clock In" value={fmtTime(record.clockIn)} />
              <Metric label="Clock Out" value={record.clockOut ? fmtTime(record.clockOut) : '—'} />
              {record.clockOut ? <Metric label="Duration" value={duration(record)} /> : null}
            </Row>

            <Row style={styles.links}>
              {record.location?.clockIn ? (
                <Pressable
                  onPress={() =>
                    requestMap(record.location!.clockIn!.latitude, record.location!.clockIn!.longitude)
                  }>
                  <Row style={{ gap: 4 }}>
                    <Ionicons name="location-outline" size={13} color={colors.brand} />
                    <T style={styles.link}>Map (In)</T>
                  </Row>
                </Pressable>
              ) : null}
              {record.location?.clockOut ? (
                <Pressable
                  onPress={() =>
                    requestMap(
                      record.location!.clockOut!.latitude,
                      record.location!.clockOut!.longitude
                    )
                  }>
                  <Row style={{ gap: 4 }}>
                    <Ionicons name="location-outline" size={13} color={colors.brand} />
                    <T style={styles.link}>Map (Out)</T>
                  </Row>
                </Pressable>
              ) : null}
              <Pressable onPress={() => void openCalendar(record)} style={styles.calendarButton}>
                <Row style={{ gap: 4 }}>
                  <Ionicons name="calendar-outline" size={13} color={colors.brand} />
                  <T style={styles.link}>Calendar overview</T>
                </Row>
              </Pressable>
              {isAdmin ? (
                <Pressable onPress={() => openEdit(record)} hitSlop={6}>
                  <Row style={{ gap: 4 }}>
                    <Ionicons name="create-outline" size={13} color={colors.brand} />
                    <T style={styles.link}>Edit</T>
                  </Row>
                </Pressable>
              ) : null}
            </Row>
          </Card>
        );
      })}

      {filtered.length > PAGE_SIZE ? (
        <Row style={styles.pagination}>
          <Button
            title="Previous"
            variant="secondary"
            disabled={current <= 1}
            onPress={() => setPage(current - 1)}
            style={{ flex: 1 }}
          />
          <T variant="muted">
            Page {current} of {totalPages}
          </T>
          <Button
            title="Next"
            variant="secondary"
            disabled={current >= totalPages}
            onPress={() => setPage(current + 1)}
            style={{ flex: 1 }}
          />
        </Row>
      ) : null}

      {/* Employee dropdown */}
      <Modal
        visible={employeePickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEmployeePickerOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ width: '88%', maxHeight: '75%', gap: 12 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="h2">Select employee</T>
              <Pressable onPress={() => setEmployeePickerOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>
            <Input
              value={employeeQuery}
              onChangeText={setEmployeeQuery}
              placeholder="Search by name…"
              autoFocus
            />
            <ScrollView keyboardShouldPersistTaps="handled">
              <Option
                label="All Employees"
                active={employeeId === 'all'}
                onPress={() => {
                  setEmployeeId('all');
                  setPage(1);
                  setEmployeePickerOpen(false);
                }}
              />
              {employeeOptions.map((employee) => {
                const key = employeeKey(employee);
                return (
                  <Option
                    key={key}
                    label={employee.name || employee.email}
                    subtitle={employee.role}
                    active={employeeId === key}
                    onPress={() => {
                      setEmployeeId(key);
                      setPage(1);
                      setEmployeePickerOpen(false);
                    }}
                  />
                );
              })}
              {employeeOptions.length === 0 ? (
                <Empty message="No employees match your search." />
              ) : null}
            </ScrollView>
          </Card>
        </View>
      </Modal>

      {/* Map password gate */}
      <Modal visible={Boolean(pendingMap)} transparent animationType="fade" onRequestClose={() => setPendingMap(null)}>
        <View style={styles.backdrop}>
          <Card style={{ width: '86%', gap: 12 }}>
            <T variant="h2">Map access</T>
            <T variant="muted" style={{ fontSize: 13 }}>
              Enter the map password to view clock-in/out locations.
            </T>
            <Input
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="Map password"
            />
            {mapError ? <T style={{ color: colors.danger, fontSize: 13 }}>{mapError}</T> : null}
            <Pressable
              onPress={() => setRememberMap((value) => !value)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons
                name={rememberMap ? 'checkbox' : 'square-outline'}
                size={20}
                color={rememberMap ? colors.brand : colors.muted}
              />
              <T variant="muted" style={{ fontSize: 13 }}>
                Remember on this device
              </T>
            </Pressable>
            <Row style={{ gap: 8 }}>
              <Button title="Cancel" variant="ghost" onPress={() => setPendingMap(null)} style={{ flex: 1 }} />
              <Button title="View map" loading={unlocking} onPress={() => void unlockMap()} style={{ flex: 1 }} />
            </Row>
          </Card>
        </View>
      </Modal>

      {/* Calendar overview */}
      <Modal
        visible={Boolean(calendarFor)}
        transparent
        animationType="fade"
        onRequestClose={() => setCalendarFor(null)}>
        <View style={styles.backdrop}>
          <Card style={{ width: '92%', maxHeight: '80%', gap: 12 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <T variant="h2">{calendarFor?.name ?? 'Employee'}</T>
                <T variant="muted" style={{ fontSize: 13 }}>
                  {calendar.title} — Attendance overview
                </T>
              </View>
              <Pressable onPress={() => setCalendarFor(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            {calLoading ? <Loader /> : null}
            {!calLoading ? (
              <>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Metric label="Present" value={String(calendar.counts.present)} />
                  <Metric label="Absent" value={String(calendar.counts.absent)} />
                  <Metric label="Holidays" value={String(calendar.counts.holiday)} />
                </Row>
                <ScrollView>
                  <View style={styles.weekDays}>
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                      <T key={day} variant="label" style={styles.weekDay}>
                        {day}
                      </T>
                    ))}
                  </View>
                  <View style={styles.grid}>
                    {calendar.cells.map((cell, index) => (
                      <View key={index} style={styles.cell}>
                        {cell ? (
                          <View style={[styles.day, { backgroundColor: DAY_COLORS[cell.status] }]}>
                            <T style={styles.dayText}>{cell.day}</T>
                          </View>
                        ) : null}
                      </View>
                    ))}
                  </View>
                  <Row style={styles.legend}>
                    <Legend color={DAY_COLORS.present} label="Present" />
                    <Legend color={DAY_COLORS.absent} label="Absent" />
                    <Legend color={DAY_COLORS.holiday} label="Holiday" />
                  </Row>
                </ScrollView>
              </>
            ) : null}
          </Card>
        </View>
      </Modal>

      {/* Edit attendance record (admin) */}
      <Modal
        visible={Boolean(editRecord)}
        transparent
        animationType="fade"
        onRequestClose={() => setEditRecord(null)}>
        <View style={styles.backdrop}>
          <Card style={{ width: '88%', gap: 12 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <T variant="h2">Edit attendance</T>
                <T variant="muted" style={{ fontSize: 12 }}>
                  {editRecord ? nameFor(editRecord) : ''}
                </T>
              </View>
              <Pressable onPress={() => setEditRecord(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            <Input
              label="Clock in (YYYY-MM-DDTHH:mm)"
              value={editIn}
              onChangeText={setEditIn}
              autoCapitalize="none"
            />
            <Input
              label="Clock out (optional)"
              value={editOut}
              onChangeText={setEditOut}
              autoCapitalize="none"
            />

            <T variant="label">Status</T>
            <Row style={{ gap: 8 }}>
              {['active', 'completed', 'incomplete'].map((option) => {
                const active = editStatus === option;
                return (
                  <Pressable
                    key={option}
                    onPress={() => setEditStatus(option)}
                    style={({ pressed }) => [
                      {
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: active ? colors.brandSoft : colors.border,
                        backgroundColor: active ? colors.brandSoft : '#fff',
                      },
                      pressed && { opacity: 0.8 },
                    ]}>
                    <T
                      style={{
                        fontSize: 12,
                        fontFamily: fonts.medium,
                        color: active ? colors.brand : colors.muted,
                      }}>
                      {option}
                    </T>
                  </Pressable>
                );
              })}
            </Row>

            {editError ? <T style={{ color: colors.danger, fontSize: 13 }}>{editError}</T> : null}

            <Row style={{ gap: 8 }}>
              <Button
                title="Cancel"
                variant="ghost"
                onPress={() => setEditRecord(null)}
                style={{ flex: 1 }}
              />
              <Button
                title="Save"
                loading={editSaving}
                onPress={() => void saveEdit()}
                style={{ flex: 1 }}
              />
            </Row>
          </Card>
        </View>
      </Modal>
    </Screen>

    {mapLocation ? (
      <View style={styles.mapOverlay}>
        <View style={styles.mapCard}>
          <Row
            style={{ justifyContent: 'space-between', alignItems: 'flex-start', padding: 14, gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T variant="h2">Clock location</T>
              <T variant="muted" style={{ fontSize: 12 }}>
                {mapAddrLoading ? 'Resolving address…' : mapAddress ?? 'Address unavailable'}
              </T>
            </View>
            <Pressable onPress={() => setMapLocation(null)} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </Row>
          <LocationMap
            latitude={mapLocation.latitude}
            longitude={mapLocation.longitude}
            width={mapWidth}
          />
          <T variant="muted" style={{ paddingHorizontal: 14, paddingVertical: 10, fontSize: 12 }}>
            {mapLocation.latitude.toFixed(6)}, {mapLocation.longitude.toFixed(6)}
          </T>
        </View>
      </View>
    ) : null}
    </View>
  );
}

function Option({
  label,
  subtitle,
  active,
  onPress,
}: {
  label: string;
  subtitle?: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.option, active && styles.optionActive]}>
      <View style={{ flex: 1 }}>
        <T style={styles.optionLabel} numberOfLines={1}>
          {label}
        </T>
        {subtitle ? (
          <T variant="muted" style={{ fontSize: 12 }}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {active ? <Ionicons name="checkmark" size={18} color={colors.brand} /> : null}
    </Pressable>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <T variant="label" style={{ marginBottom: 2 }}>
        {label}
      </T>
      <T style={{ fontFamily: fonts.medium, fontSize: 14, color: colors.text }}>{value}</T>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <Row style={{ gap: 6 }}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <T variant="muted" style={{ fontSize: 12 }}>
        {label}
      </T>
    </Row>
  );
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const DAY_COLORS: Record<string, string> = {
  present: colors.successSoft,
  absent: colors.dangerSoft,
  holiday: colors.blueSoft,
  weekend: '#F3F4F6',
  future: '#FAFBFC',
};

const styles = StyleSheet.create({
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: '#fff',
  },
  selectText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  optionActive: { backgroundColor: colors.brandSoft, borderRadius: 8 },
  optionLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  links: {
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    flexWrap: 'wrap',
    gap: 8,
  },
  link: { color: colors.brand, fontFamily: fonts.medium, fontSize: 12 },
  calendarButton: { marginLeft: 'auto' },
  pagination: { justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 4 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 24, 40, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  mapOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(16, 24, 40, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  mapCard: {
    width: '94%',
    backgroundColor: '#fff',
    borderRadius: 16,
    overflow: 'hidden',
  },
  weekDays: { flexDirection: 'row', marginBottom: 6 },
  weekDay: { flex: 1, textAlign: 'center', fontSize: 11 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.28%', aspectRatio: 1, padding: 2 },
  day: { flex: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 12, fontFamily: fonts.medium, color: colors.text },
  legend: { gap: 14, marginTop: 10, justifyContent: 'center' },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
});
