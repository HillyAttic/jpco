import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge, Button, Card, Empty, Input, Loader, Row, Screen, T } from '@/components/ui';
import { useSession } from '@/contexts/auth';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { LeaveRequest, LeaveType } from '@/lib/types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default function Leave() {
  const { session } = useSession();
  const uid = session?.user.uid;

  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [typeId, setTypeId] = useState<string | null>(null);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [reason, setReason] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!uid) return;
    try {
      setError(null);
      const [r, t] = await Promise.all([
        api.get<LeaveRequest[]>(`/api/leave/requests?employeeId=${uid}`),
        api.get<LeaveType[]>('/api/leave/types').catch(() => []),
      ]);
      setRequests(Array.isArray(r) ? r : []);
      setTypes(Array.isArray(t) ? t : []);
      if (!typeId && t?.length) setTypeId(t[0].id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load leave');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  const submit = async () => {
    const type = types.find((t) => t.id === typeId);
    if (!uid || !type) return setError('Choose a leave type.');
    if (!DATE_RE.test(start) || !DATE_RE.test(end)) return setError('Use YYYY-MM-DD for dates.');
    if (end < start) return setError('End date must be on or after start date.');
    if (reason.trim().length < 10) return setError('Reason must be at least 10 characters.');

    setSaving(true);
    setError(null);
    try {
      const created = await api.post<LeaveRequest>('/api/leave/requests', {
        employeeId: uid,
        employeeName: session?.profile?.displayName || session?.user.email || '',
        leaveType: type.name,
        leaveTypeId: type.id,
        startDate: new Date(start).toISOString(),
        endDate: new Date(end).toISOString(),
        reason: reason.trim(),
      });
      setRequests((prev) => [created, ...prev]);
      setFormOpen(false);
      setStart('');
      setEnd('');
      setReason('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not submit request');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="h2">Your requests</T>
        <Button
          title={formOpen ? 'Cancel' : 'New request'}
          variant="secondary"
          onPress={() => setFormOpen((v) => !v)}
          style={{ minHeight: 40, paddingHorizontal: 14 }}
        />
      </Row>

      {formOpen ? (
        <Card style={{ gap: 12 }}>
          <T variant="label">Leave type</T>
          <View style={styles.chips}>
            {types.map((type) => (
              <Pressable
                key={type.id}
                onPress={() => setTypeId(type.id)}
                style={[styles.chip, typeId === type.id && styles.chipActive]}>
                <T
                  style={{
                    fontSize: 13,
                    fontWeight: '600',
                    color: typeId === type.id ? colors.brand : colors.muted,
                  }}>
                  {type.name}
                </T>
              </Pressable>
            ))}
            {types.length === 0 ? <T variant="muted">No leave types configured.</T> : null}
          </View>
          <Input label="From (YYYY-MM-DD)" value={start} onChangeText={setStart} placeholder="2026-12-01" />
          <Input label="To (YYYY-MM-DD)" value={end} onChangeText={setEnd} placeholder="2026-12-02" />
          <Input
            label="Reason"
            value={reason}
            onChangeText={setReason}
            placeholder="Reason for leave"
            multiline
          />
          <Button title="Submit request" onPress={() => void submit()} loading={saving} />
        </Card>
      ) : null}

      {error ? <T style={{ color: colors.danger }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && requests.length === 0 ? <Empty message="No leave requests." /> : null}

      {requests.map((request) => (
        <Card key={request.id} style={{ paddingVertical: 12 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T style={{ fontWeight: '600' }}>{request.leaveType || 'Leave'}</T>
            <Badge
              label={request.status}
              tone={
                request.status === 'approved'
                  ? 'success'
                  : request.status === 'rejected'
                    ? 'danger'
                    : 'warning'
              }
            />
          </Row>
          <T variant="muted">
            {fmtDate(request.startDate)} → {fmtDate(request.endDate)}
          </T>
          {request.reason ? <T variant="muted">{request.reason}</T> : null}
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
  },
  chipActive: { backgroundColor: colors.brandSoft, borderColor: colors.brandSoft },
});
