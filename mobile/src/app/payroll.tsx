import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AlertsButton } from '@/components/alerts-button';
import {
  Button,
  Card,
  Empty,
  Input,
  Loader,
  Row,
  Screen,
  ScreenHeader,
  T,
} from '@/components/ui';
import { useAccess } from '@/hooks/use-access';
import { api } from '@/lib/api';
import { shareCsv } from '@/lib/export';
import { loadEmployeeOptions } from '@/lib/options';
import { fmtMoney } from '@/lib/format';
import { colors, fonts } from '@/lib/theme';
import type { FormOption } from '@/lib/access';
import type { SalarySlip } from '@/lib/types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function Payroll() {
  const { can } = useAccess();
  const allowed = can('payrollPanel');

  const [slips, setSlips] = useState<SalarySlip[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [detail, setDetail] = useState<SalarySlip | null>(null);

  const [generating, setGenerating] = useState(false);
  const [employees, setEmployees] = useState<FormOption[]>([]);
  const [employeeIds, setEmployeeIds] = useState<string[]>([]);
  const [month, setMonth] = useState(String(new Date().getMonth() + 1));
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const data = await api.get<SalarySlip[]>('/api/payroll/slips?includeAll=true');
      setSlips(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load salary slips');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  useEffect(() => {
    if (!generating) return;
    loadEmployeeOptions()
      .then(setEmployees)
      .catch(() => setEmployees([]));
  }, [generating]);

  const generate = async () => {
    const monthNumber = Number(month);
    const yearNumber = Number(year);
    if (employeeIds.length === 0) return setFormError('Select at least one employee.');
    if (!Number.isInteger(monthNumber) || monthNumber < 1 || monthNumber > 12) {
      return setFormError('Month must be 1-12.');
    }
    if (!Number.isInteger(yearNumber) || yearNumber < 2020 || yearNumber > 2099) {
      return setFormError('Enter a valid year.');
    }

    setSaving(true);
    setFormError(null);
    try {
      const res = await api.post<{ slips?: SalarySlip[] }>('/api/payroll/generate', {
        employeeIds,
        month: monthNumber - 1,
        year: yearNumber,
      });
      setGenerating(false);
      setEmployeeIds([]);
      setNotice(`Generated ${res?.slips?.length ?? 0} salary slip(s).`);
      await load();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not generate slips');
    } finally {
      setSaving(false);
    }
  };

  const exportSlips = async () => {
    try {
      await shareCsv(`salary-slips-${new Date().toISOString().slice(0, 10)}.csv`, [
        ['Employee', 'Employee ID', 'Month', 'Year', 'Slip number', 'Paid days', 'Total days'],
        ...slips.map((slip) => [
          slip.name ?? '',
          slip.employeeId ?? '',
          slip.month ?? '',
          slip.year ?? '',
          slip.slipNumber ?? '',
          slip.paidDays ?? '',
          slip.totalDaysInMonth ?? '',
        ]),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export salary slips');
    }
  };

  const remove = (slip: SalarySlip) => {
    Alert.alert('Delete salary slip?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await api.del(`/api/payroll/slips/${slip.id}`);
              setDetail(null);
              await load();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not delete slip');
            }
          })();
        },
      },
    ]);
  };

  if (!allowed) {
    return (
      <Screen header={<ScreenHeader title="Payroll Panel" right={<AlertsButton />} />}>
        <Empty message="Only managers and admins can access payroll." />
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <ScreenHeader
          title="Payroll Panel"
          subtitle={loading ? undefined : `${slips.length} salary slip(s)`}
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
      <Row style={{ gap: 8 }}>
        <Button
          title="Generate slips"
          variant="secondary"
          onPress={() => setGenerating(true)}
          style={{ flex: 1 }}
        />
        <Button
          title="Export CSV"
          variant="secondary"
          onPress={() => void exportSlips()}
          style={{ flex: 1 }}
        />
      </Row>

      {notice ? <T style={{ color: colors.success, fontSize: 13 }}>{notice}</T> : null}
      {error ? <T style={{ color: colors.danger, fontSize: 13 }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && !error && slips.length === 0 ? (
        <Empty message="No salary slips yet." />
      ) : null}

      {slips.map((slip) => (
        <Pressable key={slip.id} onPress={() => setDetail(slip)}>
          {({ pressed }) => (
            <Card style={[styles.card, pressed && { opacity: 0.8 }]}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T style={styles.title}>{slip.name ?? slip.employeeId ?? 'Salary slip'}</T>
                  <T variant="muted" style={{ fontSize: 12 }}>
                    {[
                      slip.month != null && slip.year
                        ? `${MONTHS[slip.month]} ${slip.year}`
                        : undefined,
                      slip.slipNumber,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </T>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.faint} />
              </Row>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="muted" style={{ fontSize: 12 }}>
                  Paid days: {slip.paidDays ?? '—'} / {slip.totalDaysInMonth ?? '—'}
                </T>
              </Row>
            </Card>
          )}
        </Pressable>
      ))}

      {/* Generate modal */}
      <Modal
        visible={generating}
        transparent
        animationType="fade"
        onRequestClose={() => setGenerating(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <T variant="h2">Generate salary slips</T>
              <Pressable onPress={() => setGenerating(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={{ gap: 12 }}>
                <Row style={{ gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="Month (1-12)"
                      value={month}
                      onChangeText={setMonth}
                      keyboardType="numeric"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="Year"
                      value={year}
                      onChangeText={setYear}
                      keyboardType="numeric"
                    />
                  </View>
                </Row>

                <T variant="label">Employees</T>
                {employees.length === 0 ? (
                  <T variant="muted" style={{ fontSize: 12 }}>
                    Loading employees…
                  </T>
                ) : (
                  <View style={styles.chips}>
                    {employees.map((employee) => {
                      const active = employeeIds.includes(employee.value);
                      return (
                        <Pressable
                          key={employee.value}
                          onPress={() =>
                            setEmployeeIds((prev) =>
                              active
                                ? prev.filter((id) => id !== employee.value)
                                : [...prev, employee.value]
                            )
                          }
                          style={[styles.chip, active && styles.chipActive]}>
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
                    })}
                  </View>
                )}
              </View>
            </ScrollView>

            {formError ? <T style={{ color: colors.danger, fontSize: 13 }}>{formError}</T> : null}

            <Row style={{ gap: 8 }}>
              <Button
                title="Cancel"
                variant="ghost"
                onPress={() => setGenerating(false)}
                style={{ flex: 1 }}
              />
              <Button title="Generate" loading={saving} onPress={() => void generate()} style={{ flex: 1 }} />
            </Row>
          </View>
        </View>
      </Modal>

      {/* Slip detail modal */}
      <Modal
        visible={Boolean(detail)}
        transparent
        animationType="fade"
        onRequestClose={() => setDetail(null)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <T variant="h2">{detail?.name ?? detail?.employeeId ?? 'Salary slip'}</T>
                <T variant="muted" style={{ fontSize: 12 }}>
                  {[
                    detail?.month != null && detail?.year
                      ? `${MONTHS[detail.month]} ${detail.year}`
                      : undefined,
                    detail?.slipNumber,
                    detail?.designation,
                    detail?.department,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </T>
              </View>
              <Pressable onPress={() => setDetail(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={{ gap: 12 }}>
                <Row style={{ gap: 8 }}>
                  <Metric label="Paid days" value={String(detail?.paidDays ?? '—')} />
                  <Metric label="Total days" value={String(detail?.totalDaysInMonth ?? '—')} />
                </Row>

                <Breakdown title="Salary breakup" data={detail?.salaryBreakup} money />
                <Breakdown title="Attendance" data={detail?.attendanceBreakdown} />
              </View>
            </ScrollView>

            <Row style={{ gap: 8 }}>
              <Button
                title="Delete slip"
                variant="danger"
                onPress={() => detail && remove(detail)}
                style={{ flex: 1 }}
              />
              <Button
                title="Close"
                variant="secondary"
                onPress={() => setDetail(null)}
                style={{ flex: 1 }}
              />
            </Row>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <T style={styles.metricValue}>{value}</T>
      <T variant="label">{label}</T>
    </View>
  );
}

function Breakdown({
  title,
  data,
  money,
}: {
  title: string;
  data?: Record<string, number>;
  money?: boolean;
}) {
  const entries = Object.entries(data ?? {});
  if (entries.length === 0) return null;
  return (
    <View style={{ gap: 8 }}>
      <T variant="h2">{title}</T>
      <Card style={{ gap: 6, paddingVertical: 10 }}>
        {entries.map(([key, value]) => (
          <Row key={key} style={{ justifyContent: 'space-between' }}>
            <T variant="muted" style={{ fontSize: 13 }}>
              {key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}
            </T>
            <T style={{ fontSize: 13, fontFamily: fonts.medium }}>
              {money ? fmtMoney(value) : String(value)}
            </T>
          </Row>
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8, paddingVertical: 14 },
  title: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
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
  metric: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.bg,
    gap: 2,
  },
  metricValue: { fontFamily: fonts.bold, fontSize: 18, color: colors.text },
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
});
