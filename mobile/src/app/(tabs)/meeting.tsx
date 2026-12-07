import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { Button, Card, Empty, Input, Row, Screen, ScreenHeader, Segmented, T } from '@/components/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DatePickerModal, displayDate, PickerField, TimePickerModal } from '@/components/pickers';
import { useAccess } from '@/hooks/use-access';
import type { FormOption } from '@/lib/access';
import { api, peekCache } from '@/lib/api';
import { fmtTime } from '@/lib/format';
import { loadEmployeeOptions, OPTION_LOADERS } from '@/lib/options';
import { colors, fonts, shadow } from '@/lib/theme';

interface RosterEntry {
  id?: string;
  taskType?: 'single' | 'multi';
  userId?: string;
  userName?: string;
  activityName?: string;
  clientId?: string;
  clientName?: string;
  taskDetail?: string;
  startDate?: string;
  endDate?: string;
  timeStart?: string;
  timeEnd?: string;
  taskDate?: string;
  durationHours?: number;
  notes?: string;
}

type Cell = { date: Date; tasks: RosterEntry[] } | null;

type PickerKind = 'singleDate' | 'startTime' | 'endTime' | 'multiStart' | 'multiEnd';

interface Draft {
  type: 'single' | 'multi';
  userId: string;
  userName: string;
  activityName: string;
  startDate: string;
  endDate: string;
  notes: string;
  clientId: string;
  clientName: string;
  taskDetail: string;
  timeStart: string;
  timeEnd: string;
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const parseKey = (key: string) => new Date(`${key}T00:00:00`);
const shortDate = (value: string) =>
  new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const label = (entry: RosterEntry) =>
  entry.clientName || entry.taskDetail || entry.activityName || 'Meeting';

function tone(entry: RosterEntry) {
  if (entry.taskDetail?.startsWith('OFF:')) return { bg: '#FEF9C3', fg: '#B45309' };
  const hours =
    entry.durationHours ??
    (entry.timeStart && entry.timeEnd
      ? (new Date(entry.timeEnd).getTime() - new Date(entry.timeStart).getTime()) / 36e5
      : undefined);
  if (!hours) return { bg: colors.successSoft, fg: colors.success };
  return hours < 8
    ? { bg: colors.warningSoft, fg: '#B45309' }
    : { bg: colors.brandSoft, fg: colors.brand };
}

function onDay(entry: RosterEntry, date: Date) {
  const start = new Date(entry.startDate ?? entry.timeStart ?? entry.taskDate ?? '');
  if (Number.isNaN(start.getTime())) return false;
  const day = midnight(date);
  if (entry.taskType === 'multi') {
    const end = new Date(entry.endDate ?? entry.startDate ?? '');
    return day >= midnight(start) && day <= midnight(end);
  }
  return day === midnight(start);
}

const entryStart = (entry: RosterEntry) =>
  new Date(entry.startDate ?? entry.timeStart ?? entry.taskDate ?? '');

function entryWhen(entry: RosterEntry) {
  if (entry.taskType === 'multi') {
    return entry.startDate && entry.endDate
      ? `${shortDate(entry.startDate)} – ${shortDate(entry.endDate)}`
      : '';
  }
  const time =
    entry.timeStart && entry.timeEnd ? `${fmtTime(entry.timeStart)} – ${fmtTime(entry.timeEnd)}` : '';
  const detail = entry.taskDetail && !entry.taskDetail.startsWith('OFF:') ? entry.taskDetail : '';
  return [time, detail].filter(Boolean).join(' · ');
}

function buildCells(month: number, year: number, entries: RosterEntry[]): Cell[] {
  const first = new Date(year, month - 1, 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells: Cell[] = Array(first.getDay()).fill(null);
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month - 1, day);
    cells.push({ date, tasks: entries.filter((entry) => onDay(entry, date)) });
  }
  while (cells.length % 7) cells.push(null);
  return cells;
}

const emptyDraft = (date: Date): Draft => ({
  type: 'single',
  userId: '',
  userName: '',
  activityName: '',
  startDate: dateKey(date),
  endDate: dateKey(date),
  notes: '',
  clientId: '',
  clientName: '',
  taskDetail: '',
  timeStart: '09:00',
  timeEnd: '17:00',
});

export default function Meeting() {
  const { uid } = useAccess();
  const insets = useSafeAreaInsets();
  const today = new Date();
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [year, setYear] = useState(today.getFullYear());
  const rosterPath = `/api/roster?month=${month}&year=${year}${uid ? `&userId=${encodeURIComponent(uid)}` : ''}`;
  const [entries, setEntries] = useState<RosterEntry[]>(
    () => peekCache<RosterEntry[]>(rosterPath) ?? []
  );
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<'Calendar' | 'List'>('Calendar');

  const [employees, setEmployees] = useState<FormOption[]>([]);
  const [clients, setClients] = useState<FormOption[]>([]);
  const [clientQuery, setClientQuery] = useState('');
  const [clientOpen, setClientOpen] = useState(false);
  const [editing, setEditing] = useState<RosterEntry | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [picker, setPicker] = useState<PickerKind | null>(null);

  const load = useCallback(async () => {
    const cached = peekCache<RosterEntry[]>(rosterPath);
    if (cached) setEntries(cached);
    try {
      setError(null);
      // Only the signed-in user's roster.
      const list = await api.get<RosterEntry[]>(rosterPath);
      setEntries(Array.isArray(list) ? list : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load schedule');
      if (!cached) setEntries([]);
    } finally {
      setRefreshing(false);
    }
  }, [rosterPath]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const rows = useMemo(() => {
    const cells = buildCells(month, year, entries);
    const result: Cell[][] = [];
    for (let i = 0; i < cells.length; i += 7) result.push(cells.slice(i, i + 7));
    return result;
  }, [month, year, entries]);

  const monthEntries = useMemo(
    () => [...entries].sort((a, b) => entryStart(a).getTime() - entryStart(b).getTime()),
    [entries]
  );

  const selectedDate = selected ? parseKey(selected) : null;
  const selectedTasks = useMemo(
    () => (selected ? entries.filter((entry) => onDay(entry, parseKey(selected))) : []),
    [entries, selected]
  );

  const visibleClients = useMemo(() => {
    const query = clientQuery.trim().toLowerCase();
    return query ? clients.filter((client) => client.label.toLowerCase().includes(query)) : clients;
  }, [clients, clientQuery]);

  const shiftMonth = (delta: number) => {
    const next = new Date(year, month - 1 + delta, 1);
    setMonth(next.getMonth() + 1);
    setYear(next.getFullYear());
  };

  const goToday = () => {
    const now = new Date();
    setMonth(now.getMonth() + 1);
    setYear(now.getFullYear());
  };

  const openCreate = (date: Date) => {
    setSelected(null);
    setEditing(null);
    setDraft(emptyDraft(date));
    setClientQuery('');
    setClientOpen(false);
    setPicker(null);
    setFormError(null);
    if (employees.length === 0) {
      void loadEmployeeOptions()
        .then(setEmployees)
        .catch(() => undefined);
    }
    if (clients.length === 0) {
      void OPTION_LOADERS.clients()
        .then(setClients)
        .catch(() => undefined);
    }
  };

  const openEdit = (entry: RosterEntry) => {
    setSelected(null);
    setEditing(entry);
    setClientQuery('');
    setClientOpen(false);
    setPicker(null);
    setFormError(null);

    if (entry.taskType === 'single') {
      const start = entry.timeStart ? new Date(entry.timeStart) : null;
      const end = entry.timeEnd ? new Date(entry.timeEnd) : null;
      setDraft({
        ...emptyDraft(start ?? new Date()),
        type: 'single',
        userId: entry.userId ?? '',
        userName: entry.userName ?? '',
        startDate: start ? dateKey(start) : '',
        clientId: entry.clientId ?? '',
        clientName: entry.clientName ?? '',
        taskDetail: entry.taskDetail ?? '',
        timeStart: start ? `${pad(start.getHours())}:${pad(start.getMinutes())}` : '',
        timeEnd: end ? `${pad(end.getHours())}:${pad(end.getMinutes())}` : '',
      });
    } else {
      setDraft({
        ...emptyDraft(new Date()),
        type: 'multi',
        userId: entry.userId ?? '',
        userName: entry.userName ?? '',
        activityName: entry.activityName ?? '',
        startDate: entry.startDate ? dateKey(new Date(entry.startDate)) : '',
        endDate: entry.endDate ? dateKey(new Date(entry.endDate)) : '',
        notes: entry.notes ?? '',
      });
    }

    if (clients.length === 0) {
      void OPTION_LOADERS.clients()
        .then(setClients)
        .catch(() => undefined);
    }
  };

  const closeForm = () => {
    setDraft(null);
    setEditing(null);
    setClientOpen(false);
    setPicker(null);
    setFormError(null);
  };

  const patchDraft = (patch: Partial<Draft>) =>
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));

  const save = async () => {
    if (!draft) return;
    if (!editing && !draft.userId) return setFormError('Choose an employee.');
    const userName =
      draft.userName || employees.find((e) => e.value === draft.userId)?.label || '';

    let body: Record<string, any>;
    if (draft.type === 'single') {
      const date = parseKey(draft.startDate);
      const time = (value: string) => {
        const [h, m] = value.split(':').map(Number);
        return Number.isFinite(h) && Number.isFinite(m) ? { h, m } : null;
      };
      const from = time(draft.timeStart);
      const to = time(draft.timeEnd);
      if (!draft.clientId) return setFormError('Choose a client.');
      if (!draft.taskDetail.trim()) return setFormError('Task detail is required.');
      if (Number.isNaN(date.getTime())) return setFormError('Date must be YYYY-MM-DD.');
      if (!from || !to) return setFormError('Time must be HH:MM (e.g. 09:30).');
      const start = new Date(date);
      start.setHours(from.h, from.m, 0, 0);
      const end = new Date(date);
      end.setHours(to.h, to.m, 0, 0);
      if (end <= start) return setFormError('Start time must be before the end time.');

      body = {
        taskType: 'single',
        clientId: draft.clientId,
        clientName: draft.clientName || clients.find((c) => c.value === draft.clientId)?.label,
        taskDetail: draft.taskDetail.trim(),
        timeStart: start.toISOString(),
        timeEnd: end.toISOString(),
      };
    } else {
      const start = parseKey(draft.startDate);
      const end = parseKey(draft.endDate);
      if (!draft.activityName.trim()) return setFormError('Activity name is required.');
      if (Number.isNaN(start.getTime())) return setFormError('Start date must be YYYY-MM-DD.');
      if (Number.isNaN(end.getTime())) return setFormError('End date must be YYYY-MM-DD.');
      if (end < start) return setFormError('End date must be after the start date.');

      const notes = draft.notes.trim();
      body = {
        activityName: draft.activityName.trim(),
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        month: start.getMonth() + 1,
        year: start.getFullYear(),
        ...(editing ? { notes } : notes ? { notes } : {}),
      };
    }

    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await api.put('/api/roster', { id: editing.id, ...body });
      } else {
        await api.post('/api/roster', { ...body, userId: draft.userId, userName });
      }
      closeForm();
      await load();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save meeting');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (entry: RosterEntry) => {
    Alert.alert('Delete meeting?', `${label(entry)} will be removed permanently.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await api.del(`/api/roster?id=${entry.id}`);
              setSelected(null);
              await load();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not delete meeting');
            }
          })();
        },
      },
    ]);
  };

  const isCurrentMonth = month === today.getMonth() + 1 && year === today.getFullYear();

  return (
    <Screen
      header={
        <ScreenHeader
          title="Meeting"
          subtitle={`${entries.length} scheduled this month`}
          right={
            <Pressable
              accessibilityLabel="New meeting"
              hitSlop={10}
              onPress={() => openCreate(isCurrentMonth ? today : new Date(year, month - 1, 1))}
              style={styles.headerButton}>
              <Ionicons name="add" size={24} color={colors.brand} />
            </Pressable>
          }
        />
      }
      refresh={{ refreshing, onRefresh: () => { setRefreshing(true); void load(); } }}>
      <Segmented
        options={['Calendar', 'List']}
        value={view}
        onChange={(value) => setView(value as 'Calendar' | 'List')}
      />

      <Card style={styles.calendar}>
        <Row style={styles.monthBar}>
          <Pressable hitSlop={8} onPress={() => shiftMonth(-1)} style={styles.monthButton}>
            <Ionicons name="chevron-back" size={18} color={colors.text2} />
          </Pressable>
          <Pressable hitSlop={6} onPress={goToday} style={styles.monthTitle}>
            <T variant="h2">
              {MONTHS[month - 1]} {year}
            </T>
            <T variant="label" style={{ color: colors.brand }}>
              Today
            </T>
          </Pressable>
          <Pressable hitSlop={8} onPress={() => shiftMonth(1)} style={styles.monthButton}>
            <Ionicons name="chevron-forward" size={18} color={colors.text2} />
          </Pressable>
        </Row>

        {view === 'Calendar' ? (
          <>
        <Row style={styles.noGap}>
          {WEEKDAYS.map((day) => (
            <View key={day} style={styles.weekday}>
              <T style={styles.weekdayText}>{day}</T>
            </View>
          ))}
        </Row>

        {rows.map((row, rowIndex) => (
          <Row key={rowIndex} style={styles.weekRow}>
            {row.map((cell, colIndex) => {
              if (!cell) return <View key={colIndex} style={styles.cell} />;
              const key = dateKey(cell.date);
              const isToday = key === dateKey(today);
              const isSelected = key === selected;
              const first = cell.tasks[0];
              const tint = first ? tone(first) : null;
              return (
                <Pressable
                  key={colIndex}
                  onPress={() => setSelected(key)}
                  style={({ pressed }) => [
                    styles.cell,
                    isSelected && styles.cellSelected,
                    pressed && styles.cellPressed,
                  ]}>
                  <View style={[styles.dayCircle, isToday && styles.dayCircleToday]}>
                    <T
                      style={[
                        styles.dayText,
                        cell.date.getDay() === 0 && { color: colors.danger },
                        isToday && { color: '#fff' },
                      ]}>
                      {cell.date.getDate()}
                    </T>
                  </View>
                  {first && tint ? (
                    <View style={[styles.chip, { backgroundColor: tint.bg }]}>
                      <T numberOfLines={1} style={[styles.chipText, { color: tint.fg }]}>
                        {label(first)}
                      </T>
                    </View>
                  ) : null}
                  {cell.tasks.length > 1 ? (
                    <T style={styles.moreText}>+{cell.tasks.length - 1} more</T>
                  ) : null}
                </Pressable>
              );
            })}
          </Row>
        ))}

        <Row style={styles.legend}>
          <Legend color={colors.warningSoft} text="< 8h" />
          <Legend color={colors.brandSoft} text="8h+" />
          <Legend color={colors.successSoft} text="Unassigned" />
          <Legend color="#FEF9C3" text="Leave" />
        </Row>
          </>
        ) : null}
      </Card>

      {view === 'List' ? (
        monthEntries.length === 0 ? (
          <Empty
            message="No meetings scheduled this month."
            icon={<Ionicons name="calendar-outline" size={30} color={colors.faint} />}
          />
        ) : (
          <Card style={{ paddingVertical: 2, paddingHorizontal: 0, gap: 0 }}>
            {monthEntries.map((entry, index) => {
              const tint = tone(entry);
              const start = entryStart(entry);
              const valid = !Number.isNaN(start.getTime());
              return (
                <View
                  key={entry.id ?? index}
                  style={[styles.listRow, index > 0 && styles.listBorder]}>
                  <View style={styles.listDate}>
                    <T style={styles.listDay}>{valid ? start.getDate() : '—'}</T>
                    <T style={styles.listMonth}>
                      {valid ? MONTHS[start.getMonth()].slice(0, 3) : ''}
                    </T>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T style={{ fontFamily: fonts.medium }} numberOfLines={2}>
                      {label(entry)}
                    </T>
                    <T variant="muted" numberOfLines={1} style={{ fontSize: 12 }}>
                      {entryWhen(entry) || '—'}
                    </T>
                  </View>
                  <View style={[styles.listBar, { backgroundColor: tint.fg }]} />
                </View>
              );
            })}
          </Card>
        )
      ) : null}

      {error ? (
        <T variant="muted" style={{ color: colors.danger }}>
          {error}
        </T>
      ) : null}

      <Modal
        visible={selected !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}>
        <View style={styles.modal}>
          <Pressable style={styles.backdrop} onPress={() => setSelected(null)} />
          <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
            <View style={styles.grabber} />
            <Row style={styles.sheetHeader}>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="h2">
                  {selectedDate
                    ? selectedDate.toLocaleDateString('en-GB', {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                      })
                    : ''}
                </T>
                <T variant="muted">
                  {selectedTasks.length} meeting{selectedTasks.length === 1 ? '' : 's'}
                </T>
              </View>
              <Pressable hitSlop={10} onPress={() => setSelected(null)}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            <ScrollView
              style={{ maxHeight: 360 }}
              contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
              {selectedTasks.length === 0 ? (
                <View style={styles.empty}>
                  <Ionicons name="calendar-outline" size={30} color={colors.faint} />
                  <T variant="muted">No meetings scheduled</T>
                </View>
              ) : (
                selectedTasks.map((entry, index) => {
                  const tint = tone(entry);
                  const isLeave = entry.taskDetail?.startsWith('OFF:');
                  return (
                    <View key={entry.id ?? index} style={styles.taskRow}>
                      <View style={[styles.taskBar, { backgroundColor: tint.fg }]} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <T style={{ fontFamily: fonts.medium }} numberOfLines={2}>
                          {label(entry)}
                        </T>
                        <T variant="muted" numberOfLines={1}>
                          {[
                            entry.userName,
                            entry.taskType !== 'multi' && entry.timeStart && entry.timeEnd
                              ? `${fmtTime(entry.timeStart)} – ${fmtTime(entry.timeEnd)}`
                              : null,
                            entry.taskType === 'multi' && entry.startDate && entry.endDate
                              ? `${shortDate(entry.startDate)} – ${shortDate(entry.endDate)}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </T>
                      </View>
                      {isLeave ? null : (
                        <>
                          <Pressable
                            accessibilityLabel="Edit meeting"
                            hitSlop={8}
                            style={styles.iconButton}
                            onPress={() => openEdit(entry)}>
                            <Ionicons name="create-outline" size={18} color={colors.brand} />
                          </Pressable>
                          <Pressable
                            accessibilityLabel="Delete meeting"
                            hitSlop={8}
                            style={styles.iconButton}
                            onPress={() => confirmDelete(entry)}>
                            <Ionicons name="trash-outline" size={18} color={colors.danger} />
                          </Pressable>
                        </>
                      )}
                    </View>
                  );
                })
              )}
            </ScrollView>

            <Button
              title="Add meeting"
              onPress={() => {
                if (selectedDate) openCreate(selectedDate);
              }}
            />
          </View>
        </View>
      </Modal>

      <Modal
        visible={draft !== null}
        transparent
        animationType="slide"
        onRequestClose={closeForm}>
        <KeyboardAvoidingView
          style={styles.modal}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.backdrop} onPress={closeForm} />
          <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
            <View style={styles.grabber} />
            <Row style={styles.sheetHeader}>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="h2">{editing ? 'Edit meeting' : 'New meeting'}</T>
                <T variant="muted">
                  {editing ? editing.userName ?? 'Employee' : 'Schedule an activity for the team'}
                </T>
              </View>
              <Pressable hitSlop={10} onPress={closeForm}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            <ScrollView
              style={{ maxHeight: 430 }}
              contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
              keyboardShouldPersistTaps="handled">
              {editing ? null : (
                <>
                  <View style={{ gap: 8 }}>
                    <T variant="label">Employee</T>
                    <View style={styles.chips}>
                      {employees.length === 0 ? (
                        <T variant="muted">Loading employees…</T>
                      ) : (
                        employees.map((employee) => {
                          const active = draft?.userId === employee.value;
                          return (
                            <Pressable
                              key={employee.value}
                              onPress={() =>
                                patchDraft({
                                  userId: employee.value,
                                  userName: employee.label,
                                })
                              }
                              style={[styles.chipOption, active && styles.chipOptionActive]}>
                              <T
                                style={{
                                  fontSize: 12,
                                  fontFamily: fonts.medium,
                                  color: active ? colors.brand : colors.muted,
                                }}>
                                {employee.label}
                              </T>
                            </Pressable>
                          );
                        })
                      )}
                    </View>
                  </View>
                  <View style={{ gap: 8 }}>
                    <T variant="label">Task type</T>
                    <Segmented
                      options={['Single', 'Multi']}
                      value={draft?.type === 'multi' ? 'Multi' : 'Single'}
                      onChange={(value) =>
                        patchDraft({ type: value === 'Multi' ? 'multi' : 'single' })
                      }
                    />
                  </View>
                </>
              )}

              {draft?.type === 'single' ? (
                <>
                  <View style={{ gap: 8 }}>
                    <T variant="label">Client</T>
                    {clients.length === 0 ? (
                      <T variant="muted">Loading clients…</T>
                    ) : (
                      <>
                        <Pressable
                          onPress={() => setClientOpen((open) => !open)}
                          style={styles.selectField}>
                          <T
                            numberOfLines={1}
                            style={{
                              flex: 1,
                              color: draft?.clientId ? colors.text : colors.muted,
                            }}>
                            {draft?.clientId
                              ? draft.clientName ||
                                clients.find((c) => c.value === draft.clientId)?.label ||
                                'Select client'
                              : 'Select client'}
                          </T>
                          <Ionicons
                            name={clientOpen ? 'chevron-up' : 'chevron-down'}
                            size={16}
                            color={colors.muted}
                          />
                        </Pressable>

                        {clientOpen ? (
                          <>
                            <Input
                              value={clientQuery}
                              onChangeText={setClientQuery}
                              placeholder="Search clients…"
                              autoFocus
                              autoCapitalize="none"
                              autoCorrect={false}
                            />
                            <View style={styles.dropdown}>
                              <ScrollView
                                keyboardShouldPersistTaps="handled"
                                nestedScrollEnabled
                                style={styles.dropdownScroll}
                                contentContainerStyle={{ paddingVertical: 2 }}>
                                {visibleClients.length === 0 ? (
                                  <T variant="muted" style={styles.dropdownEmpty}>
                                    No clients match “{clientQuery.trim()}”.
                                  </T>
                                ) : (
                                  visibleClients.map((client) => {
                                    const active = draft?.clientId === client.value;
                                    return (
                                      <Pressable
                                        key={client.value}
                                        onPress={() => {
                                          patchDraft({
                                            clientId: client.value,
                                            clientName: client.label,
                                          });
                                          setClientOpen(false);
                                          setClientQuery('');
                                        }}
                                        style={[
                                          styles.dropdownItem,
                                          active && styles.dropdownItemActive,
                                        ]}>
                                        <T
                                          numberOfLines={1}
                                          style={{
                                            flex: 1,
                                            fontFamily: fonts.medium,
                                            color: active ? colors.brand : colors.text,
                                          }}>
                                          {client.label}
                                        </T>
                                        {active ? (
                                          <Ionicons
                                            name="checkmark"
                                            size={16}
                                            color={colors.brand}
                                          />
                                        ) : null}
                                      </Pressable>
                                    );
                                  })
                                )}
                              </ScrollView>
                            </View>
                          </>
                        ) : null}
                      </>
                    )}
                  </View>
                  <Input
                    label="Task detail"
                    value={draft?.taskDetail ?? ''}
                    onChangeText={(taskDetail) => patchDraft({ taskDetail })}
                    placeholder="e.g. GSTR-3B filing"
                  />
                  <PickerField
                    label="Date"
                    value={displayDate(draft?.startDate)}
                    placeholder="Pick a date"
                    onPress={() => setPicker('singleDate')}
                  />
                  <Row style={{ gap: 10, alignItems: 'flex-start' }}>
                    <View style={{ flex: 1 }}>
                      <PickerField
                        label="Start time"
                        value={draft?.timeStart ?? ''}
                        placeholder="Pick a time"
                        icon="time-outline"
                        onPress={() => setPicker('startTime')}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PickerField
                        label="End time"
                        value={draft?.timeEnd ?? ''}
                        placeholder="Pick a time"
                        icon="time-outline"
                        onPress={() => setPicker('endTime')}
                      />
                    </View>
                  </Row>
                </>
              ) : (
                <>
                  <Input
                    label="Activity"
                    value={draft?.activityName ?? ''}
                    onChangeText={(activityName) => patchDraft({ activityName })}
                    placeholder="e.g. GST filing review"
                  />
                  <Row style={{ gap: 10, alignItems: 'flex-start' }}>
                    <View style={{ flex: 1 }}>
                      <PickerField
                        label="Start date"
                        value={displayDate(draft?.startDate)}
                        placeholder="Pick a date"
                        onPress={() => setPicker('multiStart')}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PickerField
                        label="End date"
                        value={displayDate(draft?.endDate)}
                        placeholder="Pick a date"
                        onPress={() => setPicker('multiEnd')}
                      />
                    </View>
                  </Row>
                  <Input
                    label="Notes"
                    value={draft?.notes ?? ''}
                    onChangeText={(notes) => patchDraft({ notes })}
                    placeholder="Optional"
                    multiline
                  />
                </>
              )}

              {formError ? (
                <T variant="muted" style={{ color: colors.danger }}>
                  {formError}
                </T>
              ) : null}

              <Row style={{ gap: 10 }}>
                <Button title="Cancel" variant="secondary" onPress={closeForm} style={{ flex: 1 }} />
                <Button
                  title={editing ? 'Save' : 'Create'}
                  onPress={() => void save()}
                  loading={saving}
                  disabled={saving}
                  style={{ flex: 1 }}
                />
              </Row>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <DatePickerModal
        visible={picker === 'singleDate' || picker === 'multiStart' || picker === 'multiEnd'}
        value={picker === 'multiEnd' ? draft?.endDate : draft?.startDate}
        onClose={() => setPicker(null)}
        onSelect={(date) =>
          patchDraft(picker === 'multiEnd' ? { endDate: date } : { startDate: date })
        }
      />

      <TimePickerModal
        visible={picker === 'startTime' || picker === 'endTime'}
        value={picker === 'endTime' ? draft?.timeEnd : draft?.timeStart}
        onClose={() => setPicker(null)}
        onSelect={(time) =>
          patchDraft(picker === 'endTime' ? { timeEnd: time } : { timeStart: time })
        }
      />
    </Screen>
  );
}

function Legend({ color, text }: { color: string; text: string }) {
  return (
    <Row style={{ alignItems: 'center', gap: 5 }}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <T style={styles.legendText}>{text}</T>
    </Row>
  );
}

const styles = StyleSheet.create({
  headerButton: { paddingHorizontal: 8, paddingVertical: 4 },
  calendar: { paddingHorizontal: 8, paddingVertical: 10, gap: 6 },
  monthBar: { justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 },
  monthButton: { padding: 6, borderRadius: 999, backgroundColor: colors.bg },
  monthTitle: { alignItems: 'center', gap: 1 },
  noGap: { gap: 0 },
  weekday: { flex: 1, alignItems: 'center', paddingVertical: 6 },
  weekdayText: { fontSize: 10, fontFamily: fonts.medium, color: colors.faint, letterSpacing: 0.6 },
  weekRow: { alignItems: 'stretch', gap: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  cell: { flex: 1, minHeight: 74, alignItems: 'center', paddingTop: 6, paddingBottom: 4, gap: 3 },
  cellSelected: { backgroundColor: colors.brandSoft, borderRadius: 8 },
  cellPressed: { opacity: 0.6 },
  dayCircle: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  dayCircleToday: { backgroundColor: colors.brand },
  dayText: { fontSize: 12, fontFamily: fonts.medium, color: colors.text2 },
  chip: { alignSelf: 'stretch', marginHorizontal: 2, borderRadius: 4, paddingHorizontal: 3, paddingVertical: 2 },
  chipText: { fontSize: 9, fontFamily: fonts.medium },
  moreText: { fontSize: 9, fontFamily: fonts.medium, color: colors.muted },
  legend: { gap: 12, alignItems: 'center', justifyContent: 'center', paddingTop: 8, flexWrap: 'wrap' },
  legendDot: { width: 8, height: 8, borderRadius: 2 },
  legendText: { fontSize: 10, color: colors.muted },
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
  sheetHeader: { alignItems: 'center', gap: 8, paddingBottom: 2 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 28 },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bg,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  taskBar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  iconButton: { padding: 4 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  listBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  listDate: {
    width: 42,
    alignItems: 'center',
    borderRadius: 10,
    backgroundColor: colors.bg,
    paddingVertical: 5,
  },
  listDay: { fontSize: 15, fontFamily: fonts.medium, color: colors.text },
  listMonth: { fontSize: 9, fontFamily: fonts.medium, color: colors.muted, letterSpacing: 0.5 },
  listBar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipOption: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
  },
  chipOptionActive: { backgroundColor: colors.brandSoft, borderColor: colors.brandSoft },
  selectField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  dropdown: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: '#fff',
    overflow: 'hidden',
  },
  dropdownScroll: { maxHeight: 200 },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  dropdownItemActive: { backgroundColor: colors.brandSoft },
  dropdownEmpty: { fontSize: 12, paddingHorizontal: 14, paddingVertical: 12 },
});
