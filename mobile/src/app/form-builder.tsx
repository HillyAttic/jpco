import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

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
  required?: boolean;
  order?: number;
  options?: (string | { value: string; label: string })[];
  [key: string]: any;
}

interface Template {
  id: string;
  title: string;
  description?: string;
  status?: string;
  category?: string;
  fields?: TemplateField[];
  settings?: any;
  accessControl?: any;
}

interface DraftField {
  id: string;
  type: string;
  label: string;
  required: boolean;
  optionsText: string;
  original?: TemplateField;
}

const FIELD_TYPES = [
  'text',
  'textarea',
  'number',
  'email',
  'phone',
  'date',
  'time',
  'month',
  'select',
  'multiselect',
  'radio',
  'checkbox',
  'section',
  'file',
];

const OPTION_TYPES = ['select', 'multiselect', 'radio', 'checkbox'];

const optionsToText = (field: TemplateField) =>
  (field.options ?? [])
    .map((option) => (typeof option === 'string' ? option : option.label))
    .join(', ');

const textToOptions = (text: string) =>
  text
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

const toDraft = (field: TemplateField): DraftField => ({
  id: field.id,
  type: field.type,
  label: field.label,
  required: Boolean(field.required),
  optionsText: optionsToText(field),
  original: field,
});

let fieldCounter = 0;
const newField = (): DraftField => ({
  id: `field_${Date.now()}_${fieldCounter++}`,
  type: 'text',
  label: '',
  required: false,
  optionsText: '',
});

export default function FormBuilder() {
  const { can } = useAccess();
  const allowed = can('formBuilder');

  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState<Template | null | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('draft');
  const [fields, setFields] = useState<DraftField[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await api.get<{ templates?: Template[] }>('/api/forms/templates');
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

  const openNew = () => {
    setTitle('');
    setDescription('');
    setCategory('');
    setStatus('draft');
    setFields([newField()]);
    setEditing(null);
    setFormError(null);
  };

  const openEdit = (template: Template) => {
    setTitle(template.title ?? '');
    setDescription(template.description ?? '');
    setCategory(template.category ?? '');
    setStatus(template.status ?? 'draft');
    setFields((template.fields ?? []).map(toDraft));
    setEditing(template);
    setFormError(null);
  };

  const updateField = (id: string, patch: Partial<DraftField>) =>
    setFields((prev) => prev.map((field) => (field.id === id ? { ...field, ...patch } : field)));

  const save = async () => {
    if (editing === undefined) return;
    if (!title.trim()) return setFormError('Title is required.');
    if (fields.length === 0 || !fields.some((field) => field.label.trim())) {
      return setFormError('Add at least one field with a label.');
    }

    const payloadFields = fields.map((field, index) => {
      const base: Record<string, any> = { ...(field.original ?? {}) };
      const draft: Record<string, any> = {
        ...base,
        id: field.id,
        type: field.type,
        label: field.label.trim(),
        required: field.required,
        order: index,
      };
      if (OPTION_TYPES.includes(field.type)) {
        draft.options = textToOptions(field.optionsText);
      } else {
        delete draft.options;
      }
      return draft;
    });

    const body: Record<string, any> = {
      title: title.trim(),
      description: description.trim(),
      status,
      fields: payloadFields,
      ...(category.trim() ? { category: category.trim() } : {}),
      ...(editing
        ? { settings: editing.settings, accessControl: editing.accessControl }
        : {}),
    };

    setSaving(true);
    setFormError(null);
    try {
      if (editing) await api.put(`/api/forms/templates/${editing.id}`, body);
      else await api.post('/api/forms/templates', body);
      setEditing(undefined);
      await load();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save form');
    } finally {
      setSaving(false);
    }
  };

  const remove = (template: Template) => {
    Alert.alert('Delete form?', `${template.title} will be removed permanently.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await api.del(`/api/forms/templates/${template.id}`);
              await load();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not delete form');
            }
          })();
        },
      },
    ]);
  };

  if (!allowed) {
    return (
      <Screen header={<ScreenHeader title="Form Builder" right={<AlertsButton />} />}>
        <Empty message="Only managers and admins can build forms." />
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <ScreenHeader
          title="Form Builder"
          subtitle={loading ? undefined : `${templates.length} form(s)`}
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
      <Button title="New form" variant="secondary" onPress={openNew} />

      {error ? <T style={{ color: colors.danger, fontSize: 13 }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && !error && templates.length === 0 ? (
        <Empty message="No forms yet. Create your first one." />
      ) : null}

      {templates.map((template) => (
        <Card key={template.id} style={{ gap: 10 }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T style={styles.title}>{template.title}</T>
              <T variant="muted" style={{ fontSize: 12 }}>
                {[template.category, `${template.fields?.length ?? 0} field(s)`]
                  .filter(Boolean)
                  .join(' · ')}
              </T>
            </View>
            <Badge
              label={template.status ?? 'draft'}
              tone={
                template.status === 'published'
                  ? 'success'
                  : template.status === 'archived'
                    ? 'muted'
                    : 'warning'
              }
            />
          </Row>
          {template.description ? (
            <T variant="muted" style={{ fontSize: 13 }} numberOfLines={2}>
              {template.description}
            </T>
          ) : null}
          <Row style={styles.actions}>
            <Pressable onPress={() => openEdit(template)} hitSlop={8}>
              <Row style={{ gap: 4 }}>
                <Ionicons name="create-outline" size={15} color={colors.brand} />
                <T style={styles.action}>Edit</T>
              </Row>
            </Pressable>
            <Pressable onPress={() => remove(template)} hitSlop={8}>
              <Row style={{ gap: 4 }}>
                <Ionicons name="trash-outline" size={15} color={colors.danger} />
                <T style={[styles.action, { color: colors.danger }]}>Delete</T>
              </Row>
            </Pressable>
          </Row>
        </Card>
      ))}

      <Modal
        visible={editing !== undefined}
        transparent
        animationType="fade"
        onRequestClose={() => setEditing(undefined)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <T variant="h2">{editing ? 'Edit form' : 'New form'}</T>
              <Pressable onPress={() => setEditing(undefined)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={{ gap: 12 }}>
                <Input label="Title" value={title} onChangeText={setTitle} />
                <Input
                  label="Description"
                  value={description}
                  onChangeText={setDescription}
                  multiline
                />
                <Input label="Category" value={category} onChangeText={setCategory} />

                <View style={{ gap: 8 }}>
                  <T variant="label">Status</T>
                  <View style={styles.chips}>
                    {['draft', 'published', 'archived'].map((option) => {
                      const active = status === option;
                      return (
                        <Pressable
                          key={option}
                          onPress={() => setStatus(option)}
                          style={[styles.chip, active && styles.chipActive]}>
                          <T
                            style={{
                              fontSize: 12,
                              fontFamily: fonts.medium,
                              color: active ? colors.brand : colors.muted,
                            }}>
                            {option}
                          </T>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <T variant="h2">Fields</T>
                {fields.map((field, index) => (
                  <Card key={field.id} style={styles.fieldCard}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <T variant="label">Field {index + 1}</T>
                      <Pressable
                        onPress={() =>
                          setFields((prev) => prev.filter((entry) => entry.id !== field.id))
                        }
                        hitSlop={8}>
                        <Ionicons name="trash-outline" size={16} color={colors.danger} />
                      </Pressable>
                    </Row>

                    <Input
                      label="Label"
                      value={field.label}
                      onChangeText={(value) => updateField(field.id, { label: value })}
                    />

                    <View style={{ gap: 8 }}>
                      <T variant="label">Type</T>
                      <View style={styles.chips}>
                        {FIELD_TYPES.map((type) => {
                          const active = field.type === type;
                          return (
                            <Pressable
                              key={type}
                              onPress={() => updateField(field.id, { type })}
                              style={[styles.chip, active && styles.chipActive]}>
                              <T
                                style={{
                                  fontSize: 11,
                                  fontFamily: fonts.medium,
                                  color: active ? colors.brand : colors.muted,
                                }}>
                                {type}
                              </T>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    {OPTION_TYPES.includes(field.type) ? (
                      <Input
                        label="Options (comma separated)"
                        value={field.optionsText}
                        onChangeText={(value) => updateField(field.id, { optionsText: value })}
                        placeholder="Option A, Option B"
                      />
                    ) : null}

                    <Pressable
                      onPress={() => updateField(field.id, { required: !field.required })}
                      style={styles.toggle}>
                      <Ionicons
                        name={field.required ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={field.required ? colors.brand : colors.muted}
                      />
                      <T style={{ fontSize: 13, flex: 1 }}>Required</T>
                    </Pressable>
                  </Card>
                ))}

                <Button
                  title="Add field"
                  variant="secondary"
                  onPress={() => setFields((prev) => [...prev, newField()])}
                />
              </View>
            </ScrollView>

            {formError ? <T style={{ color: colors.danger, fontSize: 13 }}>{formError}</T> : null}

            <Row style={{ gap: 8 }}>
              <Button
                title="Cancel"
                variant="ghost"
                onPress={() => setEditing(undefined)}
                style={{ flex: 1 }}
              />
              <Button title="Save form" loading={saving} onPress={() => void save()} style={{ flex: 1 }} />
            </Row>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  actions: {
    gap: 18,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  action: { color: colors.brand, fontFamily: fonts.medium, fontSize: 13 },
  fieldCard: { gap: 10, backgroundColor: '#FAFBFC' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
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
    maxHeight: '90%',
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 16,
    gap: 14,
  },
});
