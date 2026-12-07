import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Row, T } from '@/components/ui';
import { colors, fonts, shadow } from '@/lib/theme';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function parse(value?: string): Date {
  const d = value ? new Date(`${value}T00:00:00`) : new Date();
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

export const displayDate = (value?: string) => {
  if (!value) return '';
  const d = parse(value);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

export function PickerField({
  label,
  value,
  placeholder,
  icon,
  onPress,
}: {
  label: string;
  value: string;
  placeholder?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <T variant="label">{label}</T>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.field, pressed && styles.fieldPressed]}>
        <T
          numberOfLines={1}
          style={{ flex: 1, fontSize: 15, color: value ? colors.text : colors.faint }}>
          {value || placeholder || 'Select'}
        </T>
        <Ionicons name={icon ?? 'calendar-outline'} size={18} color={colors.muted} />
      </Pressable>
    </View>
  );
}

export function DatePickerModal({
  visible,
  value,
  onClose,
  onSelect,
}: {
  visible: boolean;
  value?: string;
  onClose: () => void;
  onSelect: (date: string) => void;
}) {
  const [month, setMonth] = useState(parse(value).getMonth());
  const [year, setYear] = useState(parse(value).getFullYear());
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!visible) return;
    const d = parse(value);
    setMonth(d.getMonth());
    setYear(d.getFullYear());
  }, [visible, value]);

  const weeks = useMemo(() => {
    const first = new Date(year, month, 1);
    const days = new Date(year, month + 1, 0).getDate();
    const cells: (Date | null)[] = Array(first.getDay()).fill(null);
    for (let day = 1; day <= days; day++) cells.push(new Date(year, month, day));
    while (cells.length % 7) cells.push(null);
    const rows: (Date | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
    return rows;
  }, [month, year]);

  const todayKey = keyOf(new Date());
  const shift = (delta: number) => {
    const next = new Date(year, month + delta, 1);
    setMonth(next.getMonth());
    setYear(next.getFullYear());
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modal}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
          <Row style={styles.header}>
            <Pressable hitSlop={8} onPress={() => shift(-1)} style={styles.monthButton}>
              <Ionicons name="chevron-back" size={18} color={colors.text2} />
            </Pressable>
            <T variant="h2">
              {MONTHS[month]} {year}
            </T>
            <Pressable hitSlop={8} onPress={() => shift(1)} style={styles.monthButton}>
              <Ionicons name="chevron-forward" size={18} color={colors.text2} />
            </Pressable>
          </Row>

          <Row style={{ gap: 0 }}>
            {WEEKDAYS.map((day) => (
              <View key={day} style={styles.weekday}>
                <T style={styles.weekdayText}>{day}</T>
              </View>
            ))}
          </Row>

          {weeks.map((week, rowIndex) => (
            <Row key={rowIndex} style={styles.weekRow}>
              {week.map((date, colIndex) => {
                if (!date) return <View key={colIndex} style={styles.dayCell} />;
                const key = keyOf(date);
                const isSelected = key === value;
                const isToday = key === todayKey;
                return (
                  <Pressable
                    key={colIndex}
                    onPress={() => {
                      onSelect(key);
                      onClose();
                    }}
                    style={styles.dayCell}>
                    <View
                      style={[
                        styles.dayCircle,
                        isToday && styles.dayCircleToday,
                        isSelected && styles.dayCircleSelected,
                      ]}>
                      <T
                        style={[
                          styles.dayText,
                          date.getDay() === 0 && { color: colors.danger },
                          isToday && { color: '#fff' },
                          isSelected && { color: colors.brand, fontFamily: fonts.medium },
                        ]}>
                        {date.getDate()}
                      </T>
                    </View>
                  </Pressable>
                );
              })}
            </Row>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const ITEM_HEIGHT = 38;

export function TimePickerModal({
  visible,
  value,
  onClose,
  onSelect,
}: {
  visible: boolean;
  value?: string;
  onClose: () => void;
  onSelect: (time: string) => void;
}) {
  const [hour, setHour] = useState('09');
  const [minute, setMinute] = useState('00');
  const insets = useSafeAreaInsets();
  const hourRef = useRef<ScrollViewInstance>(null);
  const minuteRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    if (!visible) return;
    const [h, m] = (value || '09:00').split(':').map(Number);
    setHour(pad(Number.isFinite(h) ? h : 9));
    setMinute(pad(Number.isFinite(m) ? m : 0));
  }, [visible, value]);

  const hours = Array.from({ length: 24 }, (_, i) => pad(i));
  const minutes = Array.from({ length: 60 }, (_, i) => pad(i));
  const scrollTo = (ref: { current: ScrollViewInstance | null }, index: number) =>
    ref.current?.scrollTo({ y: Math.max(0, (index - 2) * ITEM_HEIGHT), animated: false });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modal}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
          <Row style={styles.timeHeader}>
            <T variant="h2">Select time</T>
            <T variant="h2" style={{ color: colors.brand }}>
              {hour}:{minute}
            </T>
          </Row>

          <Row style={styles.timeRow}>
            <View style={styles.timeCol}>
              <T variant="label" style={styles.timeColLabel}>
                Hour
              </T>
              <ScrollView
                ref={hourRef}
                style={styles.timeScroll}
                onContentSizeChange={() => scrollTo(hourRef, Number(hour))}
                showsVerticalScrollIndicator={false}>
                {hours.map((h) => (
                  <Pressable
                    key={h}
                    onPress={() => setHour(h)}
                    style={[styles.timeItem, h === hour && styles.timeItemActive]}>
                    <T
                      style={[
                        styles.timeText,
                        h === hour && { color: colors.brand, fontFamily: fonts.medium },
                      ]}>
                      {h}
                    </T>
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            <View style={styles.timeCol}>
              <T variant="label" style={styles.timeColLabel}>
                Minute
              </T>
              <ScrollView
                ref={minuteRef}
                style={styles.timeScroll}
                onContentSizeChange={() => scrollTo(minuteRef, Number(minute))}
                showsVerticalScrollIndicator={false}>
                {minutes.map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setMinute(m)}
                    style={[styles.timeItem, m === minute && styles.timeItemActive]}>
                    <T
                      style={[
                        styles.timeText,
                        m === minute && { color: colors.brand, fontFamily: fonts.medium },
                      ]}>
                      {m}
                    </T>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </Row>

          <Button
            title="Done"
            onPress={() => {
              onSelect(`${hour}:${minute}`);
              onClose();
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modal: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(16, 24, 40, 0.45)' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 20,
    gap: 12,
    maxHeight: '88%',
    ...shadow,
  },
  header: { justifyContent: 'space-between', alignItems: 'center' },
  monthButton: { padding: 6, borderRadius: 999, backgroundColor: colors.bg },
  weekday: { flex: 1, alignItems: 'center', paddingVertical: 4 },
  weekdayText: { fontSize: 10, fontFamily: fonts.medium, color: colors.faint },
  weekRow: { gap: 0 },
  dayCell: { flex: 1, alignItems: 'center', paddingVertical: 3 },
  dayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleToday: { backgroundColor: colors.brand },
  dayCircleSelected: { backgroundColor: colors.brandSoft },
  dayText: { fontSize: 13, fontFamily: fonts.regular, color: colors.text2 },
  field: {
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
  fieldPressed: { opacity: 0.7 },
  timeHeader: { justifyContent: 'space-between', alignItems: 'center' },
  timeRow: { gap: 12 },
  timeCol: { flex: 1, gap: 6 },
  timeColLabel: { textAlign: 'center' },
  timeScroll: { maxHeight: ITEM_HEIGHT * 6, backgroundColor: colors.bg, borderRadius: 12 },
  timeItem: { height: ITEM_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  timeItemActive: { backgroundColor: colors.brandSoft, borderRadius: 8 },
  timeText: { fontSize: 15, fontFamily: fonts.regular, color: colors.text2 },
});
