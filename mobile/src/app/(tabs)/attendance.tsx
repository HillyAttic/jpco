import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Badge,
  Card,
  Empty,
  Row,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatCard,
  T,
} from '@/components/ui';
import { AlertsButton } from '@/components/alerts-button';
import { useAttendance } from '@/hooks/use-attendance';
import { fmtClock, fmtDate, fmtDuration, fmtTime, toDate } from '@/lib/format';
import { colors, fonts } from '@/lib/theme';

export default function Attendance() {
  const { status, records, loading, busy, error, notice, refresh, clockIn, clockOut, toggleBreak } =
    useAttendance();
  const [now, setNow] = useState(Date.now());
  const [fetchedAt, setFetchedAt] = useState(Date.now());

  useEffect(() => {
    setFetchedAt(Date.now());
  }, [status]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const extra =
    status?.isClockedIn && !status.isOnBreak ? Math.max(0, Math.floor((now - fetchedAt) / 1000)) : 0;
  const elapsed = (status?.elapsedTime ?? 0) + extra;
  const onBreak = Boolean(status?.isOnBreak);

  return (
    <Screen
      header={
        <ScreenHeader
          title="Attendance"
          subtitle={fmtDate(new Date())}
          right={<AlertsButton />}
        />
      }
      refresh={{ refreshing: false, onRefresh: () => void refresh() }}>
      <View style={styles.hero}>
        <View style={styles.heroCircle} />

        <Row style={{ justifyContent: 'space-between' }}>
          <T style={styles.heroLabel}>TODAY</T>
          <Badge
            label={status?.isClockedIn ? (onBreak ? 'On break' : 'Clocked in') : 'Not clocked in'}
            tone={status?.isClockedIn ? (onBreak ? 'warning' : 'onBrand') : 'onBrand'}
          />
        </Row>

        <T style={styles.timer}>{status?.isClockedIn ? fmtClock(elapsed) : '00:00:00'}</T>
        <T style={styles.heroSub}>
          {status?.isClockedIn
            ? onBreak
              ? `Break started at ${fmtTime(status.breakStartTime)}`
              : `Clocked in at ${fmtTime(status.clockInTime)}`
            : 'Clock in when you start your day.'}
        </T>

        <Row style={styles.heroActions}>
          {!status?.isClockedIn ? (
            <Pressable
              onPress={() => void clockIn()}
              disabled={busy === 'in'}
              style={({ pressed }) => [styles.solidBtn, pressed && { opacity: 0.85 }]}>
              {busy === 'in' ? (
                <T style={styles.solidBtnText}>Clocking in…</T>
              ) : (
                <>
                  <Ionicons name="log-in-outline" size={18} color={colors.brand} />
                  <T style={styles.solidBtnText}>Clock in</T>
                </>
              )}
            </Pressable>
          ) : (
            <>
              <Pressable
                onPress={() => void toggleBreak()}
                disabled={busy === 'break'}
                style={({ pressed }) => [styles.ghostBtn, pressed && { opacity: 0.75 }]}>
                <Ionicons name={onBreak ? 'play' : 'pause'} size={16} color="#fff" />
                <T style={styles.ghostBtnText}>
                  {busy === 'break' ? '…' : onBreak ? 'End break' : 'Break'}
                </T>
              </Pressable>
              <Pressable
                onPress={() => void clockOut()}
                disabled={busy === 'out'}
                style={({ pressed }) => [styles.solidBtn, pressed && { opacity: 0.85 }]}>
                <Ionicons name="log-out-outline" size={18} color={colors.danger} />
                <T style={[styles.solidBtnText, { color: colors.danger }]}>
                  {busy === 'out' ? 'Clocking out…' : 'Clock out'}
                </T>
              </Pressable>
            </>
          )}
        </Row>
      </View>

      {status?.formSubmissionRequired && !status.formSubmitted ? (
        <Card style={{ borderColor: '#FDE7C7', backgroundColor: colors.warningSoft }}>
          <T style={{ color: colors.warning, fontFamily: fonts.medium, fontSize: 13 }}>
            Submit before clocking out: {(status.unsubmittedForms || []).join(', ') || 'daily form'}
          </T>
        </Card>
      ) : null}

      {error ? (
        <T style={{ color: colors.danger, fontSize: 13, fontFamily: fonts.medium }}>{error}</T>
      ) : null}
      {notice ? (
        <T style={{ color: colors.success, fontSize: 13, fontFamily: fonts.medium }}>{notice}</T>
      ) : null}

      <Row style={{ gap: 10, alignItems: 'stretch' }}>
        <StatCard
          title="Worked"
          value={fmtDuration(elapsed)}
          icon={<Ionicons name="time-outline" size={17} color={colors.brand} />}
          tint={colors.brandSoft}
          iconColor={colors.text}
        />
        <StatCard
          title="Break"
          value={fmtDuration((status?.breakDuration ?? 0) / 1000)}
          icon={<Ionicons name="cafe-outline" size={17} color={colors.warning} />}
          tint={colors.warningSoft}
          iconColor={colors.text}
        />
        <StatCard
          title="Status"
          value={status?.isClockedIn ? (onBreak ? 'Break' : 'On') : 'Off'}
          icon={
            <Ionicons
              name="pulse-outline"
              size={17}
              color={status?.isClockedIn ? colors.success : colors.faint}
            />
          }
          tint={status?.isClockedIn ? colors.successSoft : '#F3F4F6'}
          iconColor={colors.text}
        />
      </Row>

      <SectionHeader title="Recent days" />
      {loading && records.length === 0 ? (
        <Card>
          <T variant="muted">Loading…</T>
        </Card>
      ) : records.length === 0 ? (
        <Empty message="No attendance records yet." />
      ) : (
        <Card style={{ paddingVertical: 2, paddingHorizontal: 0, gap: 0 }}>
          {records.slice(0, 14).map((record, index) => {
            const inAt = toDate(record.clockIn);
            const outAt = toDate(record.clockOut);
            const seconds = inAt && outAt ? (outAt.getTime() - inAt.getTime()) / 1000 : 0;
            return (
              <View key={record.id} style={[styles.historyRow, index > 0 && styles.historyBorder]}>
                <View style={styles.dayChip}>
                  <T style={styles.dayNum}>{inAt ? inAt.getDate() : '—'}</T>
                  <T style={styles.dayMonth}>
                    {inAt
                      ? ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][
                          inAt.getMonth()
                        ]
                      : ''}
                  </T>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <T style={styles.historyTime}>
                    {fmtTime(record.clockIn)} → {outAt ? fmtTime(record.clockOut) : '—'}
                  </T>
                  <T variant="muted" style={{ fontSize: 12 }}>
                    {record.breaks?.length
                      ? `${record.breaks.length} break${record.breaks.length > 1 ? 's' : ''}`
                      : 'No breaks'}
                  </T>
                </View>
                {outAt ? (
                  <T style={styles.duration}>{fmtDuration(seconds)}</T>
                ) : (
                  <Badge label="Open" tone="warning" />
                )}
              </View>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: colors.brand,
    borderRadius: 22,
    padding: 22,
    gap: 8,
    overflow: 'hidden',
    shadowColor: colors.brand,
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  heroCircle: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(255,255,255,0.07)',
    top: -110,
    right: -70,
  },
  heroLabel: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 11,
    fontFamily: fonts.medium,
    letterSpacing: 1,
  },
  timer: {
    fontSize: 38,
    lineHeight: 46,
    fontFamily: fonts.bold,
    color: '#fff',
    letterSpacing: -0.8,
    marginTop: 4,
  },
  heroSub: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontFamily: fonts.regular },
  heroActions: { marginTop: 16, gap: 10 },
  solidBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingVertical: 12,
  },
  solidBtnText: { color: colors.brand, fontFamily: fonts.medium, fontSize: 14.5 },
  ghostBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: 12,
    paddingVertical: 12,
  },
  ghostBtnText: { color: '#fff', fontFamily: fonts.medium, fontSize: 14.5 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  historyBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  dayChip: {
    width: 42,
    height: 46,
    borderRadius: 10,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNum: { fontSize: 16, fontFamily: fonts.bold, color: colors.text, lineHeight: 18 },
  dayMonth: { fontSize: 9, fontFamily: fonts.medium, color: colors.muted, letterSpacing: 0.5 },
  historyTime: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  duration: { fontFamily: fonts.medium, fontSize: 13, color: colors.muted },
});
