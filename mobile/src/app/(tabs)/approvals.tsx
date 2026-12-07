import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Badge, Button, Card, Empty, Input, Loader, Row, Screen, ScreenHeader, Segmented, T } from '@/components/ui';
import { AlertsButton } from '@/components/alerts-button';
import { useAccess } from '@/hooks/use-access';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { colors, shadow } from '@/lib/theme';
import type { LeaveRequest } from '@/lib/types';

type Decision = { request: LeaveRequest; action: 'approve' | 'reject' };

export default function Approvals() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const { isManager } = useAccess();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState(params.tab === 'wfh' ? 'WFH' : 'Leave');
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    if (!isManager) {
      setLoading(false);
      return;
    }
    try {
      setError(null);
      const data = await api.get<LeaveRequest[]>('/api/leave/requests?status=pending');
      setRequests(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load approvals');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isManager]);

  useEffect(() => {
    if (params.tab === 'wfh') setTab('WFH');
    else if (params.tab === 'leave') setTab('Leave');
  }, [params.tab]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(
    () =>
      requests.filter((request) =>
        tab === 'WFH' ? request.leaveType === 'wfh' : request.leaveType !== 'wfh'
      ),
    [requests, tab]
  );

  const openDecision = (request: LeaveRequest, action: Decision['action']) => {
    setReason('');
    setDecision({ request, action });
  };

  const closeDecision = () => {
    setDecision(null);
    setReason('');
  };

  const submitDecision = async () => {
    if (!decision) return;
    const { request, action } = decision;
    setBusyId(request.id);
    setError(null);
    try {
      const trimmed = reason.trim();
      await api.patch(`/api/leave/requests/${request.id}/${action}`, trimmed ? { reason: trimmed } : {});
      setRequests((prev) => prev.filter((item) => item.id !== request.id));
      closeDecision();
    } catch (e) {
      setError(e instanceof Error ? e.message : `Could not ${action} request`);
    } finally {
      setBusyId(null);
    }
  };

  if (!isManager) {
    return (
      <Screen header={<ScreenHeader title="Approvals" right={<AlertsButton />} />}>
        <Empty message="Only managers and admins can review approvals." />
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <ScreenHeader
          title="Approvals"
          subtitle={`${visible.length} pending`}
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
      <Segmented options={['Leave', 'WFH']} value={tab} onChange={setTab} />
      {error ? <T style={{ color: colors.danger }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && visible.length === 0 ? <Empty message={`No pending ${tab.toLowerCase()} requests.`} /> : null}

      {visible.map((request) => (
        <Card key={request.id} style={{ paddingVertical: 12, gap: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T style={{ fontWeight: '600' }}>
              {(request as any).employeeName ?? (request as any).employeeId ?? 'Employee'}
            </T>
            <Badge label={request.leaveType === 'wfh' ? 'WFH' : request.leaveType ?? 'Leave'} tone="brand" />
          </Row>
          <T variant="muted" style={{ fontSize: 13 }}>
            {fmtDate(request.startDate)} → {fmtDate(request.endDate)}
            {request.halfDay ? ' · Half day' : ''}
          </T>
          {request.reason ? (
            <T variant="muted" style={{ fontSize: 13 }}>
              {request.reason}
            </T>
          ) : null}

          <Row style={{ gap: 8 }}>
            <Button
              title="Approve"
              loading={busyId === request.id}
              onPress={() => openDecision(request, 'approve')}
              style={{ flex: 1 }}
            />
            <Button
              title="Reject"
              variant="secondary"
              onPress={() => openDecision(request, 'reject')}
              style={{ flex: 1 }}
            />
          </Row>
        </Card>
      ))}

      <Modal
        visible={decision != null}
        transparent
        animationType="fade"
        onRequestClose={closeDecision}>
        <View style={styles.modal}>
          <Pressable style={styles.backdrop} onPress={closeDecision} />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
            <T variant="h2">
              {decision?.action === 'approve' ? 'Approve request' : 'Reject request'}
            </T>
            <T variant="muted">
              {(decision?.request as any)?.employeeName ??
                (decision?.request as any)?.employeeId ??
                'Employee'}
              {decision ? ` · ${fmtDate(decision.request.startDate)} → ${fmtDate(decision.request.endDate)}` : ''}
            </T>
            <Input
              label="Reason (optional)"
              value={reason}
              onChangeText={setReason}
              placeholder={
                decision?.action === 'approve'
                  ? 'Add a note for the employee (optional)'
                  : 'Why is this being rejected? (optional)'
              }
              multiline
            />
            <Row style={{ gap: 8 }}>
              <Button
                title={decision?.action === 'approve' ? 'Confirm approve' : 'Confirm reject'}
                variant={decision?.action === 'approve' ? 'primary' : 'danger'}
                loading={decision != null && busyId === decision.request.id}
                onPress={() => void submitDecision()}
                style={{ flex: 1 }}
              />
              <Button title="Cancel" variant="ghost" onPress={closeDecision} style={{ flex: 1 }} />
            </Row>
          </View>
        </View>
      </Modal>
    </Screen>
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
    gap: 12,
    ...shadow,
  },
});
