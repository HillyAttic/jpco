import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AlertsButton } from '@/components/alerts-button';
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
  T,
} from '@/components/ui';
import { useAccess } from '@/hooks/use-access';
import { api } from '@/lib/api';
import { colors, fonts } from '@/lib/theme';

interface TemplateField {
  id: string;
  type: string;
  label: string;
  placeholder?: string;
  helpText?: string;
  required?: boolean;
  order?: number;
  options?: (string | { value: string; label: string })[];
  description?: string;
  fields?: TemplateField[];
}

interface Template {
  id: string;
  title: string;
  description?: string;
  status?: string;
  category?: string;
  fields: TemplateField[];
  submissionCount?: number;
}

const optionList = (field: TemplateField) =>
  (field.options ?? []).map((option) =>
    typeof option === 'string' ? { value: option, label: option } : option
  );

const isBlank = (value: unknown) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);

function allFields(fields: TemplateField[]): TemplateField[] {
  return fields.flatMap((field) =>
    field.type === 'section' ? allFields(field.fields ?? []) : [field]
  );
}

export default function MisTracker() {
  const { can } = useAccess();
  const allowed = can('misTracker');

  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState<Template | null>(null);
  const [values, setValues] = useState<Record<string, any>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await api.get<{ templates?: Template[] }>('/api/forms/templates?status=published');
      const list = Array.isArray(res) ? res : res?.templates ?? [];
      setTemplates(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load forms');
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

  const openForm = (template: Template) => {
    const initial: Record<string, any> = {};
    allFields(template.fields ?? []).forEach((field) => {
      if (field.type === 'checkbox' && optionList(field).length === 0) initial[field.id] = false;
      else if (field.type === 'multiselect' || field.type === 'checkbox') initial[field.id] = [];
    });
    setValues(initial);
    setForm(template);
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
      await load();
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

  return (
    <Screen
      header={
        <ScreenHeader
          title="MIS Tracker"
          subtitle={loading ? undefined : `${templates.length} published form(s)`}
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
      {notice ? <T style={{ color: colors.success, fontSize: 13 }}>{notice}</T> : null}
      {error ? <T style={{ color: colors.danger, fontSize: 13 }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && !error && templates.length === 0 ? (
        <Empty message="No published forms available." />
      ) : null}

      {templates.map((template) => (
        <Pressable key={template.id} onPress={() => openForm(template)}>
          {({ pressed }) => (
            <Card style={[styles.card, pressed && { opacity: 0.8 }]}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T style={styles.title}>{template.title}</T>
                  <T variant="muted" style={{ fontSize: 12 }}>
                    {[template.category, `${allFields(template.fields ?? []).length} field(s)`]
                      .filter(Boolean)
                      .join(' · ')}
                  </T>
                </View>
                <Badge label="Open" tone="brand" />
              </Row>
              {template.description ? (
                <T variant="muted" style={{ fontSize: 13 }} numberOfLines={2}>
                  {template.description}
                </T>
              ) : null}
            </Card>
          )}
        </Pressable>
      ))}

      <Modal
        visible={Boolean(form)}
        transparent
        animationType="fade"
        onRequestClose={() => setForm(null)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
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
