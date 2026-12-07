import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertsButton } from '@/components/alerts-button';
import {
  DatePickerModal,
  displayDate,
  PickerField,
} from '@/components/pickers';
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
  StatCard,
  T,
} from '@/components/ui';
import { useAccess } from '@/hooks/use-access';
import { api, peekCache } from '@/lib/api';
import { shareCsv } from '@/lib/export';
import { colors, fonts } from '@/lib/theme';

interface TemplateField {
  id: string;
  type: string;
  label: string;
  placeholder?: string;
  helpText?: string;
  required?: boolean;
  options?: (string | { value: string; label: string })[];
  description?: string;
  fields?: TemplateField[];
}

interface Template {
  id: string;
  title: string;
  description?: string;
  category?: string;
  fields: TemplateField[];
  submissionCount?: number;
}

interface Submission {
  id: string;
  data?: Record<string, any>;
  submitterName?: string;
  submitterEmail?: string;
  submittedAt?: string;
  files?: unknown[];
  isRead?: boolean;
  isFlagged?: boolean;
}

interface Analytics {
  totalAssigned: number;
  submittedCount: number;
  notSubmittedCount: number;
}

const optionList = (field: TemplateField) =>
  (field.options ?? []).map((option) =>
    typeof option === 'string' ? { value: option, label: option } : option
  );

function allFields(fields: TemplateField[]): TemplateField[] {
  return fields.flatMap((field) =>
    field.type === 'section' ? allFields(field.fields ?? []) : [field]
  );
}

const isBlank = (value: unknown) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);

const dayKey = (value?: string) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Unknown date';
};

const fmtDateTime = (value?: string) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '—';
  return `${date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  })} · ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};

function displayValue(field: TemplateField, value: unknown): string {
  if (isBlank(value)) return '—';
  if (Array.isArray(value)) {
    return value
      .map((entry) =>
        typeof entry === 'string'
          ? optionList(field).find((option) => option.value === entry)?.label ?? entry
          : String(entry)
      )
      .join(', ');
  }
  if (field.type === 'checkbox' || typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

export default function MisTracker() {
  const PAGE_SIZE = 100;
  const insets = useSafeAreaInsets();
  const { can } = useAccess();
  const allowed = can('misTracker');

  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [formPickerOpen, setFormPickerOpen] = useState(false);
  const [template, setTemplate] = useState<Template | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [query, setQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [datePicker, setDatePicker] = useState<'start' | 'end' | null>(null);
  const [detail, setDetail] = useState<Submission | null>(null);

  // Form fill modal
  const [form, setForm] = useState<Template | null>(null);
  const [values, setValues] = useState<Record<string, any>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const refresh = () => setReloadKey((key) => key + 1);

  const loadForms = useCallback(async () => {
    try {
      setError(null);
      // Config and templates are independent — fetch them together.
      const [config, res] = await Promise.all([
        api
          .get<{ success?: boolean; data?: { hasSheetAccess?: boolean; allowedFormIds?: string[] | null; dailyFormTemplateId?: string } }>(
            '/api/mis-config'
          )
          .catch(() => null),
        api.get<{ templates?: Template[] } | Template[]>('/api/forms/templates?status=published'),
      ]);
      if (config && config.data && config.data.hasSheetAccess === false) {
        setTemplates([]);
        return;
      }
      const list = Array.isArray(res) ? res : res?.templates ?? [];
      const allowedIds = config?.data?.allowedFormIds;
      const filtered =
        Array.isArray(allowedIds) ? list.filter((entry) => allowedIds.includes(entry.id)) : list;
      setTemplates(filtered);
      setSelectedFormId((current) => {
        if (current && filtered.some((entry) => entry.id === current)) return current;
        const preferred = config?.data?.dailyFormTemplateId;
        if (preferred && filtered.some((entry) => entry.id === preferred)) return preferred;
        return filtered[0]?.id ?? null;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load forms');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadForms();
    }, [loadForms])
  );

  useEffect(() => {
    if (!selectedFormId) {
      setTemplate(null);
      setSubmissions([]);
      setAnalytics(null);
      setHasMore(false);
      return;
    }
    const templateKey = `/api/forms/templates/${selectedFormId}`;
    const submissionsKey = `/api/forms/submissions?formId=${selectedFormId}&limit=${PAGE_SIZE}&page=1`;
    const analyticsKey = `/api/mis-tracker/analytics?formId=${selectedFormId}`;

    // Paint whatever is cached before the network round-trip finishes.
    const cachedTemplate = peekCache<{ template?: Template } | Template>(templateKey);
    const cachedSubs = peekCache<{ submissions?: Submission[] } | Submission[]>(submissionsKey);
    const cachedAnalytics = peekCache<{ data?: Analytics }>(analyticsKey);
    if (cachedTemplate) {
      setTemplate(((cachedTemplate as { template?: Template })?.template ?? cachedTemplate) as Template);
    }
    if (cachedSubs) {
      setSubmissions(Array.isArray(cachedSubs) ? cachedSubs : cachedSubs?.submissions ?? []);
    }
    if (cachedAnalytics) setAnalytics(cachedAnalytics.data ?? null);

    let cancelled = false;
    void (async () => {
      try {
        const [templateRes, submissionsRes, analyticsRes] = await Promise.all([
          api.get<{ template?: Template } | Template>(templateKey),
          api
            .get<{ submissions?: Submission[] } | Submission[]>(submissionsKey)
            .catch(() => ({ submissions: [] })),
          api.get<{ data?: Analytics }>(analyticsKey).catch(() => null),
        ]);
        if (cancelled) return;
        const loadedTemplate =
          (templateRes as { template?: Template })?.template ?? (templateRes as Template);
        const loadedSubmissions = Array.isArray(submissionsRes)
          ? submissionsRes
          : submissionsRes?.submissions ?? [];
        setTemplate(loadedTemplate ?? null);
        setSubmissions(loadedSubmissions);
        setAnalytics(analyticsRes?.data ?? null);
        setPage(1);
        setHasMore(loadedSubmissions.length >= PAGE_SIZE);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load MIS data');
      } finally {
        if (!cancelled) setRefreshing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedFormId, reloadKey]);

  const loadMore = async () => {
    if (!selectedFormId || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const res = await api.get<{ submissions?: Submission[] } | Submission[]>(
        `/api/forms/submissions?formId=${selectedFormId}&limit=${PAGE_SIZE}&page=${next}`
      );
      const list = Array.isArray(res) ? res : res?.submissions ?? [];
      setSubmissions((prev) => [...prev, ...list]);
      setPage(next);
      setHasMore(list.length >= PAGE_SIZE);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load more submissions');
    } finally {
      setLoadingMore(false);
    }
  };

  const matchesFilters = (submission: Submission) => {
    const needle = query.trim().toLowerCase();
    if (needle) {
      const name = submission.submitterName?.toLowerCase() ?? '';
      const email = submission.submitterEmail?.toLowerCase() ?? '';
      if (!name.includes(needle) && !email.includes(needle)) return false;
    }
    const submitted = submission.submittedAt ? new Date(submission.submittedAt) : null;
    if (!submitted || Number.isNaN(submitted.getTime())) return true;
    if (startDate && submitted < new Date(`${startDate}T00:00:00`)) return false;
    if (endDate && submitted > new Date(`${endDate}T23:59:59`)) return false;
    return true;
  };

  const filtered = useMemo(() => {
    return submissions
      .filter(matchesFilters)
      .sort((a, b) => {
        const aTime = a.submittedAt ? new Date(a.submittedAt).getTime() : 0;
        const bTime = b.submittedAt ? new Date(b.submittedAt).getTime() : 0;
        return bTime - aTime;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submissions, query, startDate, endDate]);

  const grouped = useMemo(() => {
    const groups: { label: string; items: Submission[] }[] = [];
    filtered.forEach((submission) => {
      const label = dayKey(submission.submittedAt);
      const group = groups.find((entry) => entry.label === label);
      if (group) group.items.push(submission);
      else groups.push({ label, items: [submission] });
    });
    return groups;
  }, [filtered]);

  const selectForm = (id: string) => {
    setSelectedFormId(id);
    setFormPickerOpen(false);
    setQuery('');
    setStartDate('');
    setEndDate('');
  };

  const deleteSubmission = async (submission: Submission) => {
    setDetail(null);
    setSubmissions((prev) => prev.filter((entry) => entry.id !== submission.id));
    try {
      await api.del(`/api/forms/submissions/${submission.id}`);
      setNotice('Submission deleted.');
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete submission');
      refresh();
    }
  };

  const exportSubmissions = async () => {
    if (!template || !selectedFormId) return;
    const fields = allFields(template.fields ?? []);
    try {
      // The screen only loads the first page for speed; export the full set.
      let rows = filtered;
      if (hasMore) {
        const res = await api.get<{ submissions?: Submission[] } | Submission[]>(
          `/api/forms/submissions?formId=${selectedFormId}&limit=10000&page=1`
        );
        const all = Array.isArray(res) ? res : res?.submissions ?? [];
        rows = all.filter(matchesFilters);
      }
      await shareCsv(`mis-${template.title.replace(/\s+/g, '-').toLowerCase()}.csv`, [
        ['Submitted at', 'Name', 'Email', ...fields.map((field) => field.label)],
        ...rows.map((submission) => [
          submission.submittedAt ?? '',
          submission.submitterName ?? '',
          submission.submitterEmail ?? '',
          ...fields.map((field) => displayValue(field, submission.data?.[field.id])),
        ]),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export submissions');
    }
  };

  const openForm = (selectedTemplate: Template) => {
    const initial: Record<string, any> = {};
    allFields(selectedTemplate.fields ?? []).forEach((field) => {
      if (field.type === 'checkbox' && optionList(field).length === 0) initial[field.id] = false;
      else if (field.type === 'multiselect' || field.type === 'checkbox') initial[field.id] = [];
    });
    setValues(initial);
    setForm(selectedTemplate);
    setFormError(null);
    setNotice(null);
  };

  const submit = async () => {
    if (!form) return;
    for (const field of allFields(form.fields ?? [])) {
      if (field.required && isBlank(values[field.id])) {
        setFormError(`${field.label} is required.`);
        return;
      }
    }
    const data: Record<string, any> = {};
    allFields(form.fields ?? []).forEach((field) => {
      let value = values[field.id];
      if (isBlank(value) && field.type !== 'checkbox') return;
      if (field.type === 'number' && value !== '' && value !== undefined && value !== null) {
        value = Number(value);
      }
      data[field.id] = value;
    });

    setSubmitting(true);
    setFormError(null);
    try {
      await api.post('/api/forms/submissions', { formId: form.id, data });
      setForm(null);
      setNotice(`Submitted ${form.title}.`);
      refresh();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not submit form');
    } finally {
      setSubmitting(false);
    }
  };

  if (!allowed) {
    return (
      <Screen header={<ScreenHeader title="MIS Tracker" right={<AlertsButton />} />}>
        <Empty message="You don't have access to the MIS tracker." />
      </Screen>
    );
  }

  const selectedTemplate = templates.find((entry) => entry.id === selectedFormId);

  return (
    <Screen
      header={
        <ScreenHeader
          title="MIS Tracker"
          subtitle="View and manage form submissions"
          right={<AlertsButton />}
        />
      }
      refresh={{
        refreshing,
        onRefresh: () => {
          setRefreshing(true);
          refresh();
        },
      }}>
      {notice ? <T style={{ color: colors.success, fontSize: 13 }}>{notice}</T> : null}
      {error ? <T style={{ color: colors.danger, fontSize: 13 }}>{error}</T> : null}

      {templates.length > 0 ? (
        <Row style={{ gap: 8 }}>
          <View style={{ flex: 1 }}>
            <PickerField
              label="Form"
              value={selectedTemplate?.title ?? ''}
              placeholder="Choose a form"
              icon="chevron-down"
              onPress={() => setFormPickerOpen(true)}
            />
          </View>
          {template ? (
            <Button
              title="Fill"
              variant="secondary"
              onPress={() => openForm(template)}
              style={{ alignSelf: 'flex-end', height: 46 }}
            />
          ) : null}
        </Row>
      ) : null}

      {loading ? <Loader /> : null}
      {!loading && templates.length === 0 ? (
        <Empty message="No published forms available." />
      ) : null}

      {analytics ? (
        <Row style={{ gap: 8 }}>
          <StatCard
            title="Assigned"
            value={analytics.totalAssigned}
            icon={<Ionicons name="people-outline" size={17} color={colors.brand} />}
            tint={colors.brandSoft}
            iconColor={colors.brand}
          />
          <StatCard
            title="Submitted"
            value={analytics.submittedCount}
            icon={<Ionicons name="checkmark-circle-outline" size={17} color={colors.success} />}
            tint={colors.successSoft}
            iconColor={colors.success}
          />
          <StatCard
            title="Pending"
            value={analytics.notSubmittedCount}
            icon={<Ionicons name="time-outline" size={17} color={colors.warning} />}
            tint={colors.warningSoft}
            iconColor={colors.warning}
          />
        </Row>
      ) : null}

      {template ? (
        <>
          <Row style={{ gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Input
                value={query}
                onChangeText={setQuery}
                placeholder="Search name or email…"
                autoCapitalize="none"
              />
            </View>
            <Button
              title="Export"
              variant="secondary"
              onPress={() => void exportSubmissions()}
              style={{ alignSelf: 'flex-end', height: 46 }}
            />
          </Row>

          <Row style={{ gap: 8, alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <PickerField
                label="From"
                value={displayDate(startDate)}
                placeholder="Any date"
                onPress={() => setDatePicker('start')}
              />
            </View>
            <View style={{ flex: 1 }}>
              <PickerField
                label="To"
                value={displayDate(endDate)}
                placeholder="Any date"
                onPress={() => setDatePicker('end')}
              />
            </View>
          </Row>

          <T variant="muted" style={{ fontSize: 13 }}>
            Submissions ({filtered.length})
          </T>

          {filtered.length === 0 ? <Empty message="No submissions found." /> : null}

          {grouped.map((group) => (
            <View key={group.label} style={{ gap: 8 }}>
              <Row
                style={{
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingTop: 4,
                }}>
                <T style={styles.groupTitle}>{group.label}</T>
                <T variant="muted" style={{ fontSize: 12 }}>
                  {group.items.length} submission(s)
                </T>
              </Row>

              {group.items.map((submission) => (
                <Pressable key={submission.id} onPress={() => setDetail(submission)}>
                  {({ pressed }) => (
                    <Card style={[styles.card, pressed && { opacity: 0.85 }]}>
                      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <View style={{ flex: 1, gap: 2 }}>
                          <T style={styles.name}>{submission.submitterName || 'Anonymous'}</T>
                          <T variant="muted" style={{ fontSize: 12 }}>
                            {submission.submitterEmail || 'No email'}
                          </T>
                        </View>
                        <Row style={{ gap: 6 }}>
                          {!submission.isRead ? <Badge label="New" tone="warning" /> : null}
                          {submission.isFlagged ? <Badge label="Flagged" tone="danger" /> : null}
                        </Row>
                      </Row>

                      <Row style={{ gap: 12, flexWrap: 'wrap' }}>
                        <Row style={{ gap: 4, alignItems: 'center' }}>
                          <Ionicons name="time-outline" size={13} color={colors.faint} />
                          <T variant="muted" style={{ fontSize: 12 }}>
                            {fmtDateTime(submission.submittedAt)}
                          </T>
                        </Row>
                        {submission.files && submission.files.length > 0 ? (
                          <Row style={{ gap: 4, alignItems: 'center' }}>
                            <Ionicons name="attach-outline" size={13} color={colors.faint} />
                            <T variant="muted" style={{ fontSize: 12 }}>
                              {submission.files.length} file(s)
                            </T>
                          </Row>
                        ) : null}
                      </Row>
                    </Card>
                  )}
                </Pressable>
              ))}
            </View>
          ))}

          {hasMore ? (
            <Button
              title={loadingMore ? 'Loading…' : 'Load older submissions'}
              variant="secondary"
              loading={loadingMore}
              onPress={() => void loadMore()}
            />
          ) : null}
        </>
      ) : null}

      {/* Form picker */}
      <Modal
        visible={formPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFormPickerOpen(false)}>
        <View style={styles.centerBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setFormPickerOpen(false)} />
          <View style={styles.pickerSheet}>
            <T variant="h2">Choose form</T>
            <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 6 }}>
              {templates.map((entry) => {
                const active = entry.id === selectedFormId;
                return (
                  <Pressable
                    key={entry.id}
                    onPress={() => selectForm(entry.id)}
                    style={[styles.pickerItem, active && styles.chipActive]}>
                    <View style={{ flex: 1, gap: 1 }}>
                      <T style={{ fontFamily: fonts.medium, fontSize: 13.5 }}>{entry.title}</T>
                      <T variant="muted" style={{ fontSize: 11 }}>
                        {entry.submissionCount ?? 0} submissions
                      </T>
                    </View>
                    {active ? <Ionicons name="checkmark" size={16} color={colors.brand} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Submission detail */}
      <Modal
        visible={detail !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setDetail(null)}>
        <View style={styles.modal}>
          <Pressable style={styles.backdropFill} onPress={() => setDetail(null)} />
          <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
            <View style={styles.grabber} />
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="h2">{detail?.submitterName || 'Anonymous'}</T>
                <T variant="muted" style={{ fontSize: 12 }}>
                  {detail ? fmtDateTime(detail.submittedAt) : ''}
                </T>
              </View>
              <Pressable hitSlop={10} onPress={() => setDetail(null)}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 8 }}>
              {template && detail
                ? allFields(template.fields ?? []).map((field) => (
                    <View key={field.id} style={{ gap: 2 }}>
                      <T variant="muted" style={{ fontSize: 11 }}>
                        {field.label}
                      </T>
                      <T style={{ fontSize: 13.5 }}>
                        {displayValue(field, detail.data?.[field.id])}
                      </T>
                    </View>
                  ))
                : null}
              {detail?.files && detail.files.length > 0 ? (
                <T variant="muted" style={{ fontSize: 12 }}>
                  {detail.files.length} file(s) attached — view on the web app.
                </T>
              ) : null}
            </ScrollView>

            <Button
              title="Delete submission"
              variant="danger"
              onPress={() => detail && void deleteSubmission(detail)}
            />
          </View>
        </View>
      </Modal>

      {/* Fill form modal */}
      <Modal
        visible={Boolean(form)}
        transparent
        animationType="fade"
        onRequestClose={() => setForm(null)}>
        <View style={styles.centerBackdrop}>
          <View style={styles.formSheet}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <T variant="h2">{form?.title}</T>
                {form?.description ? (
                  <T variant="muted" style={{ fontSize: 12 }}>
                    {form.description}
                  </T>
                ) : null}
              </View>
              <Pressable onPress={() => setForm(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={{ gap: 14 }}>
                {form ? (
                  <FieldList
                    fields={form.fields ?? []}
                    values={values}
                    onChange={(id, value) => setValues((prev) => ({ ...prev, [id]: value }))}
                  />
                ) : null}
              </View>
            </ScrollView>

            {formError ? <T style={{ color: colors.danger, fontSize: 13 }}>{formError}</T> : null}

            <Row style={{ gap: 8 }}>
              <Button
                title="Cancel"
                variant="ghost"
                onPress={() => setForm(null)}
                style={{ flex: 1 }}
              />
              <Button
                title="Submit form"
                loading={submitting}
                onPress={() => void submit()}
                style={{ flex: 1 }}
              />
            </Row>
          </View>
        </View>
      </Modal>

      <DatePickerModal
        visible={datePicker !== null}
        value={datePicker === 'end' ? endDate : startDate}
        onClose={() => setDatePicker(null)}
        onSelect={(date) => (datePicker === 'end' ? setEndDate(date) : setStartDate(date))}
      />
    </Screen>
  );
}

function FieldList({
  fields,
  values,
  onChange,
}: {
  fields: TemplateField[];
  values: Record<string, any>;
  onChange: (id: string, value: any) => void;
}) {
  return (
    <>
      {fields.map((field) => {
        if (field.type === 'section') {
          return (
            <View key={field.id} style={{ gap: 8, marginTop: 4 }}>
              <T variant="h2">{field.label}</T>
              {field.description ? (
                <T variant="muted" style={{ fontSize: 12 }}>
                  {field.description}
                </T>
              ) : null}
              <FieldList fields={field.fields ?? []} values={values} onChange={onChange} />
            </View>
          );
        }
        return (
          <FieldInput
            key={field.id}
            field={field}
            value={values[field.id]}
            onChange={(value) => onChange(field.id, value)}
          />
        );
      })}
    </>
  );
}

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: TemplateField;
  value: any;
  onChange: (value: any) => void;
}) {
  const options = optionList(field);

  if (field.type === 'file') {
    return (
      <View style={{ gap: 4 }}>
        <T variant="label">{field.label}</T>
        <T variant="muted" style={{ fontSize: 12 }}>
          File uploads are not supported in the app. Use the web form for this field.
        </T>
      </View>
    );
  }

  if (field.type === 'select' || field.type === 'radio') {
    return (
      <View style={{ gap: 8 }}>
        <T variant="label">
          {field.label}
          {field.required ? ' *' : ''}
        </T>
        <View style={styles.chips}>
          {options.map((option) => {
            const active = value === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => onChange(active ? '' : option.value)}
                style={[styles.chip, active && styles.chipActive]}>
                <T
                  style={{
                    fontSize: 12,
                    fontFamily: fonts.medium,
                    color: active ? colors.brand : colors.muted,
                  }}>
                  {option.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  if (field.type === 'multiselect' || (field.type === 'checkbox' && options.length > 0)) {
    const selected: string[] = Array.isArray(value) ? value : [];
    return (
      <View style={{ gap: 8 }}>
        <T variant="label">
          {field.label}
          {field.required ? ' *' : ''}
        </T>
        <View style={styles.chips}>
          {options.map((option) => {
            const active = selected.includes(option.value);
            return (
              <Pressable
                key={option.value}
                onPress={() =>
                  onChange(
                    active
                      ? selected.filter((entry) => entry !== option.value)
                      : [...selected, option.value]
                  )
                }
                style={[styles.chip, active && styles.chipActive]}>
                <T
                  style={{
                    fontSize: 12,
                    fontFamily: fonts.medium,
                    color: active ? colors.brand : colors.muted,
                  }}>
                  {option.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  if (field.type === 'checkbox') {
    const on = Boolean(value);
    return (
      <Pressable onPress={() => onChange(!on)} style={styles.toggle}>
        <Ionicons
          name={on ? 'checkbox' : 'square-outline'}
          size={20}
          color={on ? colors.brand : colors.muted}
        />
        <T style={{ fontSize: 14, flex: 1 }}>
          {field.label}
          {field.required ? ' *' : ''}
        </T>
      </Pressable>
    );
  }

  const keyboardType =
    field.type === 'number'
      ? 'numeric'
      : field.type === 'email'
        ? 'email-address'
        : field.type === 'phone'
          ? 'phone-pad'
          : 'default';

  return (
    <Input
      label={`${field.label}${field.required ? ' *' : ''}`}
      value={value === undefined || value === null ? '' : String(value)}
      onChangeText={onChange}
      placeholder={field.placeholder}
      multiline={field.type === 'textarea'}
      keyboardType={keyboardType}
      autoCapitalize={field.type === 'email' ? 'none' : 'sentences'}
    />
  );
}

const styles = StyleSheet.create({
  card: { gap: 8, paddingVertical: 12 },
  name: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  groupTitle: { fontFamily: fonts.medium, fontSize: 13, color: colors.text2 },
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
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
  },
  centerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 24, 40, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  pickerSheet: {
    width: '100%',
    maxHeight: '80%',
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  pickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  formSheet: {
    width: '100%',
    maxHeight: '88%',
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 16,
    gap: 14,
  },
  modal: { flex: 1, justifyContent: 'flex-end' },
  backdropFill: { flex: 1, backgroundColor: 'rgba(16, 24, 40, 0.45)' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 20,
    gap: 10,
    maxHeight: '88%',
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border },
});
