import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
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
import {
  FEATURES,
  type FeatureKey,
  type FormField,
  type FormOption,
} from '@/lib/access';
import { api } from '@/lib/api';
import { shareCsv } from '@/lib/export';
import { OPTION_LOADERS } from '@/lib/options';
import { colors, fonts } from '@/lib/theme';

const isBlank = (value: unknown) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);

export default function FeatureScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { can, uid, role } = useAccess();
  const feature = key ? FEATURES[key as FeatureKey] : undefined;
  const singular = feature ? (feature.singular ?? feature.title.replace(/s$/, '')) : '';
  const manage = feature?.manage;
  const allowed = feature ? can(feature.key) : false;

  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(Boolean(feature?.endpoint));
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');

  const [editing, setEditing] = useState<any | null | undefined>(undefined);
  const [values, setValues] = useState<Record<string, any>>({});
  const [options, setOptions] = useState<Record<string, FormOption[]>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!feature?.endpoint) {
      setLoading(false);
      return;
    }
    try {
      setError(null);
      const res = await api.get<any>(feature.endpoint());
      const list = feature.map
        ? feature.map(res)
        : feature.unwrap
          ? feature.unwrap(res)
          : Array.isArray(res)
            ? res
            : [];
      setItems(feature.filter ? list.filter((item) => feature.filter!(item, uid)) : list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [feature, uid]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  // Different feature key → reset transient state.
  useEffect(() => {
    setQuery('');
    setEditing(undefined);
    setValues({});
    setFormError(null);
    setItems([]);
    setLoading(Boolean(feature?.endpoint));
  }, [feature]);

  const ensureOptions = useCallback(
    async (fields: FormField[]) => {
      const sources = [
        ...new Set(fields.map((field) => field.optionsSource).filter(Boolean) as string[]),
      ];
      const missing = sources.filter((source) => !options[source]);
      if (missing.length === 0) return;
      const loaded: Record<string, FormOption[]> = {};
      await Promise.all(
        missing.map(async (source) => {
          const loader = OPTION_LOADERS[source];
          if (!loader) return;
          try {
            loaded[source] = await loader();
          } catch {
            loaded[source] = [];
          }
        })
      );
      setOptions((prev) => ({ ...prev, ...loaded }));
    },
    [options]
  );

  const openCreate = () => {
    if (!manage) return;
    const initial: Record<string, any> = {};
    manage.fields.forEach((field) => {
      if (field.defaultValue !== undefined) initial[field.key] = field.defaultValue;
      else if (field.defaultSelf && uid) {
        initial[field.key] = field.type === 'multiselect' ? [uid] : uid;
      } else if (field.type === 'boolean') initial[field.key] = false;
      else if (field.type === 'multiselect') initial[field.key] = [];
    });
    setValues(initial);
    setEditing(null);
    setFormError(null);
    void ensureOptions(manage.fields);
  };

  const openEdit = (item: any) => {
    if (!manage) return;
    const initial: Record<string, any> = { ...item, ...(manage.toValues?.(item) ?? {}) };
    manage.fields.forEach((field) => {
      if (field.type === 'boolean' && initial[field.key] === undefined) initial[field.key] = false;
      if (field.type === 'multiselect' && !Array.isArray(initial[field.key])) initial[field.key] = [];
      if (field.type === 'date' && typeof initial[field.key] === 'string') {
        initial[field.key] = initial[field.key].slice(0, 10);
      }
    });
    setValues(initial);
    setEditing(item);
    setFormError(null);
    void ensureOptions(manage.fields);
  };

  const fieldOptions = (field: FormField): FormOption[] =>
    field.options ?? (field.optionsSource ? options[field.optionsSource] ?? [] : []);

  const submit = async () => {
    if (!manage || editing === undefined) return;

    const payload: Record<string, any> = {};
    for (const field of manage.fields) {
      if (field.createOnly && editing) continue;
      let value = values[field.key];

      if (field.type === 'number' && value !== '' && value !== undefined && value !== null) {
        value = Number(value);
      }
      if (field.type === 'multiselect') value = Array.isArray(value) ? value : [];
      if (field.type === 'boolean') value = Boolean(value);
      if (typeof value === 'string') value = value.trim();

      const required = field.required || (field.requiredOnCreate && !editing);
      if (required && isBlank(value)) {
        setFormError(`${field.label} is required.`);
        return;
      }
      if (isBlank(value) && field.type !== 'multiselect') continue;

      payload[field.key] = value;

      if (field.type === 'select' && field.derive) {
        const option = fieldOptions(field).find((candidate) => candidate.value === value);
        Object.entries(field.derive).forEach(([payloadKey, metaKey]) => {
          const derived = option?.meta?.[metaKey];
          const previous = values[payloadKey];
          if (derived) payload[payloadKey] = derived;
          else if (previous !== undefined && previous !== '') payload[payloadKey] = previous;
        });
      }
    }

    const body = manage.toPayload ? manage.toPayload(payload, editing) : payload;

    setSaving(true);
    setFormError(null);
    try {
      if (!editing) {
        if (!manage.create) return;
        await api.post(manage.create, body);
      } else {
        if (!manage.update) return;
        const endpoint = manage.update(editing);
        const method = manage.updateMethod ?? 'PUT';
        if (method === 'POST') await api.post(endpoint, body);
        else if (method === 'PATCH') await api.patch(endpoint, body);
        else await api.put(endpoint, body);
        await manage.afterSave?.(body, editing);
      }
      setEditing(undefined);
      await load();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (item: any) => {
    if (!manage?.remove) return;
    Alert.alert('Delete item?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await api.del(manage.remove!(item));
              await load();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not delete');
            }
          })();
        },
      },
    ]);
  };

  if (!feature) {
    return (
      <Screen>
        <Empty message="Unknown feature." />
      </Screen>
    );
  }

  if (!allowed) {
    return (
      <Screen>
        <Empty message="You don't have access to this feature." />
      </Screen>
    );
  }

  const visible = query.trim()
    ? items.filter((item) => {
        const row = feature.row?.(item) ?? { title: 'Item' };
        return `${row.title} ${row.subtitle ?? ''} ${row.meta ?? ''}`
          .toLowerCase()
          .includes(query.trim().toLowerCase());
      })
    : items;

  const exportList = async () => {
    try {
      await shareCsv(`${feature.key}-${new Date().toISOString().slice(0, 10)}.csv`, [
        ['Title', 'Subtitle', 'Meta', 'Status'],
        ...visible.map((item) => {
          const row = feature.row?.(item) ?? { title: 'Item' };
          return [row.title, row.subtitle ?? '', row.meta ?? '', row.badge ?? ''];
        }),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export list');
    }
  };

  const canMutate = !manage?.mutateRoles || manage.mutateRoles.includes(role);
  const canCreate = Boolean(manage?.create) && canMutate;
  const canEdit = Boolean(manage?.update) && canMutate;
  const canDelete = Boolean(manage?.remove) && canMutate;

  return (
    <Screen
      header={
        <ScreenHeader
          title={feature.title}
          subtitle={
            loading ? undefined : `${items.length} item(s)${manage ? ' · tap to manage' : ''}`
          }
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
      {error ? <T style={{ color: colors.danger }}>{error}</T> : null}

      {(manage && canCreate) || (feature.endpoint && items.length > 0) ? (
        <Row style={{ gap: 8 }}>
          {manage && canCreate ? (
            <Button
              title={`New ${singular}`}
              onPress={openCreate}
              style={{ flex: 1 }}
            />
          ) : null}
          {feature.endpoint && items.length > 0 ? (
            <Button
              title="Export CSV"
              variant="secondary"
              onPress={() => void exportList()}
              style={{ flex: 1 }}
            />
          ) : null}
        </Row>
      ) : null}

      {items.length > 8 ? (
        <Input value={query} onChangeText={setQuery} placeholder="Search…" />
      ) : null}

      {loading ? <Loader /> : null}
      {!loading && !error && visible.length === 0 ? (
        <Empty message={`No ${feature.title.toLowerCase()} found.`} />
      ) : null}

      {visible.map((item, index) => {
        const row = feature.row?.(item) ?? { title: 'Item' };
        return (
          <Card key={item?.id ?? index} style={{ paddingVertical: 12, gap: 8 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <T style={{ fontWeight: '600', flex: 1 }} numberOfLines={2}>
                {row.title}
              </T>
              {row.badge ? <Badge label={String(row.badge)} /> : null}
            </Row>
            {row.subtitle ? (
              <T variant="muted" style={{ fontSize: 13 }}>
                {row.subtitle}
              </T>
            ) : null}
            {row.meta ? (
              <T variant="muted" style={{ fontSize: 12 }}>
                {row.meta}
              </T>
            ) : null}
            {manage?.details?.(item) ? (
              <T variant="muted" style={{ fontSize: 12 }}>
                {manage.details(item).title}
                {manage.details(item).subtitle ? ` · ${manage.details(item).subtitle}` : ''}
              </T>
            ) : null}

            {canEdit || canDelete ? (
              <Row style={styles.actions}>
                {canEdit ? (
                  <Pressable onPress={() => openEdit(item)} hitSlop={8}>
                    <Row style={{ gap: 4 }}>
                      <Ionicons name="create-outline" size={15} color={colors.brand} />
                      <T style={styles.action}>Edit</T>
                    </Row>
                  </Pressable>
                ) : null}
                {canDelete ? (
                  <Pressable onPress={() => confirmDelete(item)} hitSlop={8}>
                    <Row style={{ gap: 4 }}>
                      <Ionicons name="trash-outline" size={15} color={colors.danger} />
                      <T style={[styles.action, { color: colors.danger }]}>Delete</T>
                    </Row>
                  </Pressable>
                ) : null}
              </Row>
            ) : null}
          </Card>
        );
      })}

      <Modal
        visible={editing !== undefined}
        transparent
        animationType="fade"
        onRequestClose={() => setEditing(undefined)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <T variant="h2">
                {editing ? `Edit ${singular}` : `New ${singular}`}
              </T>
              <Pressable onPress={() => setEditing(undefined)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={{ gap: 12 }}>
                {manage?.fields.map((field) => {
                  if (field.createOnly && editing) return null;
                  return (
                    <FormControl
                      key={field.key}
                      field={field}
                      options={fieldOptions(field)}
                      value={values[field.key]}
                      onChange={(value) => setValues((prev) => ({ ...prev, [field.key]: value }))}
                    />
                  );
                })}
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
              <Button title="Save" loading={saving} onPress={() => void submit()} style={{ flex: 1 }} />
            </Row>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function FormControl({
  field,
  options,
  value,
  onChange,
}: {
  field: FormField;
  options: FormOption[];
  value: any;
  onChange: (value: any) => void;
}) {
  if (field.type === 'select' || field.type === 'multiselect') {
    const selected: string[] =
      field.type === 'multiselect' ? (Array.isArray(value) ? value : []) : value ? [value] : [];
    if (options.length === 0) {
      return (
        <View style={{ gap: 6 }}>
          <T variant="label">{field.label}</T>
          <T variant="muted" style={{ fontSize: 12 }}>
            Loading options…
          </T>
        </View>
      );
    }
    return (
      <View style={{ gap: 8 }}>
        <T variant="label">{field.label}</T>
        <View style={styles.chips}>
          {options.map((option) => {
            const active = selected.includes(option.value);
            return (
              <Pressable
                key={option.value}
                onPress={() => {
                  if (field.type === 'multiselect') {
                    onChange(
                      active
                        ? selected.filter((entry) => entry !== option.value)
                        : [...selected, option.value]
                    );
                  } else {
                    onChange(active ? '' : option.value);
                  }
                }}
                style={[styles.chip, active && styles.chipActive]}>
                <T
                  style={{
                    fontSize: 12,
                    color: active ? colors.brand : colors.muted,
                    fontFamily: fonts.medium,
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

  if (field.type === 'boolean') {
    const on = Boolean(value);
    return (
      <Pressable onPress={() => onChange(!on)} style={styles.toggle}>
        <Ionicons
          name={on ? 'checkbox' : 'square-outline'}
          size={20}
          color={on ? colors.brand : colors.muted}
        />
        <T style={{ fontSize: 14, flex: 1 }}>{field.label}</T>
      </Pressable>
    );
  }

  return (
    <Input
      label={field.label}
      value={value === undefined || value === null ? '' : String(value)}
      onChangeText={onChange}
      placeholder={field.placeholder}
      multiline={field.type === 'textarea'}
      keyboardType={field.type === 'number' ? 'numeric' : 'default'}
      autoCapitalize={field.type === 'date' ? 'none' : 'sentences'}
    />
  );
}

const styles = StyleSheet.create({
  actions: {
    gap: 18,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  action: { color: colors.brand, fontFamily: fonts.medium, fontSize: 13 },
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
