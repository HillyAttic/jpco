import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Button, Card, Empty, Loader, Row, Screen, T } from '@/components/ui';
import { useAttendance } from '@/hooks/use-attendance';
import { fmtClock, fmtDate, fmtDuration, fmtTime, toDate } from '@/lib/format';
import { colors } from '@/lib/theme';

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
    status?.isClockedIn && !status.isOnBreak
      ? Math.max(0, Math.floor((now - fetchedAt) / 1000))
      : 0;
  const elapsed = (status?.elapsedTime ?? 0) + extra;

  return (
    <Screen refresh={{ refreshing: false, onRefresh: () => void refresh() }}>
      <T variant="title">Attendance</T>

      {!status && loading ? (
        <Loader />
      ) : (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="h2">
              {status?.isClockedIn ? (status.isOnBreak ? 'On break' : 'On the clock') : 'Not clocked in'}
            </T>
            {status?.isClockedIn ? (
              <Badge label="Live" tone={status.isOnBreak ? 'warning' : 'success'} />
            ) : null}
          </Row>

          {status?.isClockedIn ? (
            <>
              <T style={styles.timer}>{fmtClock(elapsed)}</T>
              <T variant="muted">
                Clocked in at {fmtTime(status.clockInTime)}
                {status.isOnBreak ? ` · break since ${fmtTime(status.breakStartTime)}` : ''}
              </T>
            </>
          ) : (
            <T variant="muted">Clock in when you start. Location is attached when permitted.</T>
          )}

          {status?.formSubmissionRequired && !status.formSubmitted ? (
            <T style={{ color: colors.warning }}>
              Submit before clocking out: {(status.unsubmittedForms || []).join(', ') || 'daily form'}
            </T>
          ) : null}

          <View style={styles.actions}>
            {!status?.isClockedIn ? (
              <Button title="Clock in" onPress={() => void clockIn()} loading={busy === 'in'} />
            ) : (
              <>
                <Button
                  title={status.isOnBreak ? 'End break' : 'Start break'}
                  variant="secondary"
                  onPress={() => void toggleBreak()}
                  loading={busy === 'break'}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Clock out"
                  variant="danger"
                  onPress={() => void clockOut()}
                  loading={busy === 'out'}
                  style={{ flex: 1 }}
                />
              </>
            )}
          </View>

          {error ? <T style={{ color: colors.danger, fontSize: 14 }}>{error}</T> : null}
          {notice ? <T style={{ color: colors.success, fontSize: 14 }}>{notice}</T> : null}
        </Card>
      )}

      <T variant="h2" style={{ marginTop: 8 }}>
        Last 14 days
      </T>
      {records.length === 0 ? (
        <Empty message="No attendance records yet." />
      ) : (
        records.slice(0, 14).map((record) => {
          const inAt = toDate(record.clockIn);
          const outAt = toDate(record.clockOut);
          const seconds = inAt && outAt ? (outAt.getTime() - inAt.getTime()) / 1000 : 0;
          return (
            <Card key={record.id} style={{ paddingVertical: 12 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T style={{ fontWeight: '600' }}>{fmtDate(record.clockIn)}</T>
                {outAt ? (
                  <T variant="muted">{fmtDuration(seconds)}</T>
                ) : (
                  <Badge label="Open" tone="warning" />
                )}
              </Row>
              <T variant="muted">
                {fmtTime(record.clockIn)} → {outAt ? fmtTime(record.clockOut) : '—'}
                {record.breaks?.length ? ` · ${record.breaks.length} break(s)` : ''}
              </T>
            </Card>
          );
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  timer: { fontSize: 40, fontWeight: '700', color: colors.brand, letterSpacing: 1 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
