import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { Badge, Button, Card, Empty, Input, Loader, Row, Screen, ScreenHeader, Segmented, T } from '@/components/ui';
import { AlertsButton } from '@/components/alerts-button';
import { useAccess } from '@/hooks/use-access';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { LeaveRequest } from '@/lib/types';

export default function Approvals() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const { isManager } = useAccess();
  const [tab, setTab] = useState(params.tab === 'wfh' ? 'WFH' : 'Leave');
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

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

  const approve = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await api.patch(`/api/leave/requests/${id}/approve`, {});
      setRequests((prev) => prev.filter((request) => request.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not approve request');
    } finally {
      setBusyId(null);
    }
  };

  const reject = async (id: string) => {
    if (!rejectReason.trim()) {
      setError('A rejection reason is required');
      return;
    }
    setBusyId(id);
    setError(null);
    try {
      await api.patch(`/api/leave/requests/${id}/reject`, { reason: rejectReason.trim() });
      setRequests((prev) => prev.filter((request) => request.id !== id));
      setRejectId(null);
      setRejectReason('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reject request');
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

          {rejectId === request.id ? (
            <Card style={{ gap: 8 }}>
              <Input
                label="Rejection reason"
                value={rejectReason}
                onChangeText={setRejectReason}
                placeholder="Why is this being rejected?"
                multiline
              />
              <Row style={{ gap: 8 }}>
                <Button
                  title="Confirm reject"
                  variant="danger"
                  loading={busyId === request.id}
                  onPress={() => void reject(request.id)}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Cancel"
                  variant="ghost"
                  onPress={() => {
                    setRejectId(null);
                    setRejectReason('');
                  }}
                  style={{ flex: 1 }}
                />
              </Row>
            </Card>
          ) : (
            <Row style={{ gap: 8 }}>
              <Button
                title="Approve"
                loading={busyId === request.id}
                onPress={() => void approve(request.id)}
                style={{ flex: 1 }}
              />
              <Button
                title="Reject"
                variant="secondary"
                onPress={() => {
                  setRejectId(request.id);
                  setRejectReason('');
                }}
                style={{ flex: 1 }}
              />
            </Row>
          )}
        </Card>
      ))}
    </Screen>
  );
}
